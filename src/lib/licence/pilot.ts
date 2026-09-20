/**
 * The pilot programme.
 *
 * A single code that opens every capability for a fixed evaluation period, and
 * stops working once a set number of laboratories have taken it up. It is
 * handed out directly rather than printed on the site — see `PILOT_CODE`.
 *
 * The design solves an ordering problem. A licence is bound to an organization
 * id, and a pilot laboratory has no organization id until it has signed up — so
 * a licence cannot be issued in advance. A code can: it is redeemed *after*
 * signup, and redeeming it mints an ordinary org-bound licence. Downstream,
 * a pilot is therefore indistinguishable from a paying customer, and it lapses
 * on its own without anyone having to remember to switch it off.
 *
 * Scarcity is the point of the cap, not rate limiting. Five laboratories is a
 * pilot cohort you can actually support and learn from; an uncapped code is a
 * free tier with extra steps.
 */

import type { Tier } from "./types";

/**
 * The pilot code. **Not printed on the site** — handed out through whatever
 * channel is live (2026-09-12: the Product Hunt launch post/comments).
 *
 * The value is unchanged, so any code already handed out still redeems.
 *
 * Withholding it from the site is not the security control and must not be
 * relied on as one: the redemption cap enforced in SQL, one pilot per
 * laboratory, and the rate limit on `redeemPilotCodeAction` are what actually
 * bound this — a code posted publicly on Product Hunt is still capped at
 * `PILOT_MAX_REDEMPTIONS`. Consequently this constant must never reach a
 * client component or a public *page* — `PilotAvailability` deliberately does
 * not carry it — even though the code itself is now intentionally public.
 */
export const PILOT_CODE = "PRODUCTHUNT";

/** How many distinct laboratories may redeem it, in total, ever. */
export const PILOT_MAX_REDEMPTIONS = 5;

/** How long the resulting licence lasts. */
export const PILOT_DURATION_DAYS = 60;

/** What it grants. The top tier — a pilot that withholds capabilities proves nothing. */
export const PILOT_TIER: Tier = "max";

/** Written onto the licence so a pilot is legible on the billing page. */
export const PILOT_NOTE = `Pilot programme — ${PILOT_DURATION_DAYS}-day evaluation`;

/**
 * Accept the code however somebody types it.
 *
 * People retyping a code from a screen lose the hyphens, add spaces, and use
 * lower case. Rejecting those is a support ticket, not a security control — the
 * cap is what limits redemption, so there is no reason to be strict here.
 */
export function normalisePilotCode(input: string): string {
  return input.trim().toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** The canonical code with separators stripped, for comparison. */
export const PILOT_CODE_NORMALISED = normalisePilotCode(PILOT_CODE);

export function isPilotCode(input: string): boolean {
  return normalisePilotCode(input) === PILOT_CODE_NORMALISED;
}
