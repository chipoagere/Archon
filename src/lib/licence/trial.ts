/**
 * The trial licence every laboratory starts on.
 *
 * Archon has no free tier of the software: recording work requires a licence
 * (see `FEATURES.RECORDS`). That is only defensible if a laboratory can
 * evaluate the product before paying for it, so creating a laboratory mints a
 * trial on the spot — thirty days at the top tier, nothing to enter, no card.
 *
 * ## Why this mints a *grant* rather than a signed licence
 *
 * `LICENCE_SIGNING_KEY` deliberately does not live on the web server, so the
 * running application cannot produce a vendor-signed licence. It can produce a
 * deployment-local HMAC grant, which is exactly the right scope for a trial: a
 * trial this deployment issued to itself has no business verifying anywhere
 * else. See `grant.ts` — the invariant that a licence row grants nothing
 * without a token that verifies is preserved, so editing `tier` in the
 * database still achieves nothing.
 *
 * ## One per laboratory, forever
 *
 * `hasEverHeldLicence` looks at revoked rows too, which is what stops a
 * laboratory from cycling trials by removing the licence and asking again. It
 * is also why an organization that lapsed is *not* offered another trial: the
 * second one would be a discount nobody asked for, and the laboratory that
 * genuinely needs more time should be given a pilot or an extended evaluation
 * by a human.
 */

import { randomUUID } from "crypto";
import { and, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { licence } from "@/src/lib/db/schema";
import { buildLicencePayload } from "./sign";
import { issueLocalGrant } from "./grant";
import { TRIAL_DAYS, TRIAL_NOTE, TRIAL_TIER } from "./types";

/** Any licence row at all, revoked or not — a trial is a once-per-lab thing. */
export async function hasEverHeldLicence(organizationId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: licence.id })
    .from(licence)
    .where(eq(licence.organizationId, organizationId))
    .limit(1);
  return !!row;
}

/** Whether this laboratory may still be given its automatic trial. */
export async function isTrialAvailable(organizationId: string): Promise<boolean> {
  return !(await hasEverHeldLicence(organizationId));
}

export interface TrialResult {
  started: boolean;
  /** Set when `started` is false, in words meant for a person. */
  reason?: string;
  expiresAt?: Date;
}

/**
 * Give a laboratory its trial.
 *
 * Idempotent in the way that matters: a laboratory that has ever held a licence
 * is refused rather than given a second one. Safe to call from org creation and
 * from the billing page without the two racing into two trials, because the
 * check and the insert share the transaction.
 */
export async function startTrial(input: {
  organizationId: string;
  organizationName: string;
  /** Who to record as having installed it. Null when the system did it. */
  userId?: string | null;
}): Promise<TrialResult> {
  const expiresAt = new Date();
  expiresAt.setDate(expiresAt.getDate() + TRIAL_DAYS);

  const payload = buildLicencePayload({
    organizationId: input.organizationId,
    organizationName: input.organizationName,
    tier: TRIAL_TIER,
    months: 0,
    note: TRIAL_NOTE,
  });
  // `buildLicencePayload` works in whole months; a trial is measured in days.
  payload.exp = Math.floor(expiresAt.getTime() / 1000);

  const token = issueLocalGrant(payload);

  try {
    const granted = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select({ id: licence.id })
        .from(licence)
        .where(eq(licence.organizationId, input.organizationId))
        .limit(1);

      if (existing) return false;

      await tx.insert(licence).values({
        id: randomUUID(),
        organizationId: input.organizationId,
        token,
        tier: TRIAL_TIER,
        features: payload.features,
        issuedAt: new Date(payload.iat * 1000),
        expiresAt,
        reference: null,
        note: TRIAL_NOTE,
        source: "trial",
        installedBy: input.userId ?? null,
      });

      return true;
    });

    if (!granted) {
      return {
        started: false,
        reason: "This laboratory has already had its evaluation period.",
      };
    }

    return { started: true, expiresAt };
  } catch (error) {
    // A failed trial must never fail the thing that asked for it — creating a
    // laboratory has to succeed even if this does not, or a transient database
    // error loses the account. The laboratory can be given one from the
    // billing page afterwards.
    console.error("[Archon] Could not start trial licence:", error);
    return { started: false, reason: "The evaluation licence could not be issued." };
  }
}

/** The trial currently in force for this laboratory, if that is what it holds. */
export async function getActiveTrial(organizationId: string) {
  const [row] = await db
    .select()
    .from(licence)
    .where(and(eq(licence.organizationId, organizationId), eq(licence.source, "trial")))
    .limit(1);
  return row ?? null;
}
