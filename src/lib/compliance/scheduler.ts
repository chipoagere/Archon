import { sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { runComplianceMonitorForAll } from "./monitor";
import { sweepRenewals } from "@/src/lib/licence/renewals";
import { env } from "@/src/lib/env";

/**
 * What makes the monitoring continuous.
 *
 * Until this existed, "continuous compliance monitoring" meant a button. The
 * sweep endpoint was there, correct and ready, and nothing called it — so a
 * laboratory's posture was measured exactly as often as somebody remembered to
 * look, which is the problem the feature claims to solve.
 *
 * ## Why in-process rather than a cron line in the deployment guide
 *
 * The honest reason is that a control which depends on an operator reading the
 * documentation is a control that is missing in most installations. Archon is
 * sold to laboratories that do not have a platform team; asking them to add a
 * scheduled task in Dokploy, with a bearer token, that silently stops working
 * if the token rotates, is asking for a monitoring system that is quietly dead
 * in a year. It should work because the application is running.
 *
 * The HTTP endpoint remains for anyone who does want external control — an
 * air-gapped site driving sweeps from its own scheduler, or a deployment that
 * prefers the job outside the web process. Setting ARCHON_SCHEDULER=off turns
 * this off and hands that responsibility back.
 *
 * ## Multiple instances
 *
 * If the deployment is ever scaled past one container, every instance would
 * otherwise sweep on its own timer and they would collide — duplicate scans,
 * wasted probes against somebody else's LIMS. A Postgres advisory lock makes
 * that safe: whichever instance holds it sweeps, the others skip that tick.
 * The lock is released as soon as the sweep finishes, so a container dying
 * mid-sweep does not wedge the schedule.
 */

/** Distinct from any organization lock key in `audit/chain.ts`. */
const SWEEP_LOCK_KEY = 0x4152_4348_4f4e_0001n & 0x7fffffffffffffffn;

const DEFAULT_INTERVAL_MINUTES = 30;

/**
 * How long after boot the first sweep runs.
 *
 * Not immediately: a container that is restarting repeatedly would otherwise
 * sweep on every boot, and the first minute after start is when the process is
 * busiest serving the requests that prompted the deploy.
 */
const STARTUP_DELAY_MS = 60_000;

let started = false;
let timer: NodeJS.Timeout | null = null;
let confirmedWorking = false;

/**
 * Try to take the sweep lock.
 *
 * `pg_try_advisory_lock` returns immediately rather than queueing, which is
 * what we want — a tick that cannot get the lock should be skipped, not
 * performed late behind whoever is already doing it.
 */
async function withSweepLock<T>(fn: () => Promise<T>): Promise<T | null> {
  const acquired = await db.execute<{ locked: boolean }>(
    sql`SELECT pg_try_advisory_lock(${SWEEP_LOCK_KEY}) AS locked`,
  );

  const got = (acquired.rows?.[0] as { locked?: boolean } | undefined)?.locked === true;
  if (!got) return null;

  try {
    return await fn();
  } finally {
    await db
      .execute(sql`SELECT pg_advisory_unlock(${SWEEP_LOCK_KEY})`)
      .catch((error) => console.error("[Archon] Failed to release the sweep lock:", error));
  }
}

async function tick(): Promise<void> {
  try {
    const outcome = await withSweepLock(async () => {
      const started = Date.now();
      const results = await runComplianceMonitorForAll();

      const assessed = results.filter((r) => !r.skipped);
      const drifted = assessed.filter((r) => r.drift.length > 0);

      // Renewal reminders ride this schedule rather than owning a timer.
      // They are already safe to run repeatedly — the milestone is claimed in
      // the database before anything is sent — so the only thing a separate
      // cadence would buy is a second thing to configure and a second thing to
      // be silently dead.
      //
      // Isolated from the compliance result: a mail server being down must not
      // stop compliance monitoring, which is the control an assessor asks about.
      let renewals = { reminded: 0, failed: 0 };
      try {
        const swept = await sweepRenewals();
        renewals = { reminded: swept.reminded, failed: swept.failed };
      } catch (error) {
        console.error("[Archon] Renewal reminder sweep failed:", error);
      }

      return {
        durationMs: Date.now() - started,
        assessed: assessed.length,
        skipped: results.length - assessed.length,
        drifted: drifted.length,
        driftTotal: drifted.reduce((n, r) => n + r.drift.length, 0),
        renewals,
      };
    });

    if (!outcome) return; // Another instance is sweeping.

    // Confirm once that the schedule is actually running. An operator needs to
    // be able to see that monitoring is live rather than take it on trust, and
    // "it says it will sweep" is not the same claim as "it swept".
    if (!confirmedWorking) {
      confirmedWorking = true;
      console.log(
        `[Archon] First compliance sweep complete — ${outcome.assessed} organization(s) ` +
          `assessed, ${outcome.skipped} skipped (no frameworks adopted), ${outcome.durationMs}ms. ` +
          `Monitoring is running.`,
      );
      return;
    }

    // Thereafter, quiet unless something moved. A log line every half hour
    // saying "no change" trains an operator to ignore the log, which is where
    // the one that mattered was going to be.
    if (outcome.drifted > 0) {
      console.log(
        `[Archon] Compliance sweep: ${outcome.driftTotal} requirement(s) changed across ` +
          `${outcome.drifted} organization(s) in ${outcome.durationMs}ms.`,
      );
    }

    // Renewals are money, so these are worth a line even on a quiet sweep.
    if (outcome.renewals.reminded > 0 || outcome.renewals.failed > 0) {
      console.log(
        `[Archon] Renewal reminders: ${outcome.renewals.reminded} sent` +
          (outcome.renewals.failed > 0 ? `, ${outcome.renewals.failed} failed` : "") + ".",
      );
    }
  } catch (error) {
    // A failed sweep must never take the web process down with it.
    console.error("[Archon] Scheduled compliance sweep failed:", error);
  }
}

/**
 * Start the sweep schedule. Safe to call more than once; only the first starts
 * a timer.
 */
export function startComplianceScheduler(): void {
  if (started) return;

  if (env.SCHEDULER_MODE === "off") {
    console.log(
      "[Archon] In-process compliance scheduler disabled (ARCHON_SCHEDULER=off). " +
        "Drive POST /api/compliance/monitor from your own scheduler.",
    );
    return;
  }

  started = true;

  const minutes = env.SWEEP_INTERVAL_MINUTES ?? DEFAULT_INTERVAL_MINUTES;
  const intervalMs = Math.max(5, minutes) * 60_000;

  // Shortened only so the schedule can be observed working during development
  // and testing; production waits the full minute.
  const startupDelayMs = env.SWEEP_STARTUP_DELAY_SECONDS
    ? env.SWEEP_STARTUP_DELAY_SECONDS * 1000
    : STARTUP_DELAY_MS;

  // Deliberately not unref'd. An unreferenced timer is not guaranteed to
  // survive in every host that runs this module, and a scheduler that silently
  // never fires is the worst possible failure for a monitoring feature — it
  // looks healthy and does nothing. The web server holds the process open
  // anyway, so there is no shutdown benefit to trade away here.
  setTimeout(() => {
    void tick();
    timer = setInterval(() => void tick(), intervalMs);
  }, startupDelayMs);

  console.log(
    `[Archon] Compliance monitoring is live — sweeping every ${minutes} minutes, ` +
      `first sweep in ${Math.round(startupDelayMs / 1000)}s.`,
  );
}

export function stopComplianceScheduler(): void {
  if (timer) clearInterval(timer);
  timer = null;
  started = false;
}
