/**
 * Reading the pilot programme's state.
 *
 * Deliberately **not** a `"use server"` module. Both callers — the public
 * pricing page and the billing settings page — are Server Components that
 * import this directly, so there is no reason to publish it as a server action
 * and expose an unauthenticated, network-reachable entry point that also
 * performs a write.
 */

import { randomUUID } from "crypto";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { pilotCode } from "@/src/lib/db/schema";
import {
  PILOT_CODE,
  PILOT_CODE_NORMALISED,
  PILOT_DURATION_DAYS,
  PILOT_MAX_REDEMPTIONS,
  PILOT_NOTE,
  PILOT_TIER,
} from "./pilot";

/**
 * Make sure the configured pilot code exists as a row.
 *
 * Done on demand rather than in a migration so that the code, its cap and its
 * term stay defined in one place — `pilot.ts` — instead of being split between
 * a constant and a seed script that can drift from it.
 *
 * `onConflictDoNothing` is load-bearing: an existing row keeps its redemption
 * count. Re-running this must never reset the counter, or the cap would be
 * resettable by redeploying.
 */
export async function ensurePilotCodeRow() {
  await db
    .insert(pilotCode)
    .values({
      id: randomUUID(),
      code: PILOT_CODE_NORMALISED,
      displayCode: PILOT_CODE,
      maxRedemptions: PILOT_MAX_REDEMPTIONS,
      tier: PILOT_TIER,
      durationDays: PILOT_DURATION_DAYS,
      note: PILOT_NOTE,
    })
    .onConflictDoNothing({ target: pilotCode.code });
}

/**
 * What may be said about the pilot in public.
 *
 * There is deliberately **no `code` field**. The pricing page, the landing page
 * and the billing page all render from this shape, and the first two are served
 * to anybody — so the type is the thing that stops the code being printed by
 * accident. Counts and term are fine to publish; the code is not. See
 * `PILOT_CODE`.
 */
export interface PilotAvailability {
  total: number;
  used: number;
  remaining: number;
  durationDays: number;
  available: boolean;
}

/**
 * How many pilot places are left.
 *
 * The count is public information — it is on the pricing page. The code that
 * claims a place is not, and is not returned here.
 */
export async function getPilotAvailability(): Promise<PilotAvailability> {
  await ensurePilotCodeRow();

  const [row] = await db
    .select()
    .from(pilotCode)
    .where(eq(pilotCode.code, PILOT_CODE_NORMALISED))
    .limit(1);

  const used = row?.redemptionCount ?? 0;
  const total = row?.maxRedemptions ?? PILOT_MAX_REDEMPTIONS;

  return {
    total,
    used,
    remaining: Math.max(0, total - used),
    durationDays: row?.durationDays ?? PILOT_DURATION_DAYS,
    available: !row?.disabledAt && used < total,
  };
}
