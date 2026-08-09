/**
 * Resolving what an organization is entitled to.
 *
 * Read path is deliberately cheap: the installed licence's verified contents
 * are denormalised onto the row, so a page render costs one indexed query and
 * no signature check. The signature is verified whenever a licence is
 * *installed*, and re-verified by `revalidateLicence` — so a row edited
 * directly in the database does not silently grant capabilities.
 */

import { cache } from "react";
import { and, count, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { licence, project } from "@/src/lib/db/schema";
import { verifyLicence, licenceMatchesOrg } from "./sign";
import {
  COMMUNITY_ENTITLEMENTS,
  UNLOCKED_ENTITLEMENTS,
  TIER_ACTIVE_RESEARCH_LIMIT,
  TIER_FEATURES,
  normaliseTier,
  type Entitlements,
  type Feature,
  type Tier,
} from "./types";

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;

/**
 * Whether licences gate anything at all.
 *
 * **Currently false: every deployment gets every capability, free.** This is the
 * single switch for it — the licence system underneath is untouched and still
 * signs, verifies and stores exactly as before, so restoring the paywall is
 * this one line and nothing else.
 *
 * It is enforced here rather than by deleting the checks at each call site
 * because the call sites are the security boundary: `requireEntitlement`,
 * `guardFeature` and the rest keep running, they simply always find the
 * capability present. Ripping them out and putting them back is how a feature
 * silently ends up ungated after the paywall returns.
 */
export const PAYWALL_ENFORCED = false;

/**
 * Current entitlements for an organization.
 *
 * Falls back to Community in every failure case — an unreadable, expired,
 * revoked or absent licence never locks a laboratory out of its own records.
 * Losing access to your data because a subscription lapsed would be indefensible
 * in a system of record.
 */
export const getEntitlements = cache(async function getEntitlements(
  organizationId: string,
): Promise<Entitlements> {
  // No paywall: skip the lookup entirely. Returning early rather than
  // overriding the result afterwards means an unlicensed deployment does not
  // pay for a query whose answer is discarded.
  if (!PAYWALL_ENFORCED) return UNLOCKED_ENTITLEMENTS;

  const [row] = await db
    .select()
    .from(licence)
    .where(and(eq(licence.organizationId, organizationId), isNull(licence.revokedAt)))
    .orderBy(desc(licence.expiresAt))
    .limit(1);

  if (!row) return COMMUNITY_ENTITLEMENTS;

  const now = Date.now();
  const expiresAt = new Date(row.expiresAt);
  const expired = expiresAt.getTime() < now;

  if (expired) {
    return {
      ...COMMUNITY_ENTITLEMENTS,
      expiresAt,
      expired: true,
      organizationName: null,
      reference: row.reference,
    };
  }

  return {
    tier: normaliseTier(row.tier) ?? "free",
    features: row.features as Feature[],
    expiresAt,
    expired: false,
    expiringSoon: expiresAt.getTime() - now < THIRTY_DAYS_MS,
    organizationName: null,
    reference: row.reference,
  };
});

/**
 * How many researches this laboratory may run at once, and how many it is
 * already running.
 *
 * Only non-archived researches count. Archiving a finished study releases its
 * slot immediately, which is the intended way out of the limit — the laboratory
 * can always proceed by closing work it has finished rather than by paying.
 */
export async function getResearchCapacity(organizationId: string): Promise<{
  limit: number | null;
  active: number;
  remaining: number | null;
  atLimit: boolean;
  tier: Tier;
}> {
  const entitlements = await getEntitlements(organizationId);
  const limit = TIER_ACTIVE_RESEARCH_LIMIT[entitlements.tier];

  const [row] = await db
    .select({ total: count() })
    .from(project)
    .where(and(eq(project.organizationId, organizationId), isNull(project.archivedAt)));

  const active = row?.total ?? 0;

  return {
    limit,
    active,
    remaining: limit === null ? null : Math.max(0, limit - active),
    atLimit: limit !== null && active >= limit,
    tier: entitlements.tier,
  };
}

/**
 * Re-verify the stored token against the signing key and correct the
 * denormalised columns if they have drifted.
 *
 * Called from the billing page. This is what makes editing `licence.tier`
 * directly in the database pointless: the next visit resets it from the signed
 * token, or revokes the licence if the signature no longer checks out.
 */
export async function revalidateLicence(organizationId: string): Promise<
  { ok: true; entitlements: Entitlements } | { ok: false; reason: string }
> {
  // With no paywall there is nothing to re-verify, and attempting it would be
  // actively harmful: a deployment with no LICENCE_PUBLIC_KEY set fails
  // verification and *revokes* the stored licence as a side effect. That would
  // quietly destroy a real licence the moment somebody opened the billing page.
  if (!PAYWALL_ENFORCED) return { ok: true, entitlements: UNLOCKED_ENTITLEMENTS };

  const [row] = await db
    .select()
    .from(licence)
    .where(and(eq(licence.organizationId, organizationId), isNull(licence.revokedAt)))
    .orderBy(desc(licence.expiresAt))
    .limit(1);

  if (!row) return { ok: true, entitlements: COMMUNITY_ENTITLEMENTS };

  const result = verifyLicence(row.token);

  if (!result.valid) {
    await db
      .update(licence)
      .set({ revokedAt: new Date(), revokedReason: `Failed verification: ${result.reason}` })
      .where(eq(licence.id, row.id));
    return { ok: false, reason: result.reason };
  }

  if (!licenceMatchesOrg(result.payload, organizationId)) {
    await db
      .update(licence)
      .set({
        revokedAt: new Date(),
        revokedReason: "Licence was issued for a different organization.",
      })
      .where(eq(licence.id, row.id));
    return { ok: false, reason: "This licence was issued for a different organization." };
  }

  // Correct any drift between the signed token and the stored columns.
  const payload = result.payload;
  const signedExpiry = new Date(payload.exp * 1000);
  const drifted =
    row.tier !== payload.tier ||
    row.expiresAt.getTime() !== signedExpiry.getTime() ||
    JSON.stringify(row.features) !== JSON.stringify(payload.features);

  if (drifted) {
    await db
      .update(licence)
      .set({
        tier: payload.tier,
        features: payload.features,
        expiresAt: signedExpiry,
        issuedAt: new Date(payload.iat * 1000),
      })
      .where(eq(licence.id, row.id));
  }

  const now = Date.now();
  const expired = signedExpiry.getTime() < now;

  return {
    ok: true,
    entitlements: expired
      ? { ...COMMUNITY_ENTITLEMENTS, expiresAt: signedExpiry, expired: true, reference: payload.ref ?? null }
      : {
          tier: payload.tier,
          features: payload.features,
          expiresAt: signedExpiry,
          expired: false,
          expiringSoon: signedExpiry.getTime() - now < THIRTY_DAYS_MS,
          organizationName: payload.name,
          reference: payload.ref ?? null,
        },
  };
}

/** Capabilities a tier would unlock — used by the paywall to say what you'd get. */
export function featuresForTier(tier: Tier): readonly Feature[] {
  return TIER_FEATURES[tier];
}

/** The cheapest tier that includes a capability, for "upgrade to X" prompts. */
export function minimumTierFor(feature: Feature): Tier {
  if (TIER_FEATURES.pro.includes(feature)) return "pro";
  if (TIER_FEATURES.max.includes(feature)) return "max";
  return "free";
}
