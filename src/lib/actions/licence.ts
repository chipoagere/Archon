"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { licence, subscription } from "@/src/lib/db/schema";
import { tryOrgAccess } from "@/src/lib/auth/access";
import { tryPlatformAdmin } from "@/src/lib/auth/platform";
import { verifyLicence, licenceMatchesOrg, signLicence, buildLicencePayload } from "@/src/lib/licence/sign";
import { revalidateLicence } from "@/src/lib/licence/entitlements";
import {
  TIER_LABELS,
  TRIAL_DAYS,
  TRIAL_TIER,
  type Tier,
  type Feature,
} from "@/src/lib/licence/types";
import { isTrialAvailable, startTrial } from "@/src/lib/licence/trial";
import { checkRateLimit } from "@/src/lib/security/rate-limit";
import { logAuditEvent } from "./audit";

/**
 * Licence installation and administration.
 *
 * Two paths lead here. A customer who paid by card gets their licence installed
 * automatically by the payment webhook. A customer who paid an invoice — which
 * is most institutional buyers — is sent a licence key and pastes it in. Both
 * end in the same place.
 */

/**
 * Install a licence key pasted by a customer.
 *
 * The signature is checked here, not merely on read. An organization can only
 * install a licence that was actually issued to it.
 */
export async function installLicenceAction(orgSlug: string, token: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may install a licence." };
  }

  // Licence keys are guessable only in the sense that signatures are — but
  // repeated attempts still indicate someone probing, so meter them.
  const limit = await checkRateLimit(`licence-install:${ctx.organizationId}`, {
    limit: 10,
    windowMs: 10 * 60_000,
  });
  if (!limit.allowed) {
    return { error: `Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.` };
  }

  if (!token?.trim()) return { error: "Paste your licence key." };

  const result = verifyLicence(token);
  if (!result.valid) {
    await logAuditEvent({
      action: "UPDATE_ORGANIZATION",
      resourceType: "ORGANIZATION",
      resourceId: ctx.organizationId,
      organizationId: ctx.organizationId,
      metadata: { event: "LICENCE_INSTALL_REJECTED", reason: result.reason },
    });
    return { error: result.reason };
  }

  const payload = result.payload;

  if (!licenceMatchesOrg(payload, ctx.organizationId)) {
    return {
      error:
        `This licence was issued for a different organization (${payload.name}). ` +
        `Contact support if you believe this is wrong.`,
    };
  }

  const expiresAt = new Date(payload.exp * 1000);
  if (expiresAt.getTime() < Date.now()) {
    return { error: `This licence expired on ${expiresAt.toISOString().slice(0, 10)}.` };
  }

  // Supersede any previously installed licence rather than deleting it, so the
  // billing history stays readable.
  await db
    .update(licence)
    .set({ revokedAt: new Date(), revokedReason: "Superseded by a newer licence." })
    .where(and(eq(licence.organizationId, ctx.organizationId), isNull(licence.revokedAt)));

  await db.insert(licence).values({
    id: crypto.randomUUID(),
    organizationId: ctx.organizationId,
    token: token.trim(),
    tier: payload.tier,
    features: payload.features,
    issuedAt: new Date(payload.iat * 1000),
    expiresAt,
    reference: payload.ref ?? null,
    note: payload.note ?? null,
    source: "manual",
    installedBy: ctx.userId,
  });

  await logAuditEvent({
    action: "UPDATE_ORGANIZATION",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: {
      event: "LICENCE_INSTALLED",
      tier: payload.tier,
      expiresAt: expiresAt.toISOString(),
      reference: payload.ref ?? null,
    },
  });

  revalidatePath(`/${orgSlug}`, "layout");

  return {
    success: true,
    tier: payload.tier,
    tierLabel: TIER_LABELS[payload.tier],
    expiresAt: expiresAt.toISOString(),
  };
}

/**
 * Remove the installed licence, leaving the laboratory with a read-only archive
 * of its own records.
 *
 * Owner-only, and it does not offer a replacement trial — see `trial.ts` for
 * why a laboratory gets exactly one.
 */
export async function removeLicenceAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  if (ctx.role !== "owner") {
    return { error: "Only the owner may remove a licence." };
  }

  await db
    .update(licence)
    .set({ revokedAt: new Date(), revokedReason: "Removed by the organization owner." })
    .where(and(eq(licence.organizationId, ctx.organizationId), isNull(licence.revokedAt)));

  await logAuditEvent({
    action: "UPDATE_ORGANIZATION",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: { event: "LICENCE_REMOVED" },
  });

  revalidatePath(`/${orgSlug}`, "layout");
  return { success: true };
}

/** Billing page data: current licence, entitlements, and subscription if any. */
export async function getBillingStateAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  // Re-verify against the signing key so a row edited directly in the database
  // cannot silently grant capabilities.
  const revalidated = await revalidateLicence(ctx.organizationId);

  const [current] = await db
    .select()
    .from(licence)
    .where(and(eq(licence.organizationId, ctx.organizationId), isNull(licence.revokedAt)))
    .orderBy(desc(licence.expiresAt))
    .limit(1);

  const [sub] = await db
    .select()
    .from(subscription)
    .where(eq(subscription.organizationId, ctx.organizationId))
    .orderBy(desc(subscription.createdAt))
    .limit(1);

  return {
    success: true as const,
    entitlements: revalidated.ok ? revalidated.entitlements : ctx.entitlements,
    verificationError: revalidated.ok ? null : revalidated.reason,
    licence: current
      ? {
          tier: current.tier,
          issuedAt: current.issuedAt,
          expiresAt: current.expiresAt,
          reference: current.reference,
          note: current.note,
          source: current.source,
        }
      : null,
    subscription: sub
      ? {
          provider: sub.provider,
          status: sub.status,
          currentPeriodEnd: sub.currentPeriodEnd,
          cancelAtPeriodEnd: sub.cancelAtPeriodEnd,
          amountCents: sub.amountCents,
          currency: sub.currency,
          interval: sub.interval,
        }
      : null,
    organizationId: ctx.organizationId,
    organizationName: ctx.organizationName,
    isOwner: ctx.role === "owner",
    isAdmin: ctx.role === "owner" || ctx.role === "admin",
    /**
     * Whether the automatic evaluation period is still available.
     *
     * Shown rather than hidden when it is gone, because a laboratory looking
     * at a read-only deployment needs to know which of two situations it is
     * in: it has not started its trial, or it has already used it.
     */
    trialAvailable: await isTrialAvailable(ctx.organizationId),
    trialDays: TRIAL_DAYS,
  };
}

/**
 * Start this laboratory's evaluation period.
 *
 * A laboratory normally gets one automatically when it is created. This exists
 * for the two cases where that did not happen: the organization predates
 * trials, or the grant failed at creation time and was logged rather than
 * surfaced. Once per laboratory, enforced inside the transaction in
 * `startTrial` rather than here.
 */
export async function startTrialAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may start the evaluation period." };
  }

  const result = await startTrial({
    organizationId: ctx.organizationId,
    organizationName: ctx.organizationName,
    userId: ctx.userId,
  });

  if (!result.started) {
    return {
      error:
        result.reason ??
        "This laboratory has already had its evaluation period. Write to us about a pilot place or a licence.",
    };
  }

  await logAuditEvent({
    action: "UPDATE_ORGANIZATION",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: {
      event: "TRIAL_STARTED",
      tier: TRIAL_TIER,
      days: TRIAL_DAYS,
      expiresAt: result.expiresAt?.toISOString() ?? null,
    },
  });

  revalidatePath(`/${orgSlug}`, "layout");

  return {
    success: true as const,
    tierLabel: TIER_LABELS[TRIAL_TIER],
    days: TRIAL_DAYS,
    expiresAt: result.expiresAt?.toISOString() ?? null,
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Issuance is deliberately absent
//
// There is no action here that mints a licence, and that is the design rather
// than an omission. Keys are signed offline by `npm run licence:issue` on the
// machine holding the Ed25519 private key, and pasted in by the customer.
//
// An in-app issuing endpoint used to exist, guarded by the platform-admin role
// and by the private key's absence. Both guards held, but the code path did
// not need to exist: it turned "is the signing key on this server?" from a
// question with one permanent answer into a configuration mistake somebody
// could make. The key that can mint an unlimited licence for every deployment
// in the field should have no reachable caller inside an internet-facing
// application at all.
//
// The air gap is therefore enforced in code, not merely in configuration.
// ──────────────────────────────────────────────────────────────────────────────
