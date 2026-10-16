"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { licence, pilotCode, pilotRedemption } from "@/src/lib/db/schema";
import { tryOrgAccess } from "@/src/lib/auth/access";
import { checkRateLimit } from "@/src/lib/security/rate-limit";
import { issueLocalGrant } from "@/src/lib/licence/grant";
import { buildLicencePayload } from "@/src/lib/licence/sign";
import { TIER_LABELS, normaliseTier } from "@/src/lib/licence/types";
import { PILOT_NOTE, PILOT_TIER, normalisePilotCode } from "@/src/lib/licence/pilot";
import { ensurePilotCodeRow } from "@/src/lib/licence/pilot-availability";
import { logAuditEvent } from "./audit";

/**
 * Redeem the pilot code for this laboratory.
 *
 * The cap is enforced by the database, not by application logic. The increment
 * is a single conditional UPDATE — `SET count = count + 1 WHERE count < max` —
 * so two laboratories racing for the fifth slot cannot both be granted it. A
 * read-then-write in application code would let them.
 *
 * The whole thing runs in a transaction so that the unique constraint on
 * `organizationId` rolls the increment back if this laboratory has already had
 * a pilot. Without that, a second attempt would consume a slot and grant
 * nothing.
 */
export async function redeemPilotCodeAction(orgSlug: string, input: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may redeem a pilot code." };
  }

  // Short codes are guessable in a way signed licence keys are not, so this
  // rate limit is doing real work rather than being a formality.
  const limit = await checkRateLimit(`pilot-redeem:${ctx.organizationId}`, {
    limit: 5,
    windowMs: 15 * 60_000,
  });
  if (!limit.allowed) {
    return { error: `Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.` };
  }

  const code = normalisePilotCode(input ?? "");
  if (!code) return { error: "Enter a pilot code." };

  await ensurePilotCodeRow();

  // Already on a paid licence? Redeeming would replace a better entitlement
  // with a worse one and burn a pilot slot doing it.
  const [existingLicence] = await db
    .select()
    .from(licence)
    .where(and(eq(licence.organizationId, ctx.organizationId), isNull(licence.revokedAt)))
    .limit(1);

  if (existingLicence && existingLicence.expiresAt.getTime() > Date.now()) {
    return {
      error:
        "This laboratory already holds an active licence. Redeem the pilot code when it expires — a pilot replaces nothing and we would rather you kept the term you have.",
    };
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [claimed] = await tx
        .update(pilotCode)
        .set({ redemptionCount: sql`${pilotCode.redemptionCount} + 1` })
        .where(
          and(
            eq(pilotCode.code, code),
            isNull(pilotCode.disabledAt),
            sql`${pilotCode.redemptionCount} < ${pilotCode.maxRedemptions}`,
          ),
        )
        .returning();

      if (!claimed) {
        // Distinguish "wrong code" from "all slots taken" — they need
        // different things from the reader.
        const [known] = await tx
          .select()
          .from(pilotCode)
          .where(eq(pilotCode.code, code))
          .limit(1);

        throw new PilotError(
          !known
            ? "That is not a valid pilot code."
            : known.disabledAt
              ? "This pilot code has been withdrawn."
              : `The pilot programme is full — all ${known.maxRedemptions} places have been taken. Contact us about a paid licence or a trial.`,
        );
      }

      const tier = normaliseTier(claimed.tier) ?? PILOT_TIER;
      const expires = new Date();
      expires.setDate(expires.getDate() + claimed.durationDays);

      const payload = buildLicencePayload({
        organizationId: ctx.organizationId,
        organizationName: ctx.organizationName,
        tier,
        months: 0,
        reference: `Pilot ${claimed.displayCode}`,
        note: claimed.note ?? PILOT_NOTE,
      });
      // `buildLicencePayload` works in whole months; a pilot is measured in
      // days, so the expiry is set explicitly here.
      payload.exp = Math.floor(expires.getTime() / 1000);

      const token = issueLocalGrant(payload);
      const licenceId = randomUUID();

      await tx
        .update(licence)
        .set({ revokedAt: new Date(), revokedReason: "Superseded by a pilot licence." })
        .where(and(eq(licence.organizationId, ctx.organizationId), isNull(licence.revokedAt)));

      await tx.insert(licence).values({
        id: licenceId,
        organizationId: ctx.organizationId,
        token,
        tier,
        features: payload.features,
        issuedAt: new Date(payload.iat * 1000),
        expiresAt: expires,
        reference: payload.ref ?? null,
        note: payload.note ?? null,
        source: "pilot",
        installedBy: ctx.userId,
      });

      // Unique on organizationId — a laboratory that already piloted hits this
      // and the whole transaction, increment included, rolls back.
      await tx.insert(pilotRedemption).values({
        id: randomUUID(),
        pilotCodeId: claimed.id,
        organizationId: ctx.organizationId,
        licenceId,
        redeemedBy: ctx.userId,
      });

      return {
        tier,
        expiresAt: expires,
        remaining: Math.max(0, claimed.maxRedemptions - claimed.redemptionCount),
        durationDays: claimed.durationDays,
      };
    });

    await logAuditEvent({
      action: "UPDATE_ORGANIZATION",
      resourceType: "ORGANIZATION",
      resourceId: ctx.organizationId,
      organizationId: ctx.organizationId,
      metadata: {
        event: "PILOT_CODE_REDEEMED",
        tier: result.tier,
        expiresAt: result.expiresAt.toISOString(),
        durationDays: result.durationDays,
      },
    });

    revalidatePath(`/${orgSlug}`, "layout");

    return {
      success: true as const,
      tier: result.tier,
      tierLabel: TIER_LABELS[result.tier],
      durationDays: result.durationDays,
      expiresAt: result.expiresAt.toISOString(),
      remaining: result.remaining,
    };
  } catch (error) {
    if (error instanceof PilotError) return { error: error.message };

    // The unique constraint on organizationId surfaces here.
    const message = error instanceof Error ? error.message : "";
    if (message.includes("pilotRedemption_organization_unique")) {
      return { error: "This laboratory has already used a pilot code." };
    }

    console.error("[Archon] Pilot redemption failed:", error);
    return { error: "The pilot code could not be redeemed. Try again." };
  }
}

class PilotError extends Error {}
