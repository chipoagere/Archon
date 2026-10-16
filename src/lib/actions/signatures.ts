"use server";

import { createHash } from "crypto";
import { headers } from "next/headers";
import { revalidatePath } from "next/cache";
import { and, desc, eq, isNull } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { electronicSignature } from "@/src/lib/db/schema";
import { auth } from "@/src/lib/auth/auth";
import { tryOrgAccess, tryResourceWrite, tryWriteAccess, type ResourceKind } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";
import { checkRateLimit } from "@/src/lib/security/rate-limit";

/**
 * Electronic signatures — 21 CFR Part 11 §11.50 / §11.70.
 *
 * Three properties make a signature defensible, and all three are enforced here:
 *
 *   1. **Re-authentication.** The signer proves identity at the moment of
 *      signing. Holding a valid session is not signing; §11.200 requires the
 *      signature to use at least two distinct identification components, and
 *      re-entering the password is the second.
 *   2. **Meaning.** The record states what the signature signifies — authorship,
 *      review, approval — never a bare "signed".
 *   3. **Content binding.** A SHA-256 digest of the exact content signed is
 *      stored, so any later alteration of the record is detectable against it.
 */

// Meanings and their statements live in a plain module: a "use server" file
// may export only async functions, and the signing dialog is a client
// component that needs these values to render.
import {
  MEANING_STATEMENTS,
  type SignatureMeaning,
} from "@/src/lib/signatures/meanings";

/** Canonical digest of the content being signed. */
export async function hashContent(content: string): Promise<string> {
  return createHash("sha256").update(content ?? "", "utf8").digest("hex");
}

/**
 * Verify the signer's password without disturbing their session.
 *
 * Better-Auth owns the password hash and its parameters, so credentials are
 * checked by asking it to authenticate rather than by reimplementing the
 * comparison here. The returned response is discarded — only success matters.
 */
async function reauthenticate(email: string, password: string): Promise<boolean> {
  try {
    const response = await auth.api.signInEmail({
      body: { email, password },
      asResponse: true,
    });
    return response.status === 200;
  } catch {
    return false;
  }
}

export interface SignRecordInput {
  orgSlug: string;
  resourceKind: ResourceKind;
  resourceType: string;
  resourceId: string;
  /** The exact content being signed, used to compute the binding digest. */
  content: string;
  meaning: SignatureMeaning;
  password: string;
  reason?: string;
}

export async function signRecordAction(input: SignRecordInput) {
  const access = await tryResourceWrite(input.resourceKind, input.resourceId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  // Signing is a credential-checking operation, so it is rate limited like one.
  const limit = await checkRateLimit(`sign:${ctx.userId}`, { limit: 10, windowMs: 5 * 60_000 });
  if (!limit.allowed) {
    return { error: `Too many signing attempts. Try again in ${limit.retryAfterSeconds} seconds.` };
  }

  if (!input.password) {
    return { error: "Your password is required to sign." };
  }

  const authenticated = await reauthenticate(ctx.userEmail, input.password);
  if (!authenticated) {
    await logAuditEvent({
      action: "SIGN_RECORD",
      resourceType: "SIGNATURE",
      resourceId: input.resourceId,
      organizationId: ctx.organizationId,
      metadata: { outcome: "REJECTED", reason: "re-authentication failed", meaning: input.meaning },
    });
    return { error: "Password incorrect. The record has not been signed." };
  }

  const headerList = await headers();
  const contentHash = createHash("sha256").update(input.content ?? "", "utf8").digest("hex");

  const [signature] = await db
    .insert(electronicSignature)
    .values({
      id: crypto.randomUUID(),
      organizationId: ctx.organizationId,
      resourceType: input.resourceType,
      resourceId: input.resourceId,
      userId: ctx.userId,
      signerName: ctx.userName,
      signerEmail: ctx.userEmail,
      signerRole: ctx.role,
      meaning: input.meaning,
      statement: MEANING_STATEMENTS[input.meaning],
      reason: input.reason ?? null,
      contentHash,
      signingMethod: "password",
      ipAddress:
        headerList.get("x-forwarded-for")?.split(",")[0].trim() || headerList.get("x-real-ip") || null,
      userAgent: headerList.get("user-agent") ?? null,
      signedAt: new Date(),
    })
    .returning();

  await logAuditEvent({
    action: "SIGN_RECORD",
    resourceType: "SIGNATURE",
    resourceId: signature.id,
    organizationId: ctx.organizationId,
    metadata: {
      outcome: "SIGNED",
      meaning: input.meaning,
      signedResourceType: input.resourceType,
      signedResourceId: input.resourceId,
      contentHash,
    },
  });

  revalidatePath(`/${input.orgSlug}`);
  return { success: true, signature };
}

/** Signatures attached to one record, newest first. */
export async function getSignaturesAction(
  orgSlug: string,
  resourceType: string,
  resourceId: string,
) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const signatures = await db
    .select()
    .from(electronicSignature)
    .where(
      and(
        eq(electronicSignature.organizationId, access.ctx.organizationId),
        eq(electronicSignature.resourceType, resourceType),
        eq(electronicSignature.resourceId, resourceId),
      ),
    )
    .orderBy(desc(electronicSignature.signedAt));

  return { success: true, signatures };
}

/**
 * Invalidate a signature.
 *
 * Signatures are never deleted — Part 11 forbids obscuring previously recorded
 * information. Invalidation is an additive act with an attributable reason.
 */
export async function invalidateSignatureAction(
  orgSlug: string,
  signatureId: string,
  reason: string,
) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may invalidate a signature." };
  }
  if (!reason?.trim()) {
    return { error: "A reason is required to invalidate a signature." };
  }

  const [existing] = await db
    .select()
    .from(electronicSignature)
    .where(
      and(
        eq(electronicSignature.id, signatureId),
        eq(electronicSignature.organizationId, ctx.organizationId),
        isNull(electronicSignature.invalidatedAt),
      ),
    )
    .limit(1);

  if (!existing) return { error: "Signature not found, or already invalidated." };

  await db
    .update(electronicSignature)
    .set({
      invalidatedAt: new Date(),
      invalidatedBy: ctx.userId,
      invalidationReason: reason.trim(),
    })
    .where(eq(electronicSignature.id, signatureId));

  await logAuditEvent({
    action: "INVALIDATE_SIGNATURE",
    resourceType: "SIGNATURE",
    resourceId: signatureId,
    organizationId: ctx.organizationId,
    metadata: {
      reason: reason.trim(),
      originalSigner: existing.signerName,
      signedResourceType: existing.resourceType,
      signedResourceId: existing.resourceId,
    },
  });

  revalidatePath(`/${orgSlug}`);
  return { success: true };
}

/**
 * Confirm a signed record still matches the content that was signed.
 * Used by the record view to show "signature valid" or "content has changed".
 */
export async function verifySignatureAction(
  orgSlug: string,
  signatureId: string,
  currentContent: string,
) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const [signature] = await db
    .select()
    .from(electronicSignature)
    .where(
      and(
        eq(electronicSignature.id, signatureId),
        eq(electronicSignature.organizationId, access.ctx.organizationId),
      ),
    )
    .limit(1);

  if (!signature) return { error: "Signature not found." };

  const currentHash = createHash("sha256").update(currentContent ?? "", "utf8").digest("hex");

  return {
    success: true,
    matches: currentHash === signature.contentHash,
    signedHash: signature.contentHash,
    currentHash,
    invalidated: !!signature.invalidatedAt,
  };
}
