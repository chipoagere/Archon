"use server";

import { and, desc, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { electronicSignature } from "@/src/lib/db/schema";
import { getSampleWithStages } from "@/src/lib/db/queries/samples";
import { getOrganizationById } from "@/src/lib/db/queries/organizations";
import { tryResourceAccess } from "@/src/lib/auth/access";
import { getSession } from "@/src/lib/auth/get-session";
import { signRecordAction } from "./signatures";
import { logAuditEvent } from "./audit";
import { generateSampleReportHtml, type ReportSignatureView } from "@/src/lib/samples/report";
import { sendEmail, escapeHtml } from "@/src/lib/email/mailer";

/**
 * Sample report generation, verification and delivery.
 *
 * The report itself is never stored — like an evidence pack, it is rendered
 * on demand from the sample's own records (see `generateSampleReportHtml`).
 * Verification reuses the existing electronic-signature system wholesale
 * (`signRecordAction`, the same one notebook finalization calls): the only
 * thing added here is the eligibility rule a generic signer has no business
 * knowing about — a report cannot be verified by whoever produced the
 * results it reports. That check happens before `signRecordAction` is
 * called, not instead of it, so there is exactly one place that writes an
 * electronic signature and exactly one place that logs one.
 */

const REPORT_RESOURCE_TYPE = "SAMPLE_REPORT";

async function loadReportContext(sampleId: string, orgSlug: string) {
  const access = await tryResourceAccess("sample", sampleId, orgSlug);
  if (!access.ok) return { error: access.error } as const;

  const sample = await getSampleWithStages(sampleId);
  if (!sample) return { error: "Sample not found" } as const;

  const org = await getOrganizationById(access.ctx.organizationId);

  const signatureRows = await db
    .select()
    .from(electronicSignature)
    .where(
      and(
        eq(electronicSignature.organizationId, access.ctx.organizationId),
        eq(electronicSignature.resourceType, REPORT_RESOURCE_TYPE),
        eq(electronicSignature.resourceId, sampleId),
      ),
    )
    .orderBy(desc(electronicSignature.signedAt));

  const signatures: ReportSignatureView[] = signatureRows.map((s) => ({
    signerName: s.signerName,
    signerRole: s.signerRole,
    meaning: s.meaning,
    statement: s.statement,
    reason: s.reason,
    signedAt: s.signedAt,
    invalidatedAt: s.invalidatedAt,
    invalidationReason: s.invalidationReason,
    contentHash: s.contentHash,
  }));

  return { ok: true, access, sample, organizationName: org?.name ?? "Archon", signatures } as const;
}

/**
 * Everyone who produced a result on this sample: whoever executed a protocol
 * (ran the panel) and whoever completed a stage that carries one. Generic on
 * purpose — it does not assume a stage is named "Process" or that there is
 * exactly one test, so it holds for any workflow shape, not just the
 * urinalysis example.
 *
 * Deliberately keyed off `stage.completedBy`, not `protocolExecution.executedBy`.
 * The latter is set once, whenever the execution row is created — for a stage
 * with `protocolIds`, that happens automatically at sample registration (see
 * `createSampleAction`), so it usually names whoever registered the sample,
 * not whoever went on to fill in the results. `completedBy` is set only when
 * a person actually advances past the stage, which is a far better proxy for
 * "did the work" — see `advanceSampleAction`.
 */
function testPerformerIds(sample: NonNullable<Awaited<ReturnType<typeof getSampleWithStages>>>): Set<string> {
  const ids = new Set<string>();
  for (const stage of sample.stages) {
    if (stage.protocolExecutions.length > 0 && stage.completedBy) {
      ids.add(stage.completedBy);
    }
  }
  return ids;
}

/** Whether the report currently has a valid (non-invalidated, non-stale) verification signature. */
export async function getSampleReportStatusAction(sampleId: string, orgSlug: string) {
  const ctx = await loadReportContext(sampleId, orgSlug);
  if ("error" in ctx) return { error: ctx.error };

  const { payloadForSigning } = generateSampleReportHtml(ctx.sample, {
    organizationName: ctx.organizationName,
    signatures: ctx.signatures,
  });

  const activeSignature = ctx.signatures.find((s) => !s.invalidatedAt);
  if (!activeSignature) return { success: true as const, isVerified: false };

  const { createHash } = await import("crypto");
  const currentHash = createHash("sha256").update(payloadForSigning, "utf8").digest("hex");
  return { success: true as const, isVerified: activeSignature.contentHash === currentHash };
}

export async function generateSampleReportAction(sampleId: string, orgSlug: string) {
  const ctx = await loadReportContext(sampleId, orgSlug);
  if ("error" in ctx) return { error: ctx.error };

  const { html } = generateSampleReportHtml(ctx.sample, {
    organizationName: ctx.organizationName,
    signatures: ctx.signatures,
  });

  return { success: true as const, html };
}

export interface VerifySampleReportInput {
  sampleId: string;
  orgSlug: string;
  password: string;
  reason?: string;
}

export async function verifySampleReportAction(input: VerifySampleReportInput) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const ctx = await loadReportContext(input.sampleId, input.orgSlug);
  if ("error" in ctx) return { error: ctx.error };

  if (ctx.sample.status === "REJECTED") {
    return { error: "A rejected sample has no report to verify." };
  }

  const performers = testPerformerIds(ctx.sample);
  if (performers.has(session.user.id)) {
    return {
      error:
        "You performed testing on this sample. A different scientist must verify the report — that is the point of the check.",
    };
  }

  const { payloadForSigning } = generateSampleReportHtml(ctx.sample, {
    organizationName: ctx.organizationName,
    signatures: ctx.signatures,
  });

  // Delegates to the one function that writes an electronic_signature row
  // and logs it — see the module comment. Nothing here touches the audit
  // trail or the signature table directly.
  const signed = await signRecordAction({
    orgSlug: input.orgSlug,
    resourceKind: "sample",
    resourceType: REPORT_RESOURCE_TYPE,
    resourceId: input.sampleId,
    content: payloadForSigning,
    meaning: "VERIFICATION",
    password: input.password,
    reason: input.reason,
  });

  if ("error" in signed) return { error: signed.error };
  return { success: true as const };
}

export interface EmailSampleReportInput {
  sampleId: string;
  orgSlug: string;
  to: string;
}

export async function emailSampleReportAction(input: EmailSampleReportInput) {
  const ctx = await loadReportContext(input.sampleId, input.orgSlug);
  if ("error" in ctx) return { error: ctx.error };

  const to = input.to.trim();
  if (!to) return { error: "A recipient email address is required." };

  const { html, payloadForSigning } = generateSampleReportHtml(ctx.sample, {
    organizationName: ctx.organizationName,
    signatures: ctx.signatures,
  });

  const activeSignature = ctx.signatures.find((s) => !s.invalidatedAt);
  if (!activeSignature) {
    return { error: "This report has not been verified yet. It cannot be sent." };
  }
  const { createHash } = await import("crypto");
  const currentHash = createHash("sha256").update(payloadForSigning, "utf8").digest("hex");
  if (activeSignature.contentHash !== currentHash) {
    return { error: "A result has changed since this report was verified. Re-verify before sending." };
  }

  const sent = await sendEmail({
    to,
    subject: `Sample Report — ${ctx.sample.externalId}`,
    html,
    text: `Sample report for ${escapeHtml(ctx.sample.externalId)} is attached as HTML. View it in Archon for the full formatted report.`,
  });

  if (!sent.ok) {
    return { error: sent.error ?? "Failed to send the report email." };
  }

  await logAuditEvent({
    action: "EMAIL_SAMPLE_REPORT",
    resourceType: "SAMPLE",
    resourceId: input.sampleId,
    metadata: { to, externalId: ctx.sample.externalId },
  });

  return { success: true as const };
}
