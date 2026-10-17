"use server";

import { desc, eq, and } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { evidencePack, complianceFramework, organization } from "@/src/lib/db/schema";
import { checkEntitlement, tryOrgAccess, tryWriteAccess } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";
import { assessReadiness, topGaps, type OrgReadiness } from "@/src/lib/compliance/readiness";
import { generateEvidencePack } from "@/src/lib/compliance/evidence-pack";
import { getChainHead, verifyAuditChain } from "@/src/lib/audit/chain";
import { getLatestAnchor, buildAnchorBundleFiles } from "@/src/lib/audit/anchor";
import { auditAnchorKey } from "@/src/lib/db/schema";
import { getDeploymentReadiness } from "@/src/lib/env";
import { checkRateLimit } from "@/src/lib/security/rate-limit";
import { sendEmail, escapeHtml } from "@/src/lib/email/mailer";
import { logAuditEvent } from "./audit";

/**
 * Accreditation readiness and evidence packs.
 *
 * These two operations are what a laboratory buys Archon for: knowing, at any
 * moment, how ready it is for assessment; and being able to hand an assessor a
 * complete, dated, verifiable body of evidence without spending a week
 * assembling it.
 */

export async function getReadinessAction(
  orgSlug: string,
): Promise<
  | { error: string; upgradeTo?: string }
  | {
      success: true;
      readiness: OrgReadiness;
      gaps: ReturnType<typeof topGaps>;
      deployment: ReturnType<typeof getDeploymentReadiness>;
    }
> {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.ACCREDITATION);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const readiness = await assessReadiness(access.ctx.organizationId);

  return {
    success: true,
    readiness,
    gaps: topGaps(readiness, 12),
    deployment: getDeploymentReadiness(),
  };
}

/** Readiness for one framework, for the framework detail view. */
export async function getFrameworkReadinessAction(orgSlug: string, frameworkCode: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.ACCREDITATION);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const readiness = await assessReadiness(access.ctx.organizationId);
  const framework = readiness.frameworks.find((f) => f.code === frameworkCode);
  if (!framework) return { error: "Framework not found." };

  return { success: true, framework, facts: readiness.facts };
}

/**
 * Generate an evidence pack and record its hash.
 *
 * The pack HTML is returned to the caller rather than stored: it is derived
 * data, and regenerating it is cheap. What is persisted is the *proof* — the
 * content hash, the readiness score, and the audit chain head at generation
 * time — so a pack presented months later can be checked against the record.
 */
export async function generateEvidencePackAction(input: {
  orgSlug: string;
  frameworkCode: string;
  periodStart?: string;
  periodEnd?: string;
  assessorName?: string;
  scopeStatement?: string;
  /**
   * Also email the signed chain head (not the pack itself — the anchor's
   * point is that it can leave this system) to the laboratory's own declared
   * contact, immediately. Silently skipped, with a reason returned, when
   * there is nothing to anchor or no contact is configured — never an error
   * that blocks the pack the caller actually asked for.
   */
  emailChainHead?: boolean;
}) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.EVIDENCE_PACKS);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may generate an evidence pack." };
  }

  // Generation walks the whole audit chain; it is deliberately not cheap.
  const limit = await checkRateLimit(`evidence:${ctx.organizationId}`, {
    limit: 10,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    return { error: `Too many packs generated. Try again in ${limit.retryAfterSeconds} seconds.` };
  }

  try {
    const periodEnd = input.periodEnd ? new Date(input.periodEnd) : new Date();
    const periodStart = input.periodStart
      ? new Date(input.periodStart)
      : new Date(periodEnd.getTime() - 365 * 24 * 60 * 60 * 1000);

    const pack = await generateEvidencePack({
      organizationId: ctx.organizationId,
      frameworkCode: input.frameworkCode,
      periodStart,
      periodEnd,
      generatedByName: ctx.userName,
      generatedByUserId: ctx.userId,
      assessorName: input.assessorName,
      scopeStatement: input.scopeStatement,
    });

    const head = await getChainHead(ctx.organizationId);

    // Link to the stored framework row when one exists, so the pack survives a
    // framework being renamed.
    const [frameworkRow] = await db
      .select({ id: complianceFramework.id })
      .from(complianceFramework)
      .where(eq(complianceFramework.code, input.frameworkCode))
      .limit(1);

    const [record] = await db
      .insert(evidencePack)
      .values({
        id: crypto.randomUUID(),
        organizationId: ctx.organizationId,
        frameworkId: frameworkRow?.id ?? null,
        frameworkName: pack.frameworkName,
        title: pack.title,
        periodStart,
        periodEnd,
        readinessScore: pack.readinessScore,
        summary: pack.summary,
        contentHash: pack.contentHash,
        auditChainHead: head.head,
        auditChainIndex: head.index,
        generatedBy: ctx.userId,
      })
      .returning();

    await logAuditEvent({
      action: "GENERATE_EVIDENCE_PACK",
      resourceType: "EVIDENCE_PACK",
      resourceId: record.id,
      organizationId: ctx.organizationId,
      metadata: {
        framework: pack.frameworkName,
        readinessScore: pack.readinessScore,
        contentHash: pack.contentHash,
        auditChainValid: pack.chain.valid,
        periodStart: periodStart.toISOString(),
        periodEnd: periodEnd.toISOString(),
      },
    });

    // The pack generation above externally anchored the chain head with a
    // signature from this organization's own keypair — see
    // `src/lib/audit/anchor.ts`. Logged as its own event, separate from
    // GENERATE_EVIDENCE_PACK, because "when was the trail last anchored" is a
    // question an assessor asks about the chain, not about any one pack.
    if (pack.summary.anchored) {
      await logAuditEvent({
        action: "ANCHOR_AUDIT_CHAIN",
        resourceType: "AUDIT_ANCHOR",
        resourceId: ctx.organizationId,
        organizationId: ctx.organizationId,
        metadata: {
          fingerprint: pack.summary.anchorFingerprint,
          anchoredAt: pack.summary.anchoredAt,
          chainHead: head.head,
          chainIndex: head.index,
        },
      });
    }

    let chainHeadEmailed = false;
    let chainHeadEmailError: string | undefined;

    if (input.emailChainHead) {
      if (!pack.summary.anchored) {
        chainHeadEmailError = "Nothing to anchor yet — no audit entries exist to sign.";
      } else {
        const [org] = await db
          .select({ name: organization.name, contactEmail: organization.contactEmail })
          .from(organization)
          .where(eq(organization.id, ctx.organizationId))
          .limit(1);

        if (!org?.contactEmail) {
          chainHeadEmailError = "No laboratory contact email is configured under Settings → General.";
        } else {
          const sent = await sendEmail({
            to: org.contactEmail,
            subject: `${org.name} — audit chain anchor, ${new Date().toLocaleDateString()}`,
            html: `<p>An evidence pack was just generated for ${escapeHtml(org.name)}. The audit chain's anchor at that moment is below — keep this somewhere this deployment cannot reach, so it can verify any copy of the pack independently later.</p>
<p><strong>Anchored:</strong> ${escapeHtml(String(pack.summary.anchoredAt ?? ""))}</p>
<p><strong>Chain head:</strong> ${escapeHtml(head.head ?? "")}</p>
<p><strong>Public key fingerprint:</strong> ${escapeHtml(String(pack.summary.anchorFingerprint ?? ""))}</p>`,
            text: `Audit chain anchor for ${org.name}. Chain head: ${head.head ?? ""}. Fingerprint: ${String(pack.summary.anchorFingerprint ?? "")}.`,
          });

          if (sent.ok) {
            chainHeadEmailed = true;
            await logAuditEvent({
              action: "EMAIL_CHAIN_ANCHOR",
              resourceType: "AUDIT_ANCHOR",
              resourceId: ctx.organizationId,
              organizationId: ctx.organizationId,
              metadata: { to: org.contactEmail, chainHead: head.head, chainIndex: head.index },
            });
          } else {
            chainHeadEmailError = sent.error ?? "Failed to send the anchor email.";
          }
        }
      }
    }

    return {
      success: true as const,
      packId: record.id,
      html: pack.html,
      contentHash: pack.contentHash,
      readinessScore: pack.readinessScore,
      chainValid: pack.chain.valid,
      chainHeadEmailed,
      chainHeadEmailError,
    };
  } catch (error) {
    console.error("generateEvidencePackAction failed:", error);
    return { error: "Could not generate the evidence pack." };
  }
}

/**
 * The four plain-text files that let a holder verify the organization's most
 * recent audit-chain anchor independently with OpenSSL alone — no Archon, no
 * database access. See `buildAnchorBundleFiles` for the exact content.
 */
export async function getAnchorBundleAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.EVIDENCE_PACKS);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const anchor = await getLatestAnchor(access.ctx.organizationId);
  if (!anchor) {
    return { error: "No audit entries have been anchored yet — generate an evidence pack first." };
  }

  const [key] = await db
    .select({ publicKey: auditAnchorKey.publicKey })
    .from(auditAnchorKey)
    .where(eq(auditAnchorKey.organizationId, access.ctx.organizationId))
    .limit(1);

  if (!key?.publicKey) {
    return { error: "This organization's anchor key could not be found." };
  }

  const files = buildAnchorBundleFiles({
    message: anchor.message,
    signature: anchor.signature,
    publicKeyB64: key.publicKey,
  });

  await logAuditEvent({
    action: "DOWNLOAD_ANCHOR_BUNDLE",
    resourceType: "AUDIT_ANCHOR",
    resourceId: access.ctx.organizationId,
    organizationId: access.ctx.organizationId,
    metadata: { anchoredAt: anchor.anchoredAt.toISOString(), fingerprint: anchor.publicKeyFingerprint },
  });

  return { success: true as const, files };
}

/** Previously generated packs, for the register shown on the accreditation page. */
export async function getEvidencePacksAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.EVIDENCE_PACKS);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const packs = await db.query.evidencePack.findMany({
    where: eq(evidencePack.organizationId, access.ctx.organizationId),
    with: { generator: true },
    orderBy: desc(evidencePack.generatedAt),
    limit: 50,
  });

  return { success: true, packs };
}

/**
 * Check a pack's recorded hash against a document supplied by the holder.
 * Lets a laboratory prove to an assessor that a PDF in their possession is the
 * pack Archon generated, unaltered.
 */
export async function verifyEvidencePackAction(
  orgSlug: string,
  packId: string,
  suppliedHash: string,
) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.EVIDENCE_PACKS);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const [pack] = await db
    .select()
    .from(evidencePack)
    .where(
      and(eq(evidencePack.id, packId), eq(evidencePack.organizationId, access.ctx.organizationId)),
    )
    .limit(1);

  if (!pack) return { error: "Evidence pack not found." };

  return {
    success: true,
    matches: pack.contentHash === suppliedHash.trim().toLowerCase(),
    recordedHash: pack.contentHash,
    generatedAt: pack.generatedAt,
    auditChainHead: pack.auditChainHead,
  };
}

/**
 * Full audit-chain verification, exposed for the integrity page.
 * Distinct from the readiness assessment so an administrator can run it on
 * demand and show the result to an assessor live.
 */
export async function runIntegrityCheckAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.INTEGRITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may run an integrity check." };
  }

  const verification = await verifyAuditChain(ctx.organizationId);

  await logAuditEvent({
    action: "VERIFY_AUDIT_CHAIN",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: {
      valid: verification.valid,
      totalEntries: verification.totalEntries,
      verifiedEntries: verification.verifiedEntries,
      breaks: verification.breaks.length,
      head: verification.head,
    },
  });

  return { success: true, verification };
}
