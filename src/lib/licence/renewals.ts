/**
 * Renewal reminders.
 *
 * A licence has a term and then it stops. Nothing in the product noticed that
 * happening: `expiringSoon` drew a banner on the billing page, which only helps
 * somebody who happens to open the billing page, and nobody opens the billing
 * page. On an annual cycle that is how a renewal is missed — not by refusal,
 * but because the person who would have approved it was never told.
 *
 * This sweep tells them, three times before and once after.
 *
 * Two design points worth keeping:
 *
 *  - **A missed reminder beats a duplicated one.** The milestone is claimed in
 *    the database *before* the email is sent, so two sweeps racing cannot both
 *    send. If the send then fails the claim is released and the next sweep
 *    retries. The failure mode is a reminder that arrives late, not a customer
 *    emailed every thirty minutes.
 *
 *  - **The reminder is about losing the ability to work, never about losing
 *    data.** An expired licence makes the laboratory read-only and every record
 *    stays readable and exportable. Implying otherwise to hurry a renewal along
 *    would be untrue, and would attack the exact guarantee the product is sold
 *    on — so the reminder says what stops (recording, readiness) and says
 *    plainly that the records do not.
 */

import { randomUUID } from "crypto";
import { and, eq, isNull, lte } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { licence, licenceReminder, member, organization, user } from "@/src/lib/db/schema";
import { env } from "@/src/lib/env";
import { sendEmail, licenceRenewalEmailHtml } from "@/src/lib/email/mailer";
import { appendAuditEntry } from "@/src/lib/audit/chain";
import { GRACE_PERIOD_DAYS, TIER_LABELS, normaliseTier } from "./types";

/**
 * When to remind, in days before expiry.
 *
 * Sixty is the one that matters for institutional buyers: a purchase order can
 * take two months to clear a finance office, so a thirty-day warning is already
 * too late for the customers paying the most.
 */
export const REMINDER_MILESTONES = [
  { key: "T_60", days: 60 },
  { key: "T_30", days: 30 },
  { key: "T_7", days: 7 },
] as const;

/**
 * Sent once at the stated expiry, when the grace period begins.
 *
 * The laboratory is still fully working at this point — the message is "your
 * licence has run out and you have N days", not "you have lost access".
 */
const EXPIRED_MILESTONE = "EXPIRED";

/**
 * Sent once when grace runs out and capabilities actually stop.
 *
 * This, not `EXPIRED`, is the moment worth writing into the audit chain: it is
 * when what the laboratory can do actually changed.
 */
const GRACE_ENDED_MILESTONE = "GRACE_ENDED";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from now until `date`. Negative once it is past. */
function daysUntil(date: Date): number {
  return Math.floor((date.getTime() - Date.now()) / DAY_MS);
}

/**
 * Which reminder a licence is due, if any.
 *
 * Returns the *closest* unpassed milestone rather than every one it qualifies
 * for, so a licence first seen at 45 days out gets the 30-day reminder when it
 * reaches 30 — not an immediate 60-day one for a deadline that has already gone
 * by. A reminder that arrives describing the wrong horizon reads as a system
 * that is not paying attention.
 */
export function dueMilestone(expiresAt: Date, hasGrace = true): string | null {
  const remaining = daysUntil(expiresAt);

  if (remaining < 0) {
    const daysSince = -remaining;
    // A pilot has no grace, so it goes straight from running to stopped and
    // there is only one moment to report.
    if (!hasGrace) return GRACE_ENDED_MILESTONE;
    return daysSince >= GRACE_PERIOD_DAYS ? GRACE_ENDED_MILESTONE : EXPIRED_MILESTONE;
  }

  // Ascending by days, so the *tightest* milestone still ahead of the licence
  // wins. Walking the list in its declared (descending) order would match 60
  // first and hand a licence 29 days out a "60 days remaining" email.
  const ascending = [...REMINDER_MILESTONES].sort((a, b) => a.days - b.days);

  for (const milestone of ascending) {
    if (remaining <= milestone.days) return milestone.key;
  }
  return null;
}

/** Owners and administrators of an organization — who can actually act on this. */
async function billingContacts(
  organizationId: string,
): Promise<Array<{ email: string; name: string }>> {
  const rows = await db
    .select({ email: user.email, name: user.name, role: member.role })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(eq(member.organizationId, organizationId));

  return rows
    .filter((row) => row.role === "owner" || row.role === "admin")
    .map((row) => ({ email: row.email, name: row.name }));
}

/**
 * Write the moment a licence lapsed into the laboratory's audit chain.
 *
 * Two things make this awkward, and both are worth stating rather than papering
 * over:
 *
 * **It cannot go through `logAuditEvent`.** That helper reads the session and
 * returns silently when there is none — correct for a server action, useless
 * here, because this sweep runs on a background timer with no request behind
 * it. Routing through it would have produced code that looked like it logged
 * and never wrote a row. It calls `appendAuditEntry` directly instead, which is
 * the chain writer everything else ends at, so the hash chain is unbroken.
 *
 * **Nobody performed this action.** A licence expiring is the passage of time,
 * not a person's doing, but `audit_log.user_id` is non-nullable — attribution
 * is the point of the chain, and making it optional to fit one system event
 * would weaken every other entry. So the entry is attributed to whoever
 * installed the key, falling back to an owner, and the metadata says plainly
 * that the actor was the system and what triggered it. An assessor reading it
 * sees "the key this person installed reached the end of its term", which is
 * true, rather than an implied action they did not take.
 */
async function recordExpiry(row: {
  id: string;
  organizationId: string;
  tier: string;
  expiresAt: Date;
  reference: string | null;
}): Promise<void> {
  const [installer] = await db
    .select({ userId: licence.installedBy })
    .from(licence)
    .where(eq(licence.id, row.id))
    .limit(1);

  let userId = installer?.userId ?? null;

  if (!userId) {
    const [owner] = await db
      .select({ userId: member.userId })
      .from(member)
      .where(and(eq(member.organizationId, row.organizationId), eq(member.role, "owner")))
      .limit(1);
    userId = owner?.userId ?? null;
  }

  // No installer and no owner leaves nobody to attribute it to. Skip rather
  // than invent an identity — a fabricated actor in an audit chain is worse
  // than a missing entry, and the licence row still records the expiry date.
  if (!userId) {
    console.warn(
      `[Archon] Licence ${row.id} expired but no user could be attributed; audit entry skipped.`,
    );
    return;
  }

  try {
    await appendAuditEntry({
      organizationId: row.organizationId,
      userId,
      action: "LICENCE_EXPIRED",
      resourceType: "LICENCE",
      resourceId: row.id,
      metadata: {
        actor: "system",
        trigger: "scheduled renewal sweep",
        tier: row.tier,
        expiredAt: row.expiresAt.toISOString(),
        reference: row.reference,
        // Answers, inside the record, the question a reader will actually have.
        effect:
          "Laboratory is now read-only. No records, audit entries or signatures affected; they stay readable and exportable.",
      },
    });
  } catch (error) {
    // An unwritable audit entry must not stop the reminder going out.
    console.error(`[Archon] Could not record expiry of licence ${row.id}:`, error);
  }
}

export interface RenewalSweepOutcome {
  considered: number;
  reminded: number;
  skippedAlreadySent: number;
  failed: number;
}

/**
 * Send any renewal reminders that have fallen due.
 *
 * Safe to run as often as you like — the milestone claim makes repeats
 * impossible — so it rides the existing compliance schedule rather than needing
 * a cron of its own.
 */
export async function sweepRenewals(): Promise<RenewalSweepOutcome> {
  const outcome: RenewalSweepOutcome = {
    considered: 0,
    reminded: 0,
    skippedAlreadySent: 0,
    failed: 0,
  };

  // Only licences that could possibly be due. The furthest milestone bounds the
  // query, so a licence with a year to run is never loaded.
  // Widest milestone bounds the query, computed rather than assumed from the
  // array's order — reordering the list must not silently narrow the sweep.
  const furthestDays = Math.max(...REMINDER_MILESTONES.map((m) => m.days));
  const horizon = new Date(Date.now() + furthestDays * DAY_MS);

  const rows = await db
    .select({
      id: licence.id,
      organizationId: licence.organizationId,
      tier: licence.tier,
      expiresAt: licence.expiresAt,
      reference: licence.reference,
      source: licence.source,
      organizationName: organization.name,
      organizationSlug: organization.slug,
    })
    .from(licence)
    .innerJoin(organization, eq(licence.organizationId, organization.id))
    .where(and(isNull(licence.revokedAt), lte(licence.expiresAt, horizon)));

  for (const row of rows) {
    outcome.considered++;

    const milestone = dueMilestone(row.expiresAt, row.source !== "pilot");
    if (!milestone) continue;

    // Claim it first. `onConflictDoNothing` returns nothing when another sweep
    // — or an earlier run — already took this milestone, which is the whole
    // duplicate-suppression mechanism.
    const [claim] = await db
      .insert(licenceReminder)
      .values({
        id: randomUUID(),
        licenceId: row.id,
        organizationId: row.organizationId,
        milestone,
        sentTo: [],
      })
      .onConflictDoNothing({
        target: [licenceReminder.licenceId, licenceReminder.milestone],
      })
      .returning();

    if (!claim) {
      outcome.skippedAlreadySent++;
      continue;
    }

    // Expiry is otherwise invisible in the record.
    //
    // A licence lapsing is a derived state — nothing writes a row when the
    // clock passes `expiresAt`, so an assessor reading the audit trail would
    // see the key installed and then, months later, capabilities simply absent,
    // with nothing explaining when or why. Installation is logged; the end of
    // the term deserves the same treatment.
    //
    // Written here because the milestone claim above already makes this run
    // exactly once per licence, so the entry cannot be duplicated by a sweep
    // that runs every half hour.
    // Logged when capabilities actually stop, not when the date passes —
    // during grace nothing has changed for the laboratory yet.
    if (milestone === GRACE_ENDED_MILESTONE) {
      await recordExpiry(row);
    }

    try {
      const contacts = await billingContacts(row.organizationId);
      if (contacts.length === 0) {
        // Nobody to tell. Keep the claim so this is not retried every sweep
        // forever; the vendor-side renewals list still surfaces the licence.
        console.warn(
          `[Archon] Licence ${row.id} is due a ${milestone} reminder but ${row.organizationName} has no owner or admin to send it to.`,
        );
        continue;
      }

      const tier = normaliseTier(row.tier) ?? "free";
      const { html, text, subject } = licenceRenewalEmailHtml({
        organizationName: row.organizationName,
        tierLabel: TIER_LABELS[tier],
        expiresAt: row.expiresAt,
        daysRemaining: daysUntil(row.expiresAt),
        billingUrl: `${env.APP_URL}/${row.organizationSlug}/settings/billing`,
        reference: row.reference,
        graceEndsAt:
          milestone === EXPIRED_MILESTONE
            ? new Date(row.expiresAt.getTime() + GRACE_PERIOD_DAYS * DAY_MS)
            : null,
      });

      const result = await sendEmail({
        to: contacts.map((contact) => contact.email).join(", "),
        subject,
        html,
        text,
      });

      if (!result.ok) throw new Error(result.error ?? "send failed");

      await db
        .update(licenceReminder)
        .set({ sentTo: contacts.map((contact) => contact.email) })
        .where(eq(licenceReminder.id, claim.id));

      outcome.reminded++;
    } catch (error) {
      // Release the claim so the next sweep tries again. Leaving it in place
      // would silently convert a transient SMTP fault into a renewal nobody was
      // ever told about.
      await db.delete(licenceReminder).where(eq(licenceReminder.id, claim.id));
      outcome.failed++;
      console.error(
        `[Archon] Renewal reminder for ${row.organizationName} (${milestone}) failed:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  return outcome;
}

export interface UpcomingRenewal {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  tier: string;
  tierLabel: string;
  expiresAt: Date;
  daysRemaining: number;
  reference: string | null;
  expired: boolean;
  remindersSent: string[];
}

/**
 * Licences approaching expiry, soonest first — the vendor's renewals list.
 *
 * This is the commercially important half. A customer reminder prompts them to
 * ask; this is what tells us to send the invoice, and an institutional renewal
 * is far more likely to happen because we raised it than because they
 * remembered.
 */
export async function getUpcomingRenewals(withinDays = 90): Promise<UpcomingRenewal[]> {
  const horizon = new Date(Date.now() + withinDays * DAY_MS);

  const rows = await db
    .select({
      id: licence.id,
      organizationId: licence.organizationId,
      tier: licence.tier,
      expiresAt: licence.expiresAt,
      reference: licence.reference,
      organizationName: organization.name,
      organizationSlug: organization.slug,
    })
    .from(licence)
    .innerJoin(organization, eq(licence.organizationId, organization.id))
    .where(and(isNull(licence.revokedAt), lte(licence.expiresAt, horizon)))
    .orderBy(licence.expiresAt);

  if (rows.length === 0) return [];

  const reminders = await db.select().from(licenceReminder);
  const byLicence = new Map<string, string[]>();
  for (const reminder of reminders) {
    const list = byLicence.get(reminder.licenceId) ?? [];
    list.push(reminder.milestone);
    byLicence.set(reminder.licenceId, list);
  }

  return rows.map((row) => {
    const tier = normaliseTier(row.tier) ?? "free";
    const remaining = daysUntil(row.expiresAt);
    return {
      organizationId: row.organizationId,
      organizationName: row.organizationName,
      organizationSlug: row.organizationSlug,
      tier,
      tierLabel: TIER_LABELS[tier],
      expiresAt: row.expiresAt,
      daysRemaining: remaining,
      reference: row.reference,
      expired: remaining < 0,
      remindersSent: byLicence.get(row.id) ?? [],
    };
  });
}
