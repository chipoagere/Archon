"use server";

import { and, desc, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/src/lib/db";
import { electronicSignature, sampleCorrectionRequest, sampleReportRetraction } from "@/src/lib/db/schema";
import { getSampleWithStages } from "@/src/lib/db/queries/samples";
import { getSampleResultsWithEnterer } from "@/src/lib/db/queries/lab-results";
import { getSampleTypeTree } from "@/src/lib/db/queries/lab-config";
import { getPatientForSample } from "@/src/lib/db/queries/patients";
import { getOrganizationById } from "@/src/lib/db/queries/organizations";
import { checkRecordingForOrg, tryResourceAccess } from "@/src/lib/auth/access";
import { getSession } from "@/src/lib/auth/get-session";
import { signRecordAction } from "./signatures";
import { logAuditEvent } from "./audit";
import {
  generateSampleReportHtml,
  generateRetractionNoticeHtml,
  type ReportSignatureView,
  type ReportRetractionView,
  type ClinicalReportData,
} from "@/src/lib/samples/report";
import { sendEmail, escapeHtml } from "@/src/lib/email/mailer";
import { buildWorksheet, requestedTestIds } from "@/src/lib/lab/worksheet";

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

  // The dynamic LIMS (clinical) module keeps its results in `sampleResult`,
  // entirely separate from the research-workflow `protocolExecution` rows
  // `getSampleWithStages` returns — a sample with a `sampleTypeId` has none
  // of the latter. Without this, the report had nothing to render for a
  // clinical sample but patient/cover details: a data-binding gap, not a
  // template one. See `generateSampleReportHtml`.
  let clinical: ClinicalReportData | null = null;
  if (sample.sampleTypeId) {
    const [tree, results, patient] = await Promise.all([
      getSampleTypeTree(sample.sampleTypeId, { activeOnly: false }),
      getSampleResultsWithEnterer(sampleId),
      getPatientForSample(sampleId),
    ]);
    if (tree) {
      const worksheet = buildWorksheet({
        sampleType: tree.sampleType,
        groups: tree.groups,
        tests: tree.tests,
        fields: tree.fields,
        results,
        requested: requestedTestIds(sample.metadata as Record<string, unknown> | null),
      });
      clinical = {
        worksheet,
        patient: patient
          ? {
              fullName: patient.fullName,
              sex: patient.sex,
              dateOfBirth: patient.dateOfBirth,
              hospitalNumber: patient.hospitalNumber,
            }
          : null,
      };
    }
  }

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

  const pendingCorrections = await db
    .select()
    .from(sampleCorrectionRequest)
    .where(
      and(
        eq(sampleCorrectionRequest.sampleId, sampleId),
        eq(sampleCorrectionRequest.status, "PENDING"),
      ),
    )
    .orderBy(desc(sampleCorrectionRequest.requestedAt));

  const retractionRows = await db
    .select()
    .from(sampleReportRetraction)
    .where(eq(sampleReportRetraction.sampleId, sampleId))
    .orderBy(desc(sampleReportRetraction.retractedAt));

  const activeSignature = signatures.find((s) => !s.invalidatedAt) ?? null;
  // A retraction is "active" — the report is currently flagged RETRACTED —
  // only until a newer signature supersedes it (the normal re-verify after a
  // correction). Without that check, a sample correctly re-verified after
  // being retracted would go on showing the old retraction banner forever.
  const latestRetraction = retractionRows[0] ?? null;
  const retraction: ReportRetractionView | null =
    latestRetraction && (!activeSignature || activeSignature.signedAt <= latestRetraction.retractedAt)
      ? {
          reason: latestRetraction.reason,
          retractedByName: await resolveUserName(latestRetraction.retractedBy),
          retractedAt: latestRetraction.retractedAt,
        }
      : null;

  return {
    ok: true,
    access,
    sample,
    organizationName: org?.name ?? "Archon",
    signatures,
    clinical,
    pendingCorrections,
    retraction,
    latestRetractionRow: latestRetraction,
  } as const;
}

async function resolveUserName(userId: string): Promise<string> {
  const row = await db.query.user.findFirst({ where: (u, { eq }) => eq(u.id, userId) });
  return row?.name ?? "Unknown";
}

/**
 * Everyone who produced a result on this sample: whoever executed a protocol
 * (ran the panel), whoever completed a stage that carries one, and — for the
 * dynamic LIMS module — whoever entered or corrected a `sampleResult` row.
 * Generic on purpose — it does not assume a stage is named "Process" or that
 * there is exactly one test, so it holds for any workflow shape, not just the
 * urinalysis example.
 *
 * Deliberately keyed off `stage.completedBy`, not `protocolExecution.executedBy`.
 * The latter is set once, whenever the execution row is created — for a stage
 * with `protocolIds`, that happens automatically at sample registration (see
 * `createSampleAction`), so it usually names whoever registered the sample,
 * not whoever went on to fill in the results. `completedBy` is set only when
 * a person actually advances past the stage, which is a far better proxy for
 * "did the work" — see `advanceSampleAction`.
 *
 * `sampleResult.enteredBy` is overwritten in place on every correction (see
 * `upsertResult`), so it always names whoever last touched the value — which
 * is exactly who must be excluded from verifying it. It does mean a result's
 * *original* enterer stops being excluded once someone else corrects it; that
 * person is still named permanently in the audit trail, just not here.
 */
function testPerformerIds(
  sample: NonNullable<Awaited<ReturnType<typeof getSampleWithStages>>>,
  clinical: ClinicalReportData | null,
): Set<string> {
  const ids = new Set<string>();
  for (const stage of sample.stages) {
    if (stage.protocolExecutions.length > 0 && stage.completedBy) {
      ids.add(stage.completedBy);
    }
  }
  if (clinical) {
    const walk = (nodes: ClinicalReportData["worksheet"]["sections"][number]["tests"]) => {
      for (const node of nodes) {
        if (node.result?.enteredBy) ids.add(node.result.enteredBy);
        if (node.children.length) walk(node.children);
      }
    };
    for (const section of clinical.worksheet.sections) walk(section.tests);
  }
  return ids;
}

function sectionHasResult(
  nodes: ClinicalReportData["worksheet"]["sections"][number]["tests"],
): boolean {
  return nodes.some((node) => node.result != null || sectionHasResult(node.children));
}

/** Whether the report currently has a valid (non-invalidated, non-stale) verification signature. */
export async function getSampleReportStatusAction(sampleId: string, orgSlug: string) {
  const ctx = await loadReportContext(sampleId, orgSlug);
  if ("error" in ctx) return { error: ctx.error };

  const { payloadForSigning } = generateSampleReportHtml(ctx.sample, {
    organizationName: ctx.organizationName,
    signatures: ctx.signatures,
    clinical: ctx.clinical,
    retraction: ctx.retraction,
  });

  const activeSignature = ctx.signatures.find((s) => !s.invalidatedAt);
  if (!activeSignature) return { success: true as const, isVerified: false, isRetracted: !!ctx.retraction };

  const { createHash } = await import("crypto");
  const currentHash = createHash("sha256").update(payloadForSigning, "utf8").digest("hex");
  return {
    success: true as const,
    isVerified: activeSignature.contentHash === currentHash && !ctx.retraction,
    isRetracted: !!ctx.retraction,
  };
}

export async function generateSampleReportAction(sampleId: string, orgSlug: string) {
  const ctx = await loadReportContext(sampleId, orgSlug);
  if ("error" in ctx) return { error: ctx.error };

  const { html } = generateSampleReportHtml(ctx.sample, {
    organizationName: ctx.organizationName,
    signatures: ctx.signatures,
    clinical: ctx.clinical,
    retraction: ctx.retraction,
  });

  return { success: true as const, html };
}

/**
 * Everything a verifier needs to decide whether to sign, ask for a
 * correction, or correct-and-escalate: who is excluded, whether there is
 * already a pending correction request blocking sign-off, and whether the
 * report is currently retracted.
 */
export async function getVerificationContextAction(sampleId: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const ctx = await loadReportContext(sampleId, orgSlug);
  if ("error" in ctx) return { error: ctx.error };

  const performers = testPerformerIds(ctx.sample, ctx.clinical);
  return {
    success: true as const,
    cannotVerify: performers.has(session.user.id),
    pendingCorrections: ctx.pendingCorrections.map((c) => ({
      id: c.id,
      testName: c.testName,
      note: c.note,
      requestedAt: c.requestedAt,
    })),
    isRetracted: !!ctx.retraction,
    canRetract: ctx.access.ctx.role === "owner" || ctx.access.ctx.role === "admin",
  };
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

  // Verifying signs the report, which is a write. Generating and emailing one
  // are left open deliberately: they read records that already exist, and a
  // laboratory whose licence has lapsed keeps the right to hand over its own
  // results.
  const licensed = await checkRecordingForOrg(ctx.access.ctx.organizationId);
  if (!licensed.ok) return { error: licensed.error };

  if (ctx.sample.status === "REJECTED") {
    return { error: "A rejected sample has no report to verify." };
  }

  // Mirrors the guard in `advanceSampleAction`: a clinical report with zero
  // results entered has nothing to verify. Research samples have no
  // `clinical` context at all (see `loadReportContext`), so this never
  // blocks a protocol-based report.
  if (ctx.clinical) {
    const hasAnyResult = ctx.clinical.worksheet.sections.some((section) =>
      sectionHasResult(section.tests),
    );
    if (!hasAnyResult) {
      return {
        error: "No results have been entered for this specimen. Enter results before verifying the report.",
      };
    }
  }

  // At no point may the same person both produce/correct a result and verify
  // it — see the comment on `testPerformerIds`. This now also covers whoever
  // most recently corrected a clinical result, including a verifier who
  // corrected one themselves: that person is added to the performer set the
  // moment their correction lands, which is exactly what routes the report to
  // a *different* second verifier instead of letting them sign their own fix.
  const performers = testPerformerIds(ctx.sample, ctx.clinical);
  if (performers.has(session.user.id)) {
    return {
      error:
        "You performed or corrected testing on this sample. A different person must verify the report — that is the point of the check.",
    };
  }

  if (ctx.pendingCorrections.length > 0) {
    return {
      error:
        "There is a pending correction request on this report. It must be resolved — the result corrected and resaved — before the report can be verified.",
    };
  }

  const { payloadForSigning } = generateSampleReportHtml(ctx.sample, {
    organizationName: ctx.organizationName,
    signatures: ctx.signatures,
    clinical: ctx.clinical,
    retraction: ctx.retraction,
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

  if (ctx.retraction) {
    return {
      error:
        "This report was retracted. Send the retraction notice instead, or re-verify a corrected report before sending it.",
    };
  }

  const { html, payloadForSigning } = generateSampleReportHtml(ctx.sample, {
    organizationName: ctx.organizationName,
    signatures: ctx.signatures,
    clinical: ctx.clinical,
    retraction: ctx.retraction,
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

/**
 * "Request correction" — the verifier sends the report back to whoever
 * entered the data, with a note, instead of fixing it themselves. See the
 * module comment and the known-issue this closes: previously the only way
 * for a verifier to deal with a spotted error was to correct it directly,
 * which then locked them out of verifying their own fix.
 *
 * Creating a request does not touch the result itself — the original value
 * stands, flagged as under review, until the enterer resaves it. That resave
 * (via `saveResultsAction`) is what resolves the request; see there.
 */
export interface RequestResultCorrectionInput {
  sampleId: string;
  orgSlug: string;
  note: string;
  testCode?: string;
  testName?: string;
}

export async function requestResultCorrectionAction(input: RequestResultCorrectionInput) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const note = input.note.trim();
  if (!note) return { error: "Describe the error so the person who entered it knows what to fix." };

  const ctx = await loadReportContext(input.sampleId, input.orgSlug);
  if ("error" in ctx) return { error: ctx.error };

  const licensed = await checkRecordingForOrg(ctx.access.ctx.organizationId);
  if (!licensed.ok) return { error: licensed.error };

  if (ctx.sample.status === "REJECTED") {
    return { error: "A rejected sample has no report to request a correction on." };
  }

  await db.insert(sampleCorrectionRequest).values({
    id: crypto.randomUUID(),
    organizationId: ctx.access.ctx.organizationId,
    sampleId: input.sampleId,
    testCode: input.testCode ?? null,
    testName: input.testName ?? null,
    note,
    status: "PENDING",
    requestedBy: session.user.id,
    requestedAt: new Date(),
  });

  await logAuditEvent({
    action: "REQUEST_RESULT_CORRECTION",
    resourceType: "SAMPLE",
    resourceId: input.sampleId,
    organizationId: ctx.access.ctx.organizationId,
    metadata: { externalId: ctx.sample.externalId, testCode: input.testCode, testName: input.testName, note },
  });

  revalidatePath(`/${input.orgSlug}/clinical/samples/${input.sampleId}`, "page");
  revalidatePath(`/${input.orgSlug}/samples/${input.sampleId}`, "page");
  return { success: true as const };
}

export interface RetractSampleReportInput {
  sampleId: string;
  orgSlug: string;
  reason: string;
}

/**
 * Pull back a released report.
 *
 * Nothing is deleted or edited — the signature that released it stays on the
 * record, invalidated with the same reason, and this row is the only new
 * fact layered on top. A corrected report is verified and signed fresh
 * through the normal flow; that new signature is what makes
 * `loadReportContext` stop treating the sample as currently retracted.
 */
export async function retractSampleReportAction(input: RetractSampleReportInput) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const reason = input.reason.trim();
  if (!reason) return { error: "A reason is required to retract a report." };

  const ctx = await loadReportContext(input.sampleId, input.orgSlug);
  if ("error" in ctx) return { error: ctx.error };

  if (ctx.access.ctx.role !== "owner" && ctx.access.ctx.role !== "admin") {
    return { error: "Only an organization owner or admin may retract a released report." };
  }

  const licensed = await checkRecordingForOrg(ctx.access.ctx.organizationId);
  if (!licensed.ok) return { error: licensed.error };

  const activeSignature = ctx.signatures.find((s) => !s.invalidatedAt);
  if (!activeSignature) {
    return { error: "This report has not been released, so there is nothing to retract." };
  }
  if (ctx.retraction) {
    return { error: "This report is already retracted." };
  }

  const signatureRow = await db.query.electronicSignature.findFirst({
    where: and(
      eq(electronicSignature.organizationId, ctx.access.ctx.organizationId),
      eq(electronicSignature.resourceType, REPORT_RESOURCE_TYPE),
      eq(electronicSignature.resourceId, input.sampleId),
      isNull(electronicSignature.invalidatedAt),
    ),
  });

  if (signatureRow) {
    await db
      .update(electronicSignature)
      .set({
        invalidatedAt: new Date(),
        invalidatedBy: session.user.id,
        invalidationReason: `Report retracted: ${reason}`,
      })
      .where(eq(electronicSignature.id, signatureRow.id));
  }

  await db.insert(sampleReportRetraction).values({
    id: crypto.randomUUID(),
    organizationId: ctx.access.ctx.organizationId,
    sampleId: input.sampleId,
    retractedSignatureId: signatureRow?.id ?? null,
    reason,
    retractedBy: session.user.id,
    retractedAt: new Date(),
  });

  await logAuditEvent({
    action: "RETRACT_SAMPLE_REPORT",
    resourceType: "SAMPLE",
    resourceId: input.sampleId,
    organizationId: ctx.access.ctx.organizationId,
    metadata: { externalId: ctx.sample.externalId, reason, originalSigner: signatureRow?.signerName },
  });

  revalidatePath(`/${input.orgSlug}/clinical/samples/${input.sampleId}`, "page");
  revalidatePath(`/${input.orgSlug}/samples/${input.sampleId}`, "page");
  return { success: true as const };
}

/** The printable/emailable notice that a report was retracted. */
export async function generateRetractionNoticeAction(sampleId: string, orgSlug: string) {
  const ctx = await loadReportContext(sampleId, orgSlug);
  if ("error" in ctx) return { error: ctx.error };
  if (!ctx.retraction) return { error: "This report is not retracted." };

  const html = generateRetractionNoticeHtml(ctx.sample, {
    organizationName: ctx.organizationName,
    retraction: ctx.retraction,
  });
  return { success: true as const, html };
}

export interface EmailRetractionNoticeInput {
  sampleId: string;
  orgSlug: string;
  to: string;
}

export async function emailRetractionNoticeAction(input: EmailRetractionNoticeInput) {
  const ctx = await loadReportContext(input.sampleId, input.orgSlug);
  if ("error" in ctx) return { error: ctx.error };
  if (!ctx.retraction) return { error: "This report is not retracted." };

  const to = input.to.trim();
  if (!to) return { error: "A recipient email address is required." };

  const html = generateRetractionNoticeHtml(ctx.sample, {
    organizationName: ctx.organizationName,
    retraction: ctx.retraction,
  });

  const sent = await sendEmail({
    to,
    subject: `RETRACTION NOTICE — Sample Report ${ctx.sample.externalId}`,
    html,
    text: `The sample report for ${escapeHtml(ctx.sample.externalId)} has been retracted. Reason: ${escapeHtml(ctx.retraction.reason)}. View Archon for the full notice.`,
  });

  if (!sent.ok) return { error: sent.error ?? "Failed to send the retraction notice." };

  if (ctx.latestRetractionRow) {
    await db
      .update(sampleReportRetraction)
      .set({ noticeSentAt: new Date(), noticeSentTo: to })
      .where(eq(sampleReportRetraction.id, ctx.latestRetractionRow.id));
  }

  await logAuditEvent({
    action: "SEND_RETRACTION_NOTICE",
    resourceType: "SAMPLE",
    resourceId: input.sampleId,
    organizationId: ctx.access.ctx.organizationId,
    metadata: { to, externalId: ctx.sample.externalId },
  });

  return { success: true as const };
}
