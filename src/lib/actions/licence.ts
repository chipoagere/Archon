"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { licence, subscription } from "@/src/lib/db/schema";
import { tryOrgAccess } from "@/src/lib/auth/access";
import { tryPlatformAdmin } from "@/src/lib/auth/platform";
import { verifyLicence, licenceMatchesOrg, signLicence, buildLicencePayload } from "@/src/lib/licence/sign";
import { revalidateLicence } from "@/src/lib/licence/entitlements";
import { TIER_LABELS, type Tier, type Feature } from "@/src/lib/licence/types";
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

/** Remove the installed licence, dropping the organization back to Community. */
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
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Issuance (vendor side)
//
// Runs only where LICENCE_SIGNING_KEY is present — i.e. Sarah's own instance,
// never a customer's. On any deployment without the private key these actions
// fail closed with a clear message rather than silently doing nothing.
// ──────────────────────────────────────────────────────────────────────────────

/**
 * True when this deployment holds the issuing private key.
 *
 * Behind the platform-admin guard because to an unauthenticated caller the
 * answer is simply "is this the vendor's machine?", which is the first thing
 * worth knowing before attacking it.
 */
export async function canIssueLicencesAction(): Promise<boolean> {
  const admin = await tryPlatformAdmin();
  if (!admin.ok) return false;
  return !!process.env.LICENCE_SIGNING_KEY;
}

/**
 * Issue a licence key for a customer.
 *
 * This is the first revenue path and it works with no payment provider
 * configured at all: raise an invoice, get paid by bank transfer, issue the
 * key here, email it to the customer. Most institutional buyers cannot pay any
 * other way.
 */
export async function issueLicenceAction(input: {
  /** The *customer's* organization id, from their deployment. "*" for any. */
  organizationId: string;
  organizationName: string;
  tier: Tier;
  months: number;
  reference?: string;
  note?: string;
  extraFeatures?: Feature[];
}) {
  // On a customer deployment there is no signing key, so this already failed
  // closed. On the *issuing* instance there is one — and without this guard
  // that made minting licences an unauthenticated operation: any visitor could
  // request a `max` tier key, or a wildcard ("*") key valid against every
  // deployment in the field. The entitlement system is only worth as much as
  // the access control in front of the thing that signs for it.
  const admin = await tryPlatformAdmin();
  if (!admin.ok) return { error: admin.error };

  if (!process.env.LICENCE_SIGNING_KEY) {
    return {
      error:
        "This deployment cannot issue licences — LICENCE_SIGNING_KEY is not set. " +
        "Run `npm run licence:keygen` on your issuing machine.",
    };
  }

  if (!input.organizationId?.trim()) return { error: "The customer's organization id is required." };
  if (!input.organizationName?.trim()) return { error: "The laboratory name is required." };
  if (!Number.isFinite(input.months) || input.months < 1 || input.months > 60) {
    return { error: "Term must be between 1 and 60 months." };
  }

  try {
    const payload = buildLicencePayload({
      organizationId: input.organizationId.trim(),
      organizationName: input.organizationName.trim(),
      tier: input.tier,
      months: input.months,
      reference: input.reference?.trim() || undefined,
      note: input.note?.trim() || undefined,
      extraFeatures: input.extraFeatures,
    });

    const token = signLicence(payload);

    return {
      success: true as const,
      token,
      payload,
      expiresAt: new Date(payload.exp * 1000).toISOString(),
    };
  } catch (error) {
    console.error("issueLicenceAction failed:", error);
    return { error: error instanceof Error ? error.message : "Could not issue the licence." };
  }
}
