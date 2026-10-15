"use server";

/**
 * External quality assessment / proficiency testing — ISO 15189 §7.3.7.3.
 *
 * Same role split as internal QC: owner/admin ("quality manager") enrol a
 * scheme and create rounds; any write-access member ("analyst") can submit
 * results and attach the provider's report. The provider's acceptable/
 * unacceptable verdict is recorded exactly as the provider states it —
 * Archon never computes or infers it.
 */

import { revalidatePath } from "next/cache";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { eqaScheme, eqaRound, eqaResult, type EqaRound } from "@/src/lib/db/schema";
import { checkEntitlement, tryWriteAccess } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";
import { logAuditEvent } from "./audit";
import { createNonconformityAction } from "./quality";
import { putObject } from "@/src/lib/storage";

function isManager(role: string) {
  return role === "owner" || role === "admin";
}

export interface CreateEqaSchemeInput {
  orgSlug: string;
  provider: string;
  programme: string;
  testIds: string[];
  enrolmentStart?: string;
  enrolmentEnd?: string;
  cycleFrequency?: "DAILY" | "WEEKDAYS" | "WEEKLY" | "MONTHLY";
}

export async function createEqaSchemeAction(input: CreateEqaSchemeInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (!isManager(ctx.role)) return { error: "Only an owner or administrator may enrol an EQA scheme." };
  if (!input.provider?.trim()) return { error: "A provider is required." };
  if (!input.programme?.trim()) return { error: "A programme is required." };

  const [row] = await db
    .insert(eqaScheme)
    .values({
      id: crypto.randomUUID(),
      organizationId: ctx.organizationId,
      provider: input.provider.trim(),
      programme: input.programme.trim(),
      testIds: input.testIds,
      enrolmentStart: input.enrolmentStart ? new Date(input.enrolmentStart) : null,
      enrolmentEnd: input.enrolmentEnd ? new Date(input.enrolmentEnd) : null,
      cycleFrequency: input.cycleFrequency ?? null,
      createdBy: ctx.userId,
    })
    .returning();

  await logAuditEvent({
    action: "CREATE_EQA_SCHEME",
    resourceType: "EQA_SCHEME",
    resourceId: row.id,
    organizationId: ctx.organizationId,
    metadata: { provider: row.provider, programme: row.programme },
  });

  revalidatePath(`/${input.orgSlug}/quality/eqa`);
  return { success: true as const, scheme: row };
}

export interface CreateEqaRoundInput {
  orgSlug: string;
  schemeId: string;
  roundIdentifier: string;
  sampleReceivedDate?: string;
  resultDueDate?: string;
}

export async function createEqaRoundAction(input: CreateEqaRoundInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  const [scheme] = await db
    .select({ id: eqaScheme.id })
    .from(eqaScheme)
    .where(and(eq(eqaScheme.id, input.schemeId), eq(eqaScheme.organizationId, ctx.organizationId)))
    .limit(1);
  if (!scheme) return { error: "Scheme not found." };

  const [row] = await db
    .insert(eqaRound)
    .values({
      id: crypto.randomUUID(),
      organizationId: ctx.organizationId,
      schemeId: input.schemeId,
      roundIdentifier: input.roundIdentifier.trim(),
      sampleReceivedDate: input.sampleReceivedDate ? new Date(input.sampleReceivedDate) : null,
      resultDueDate: input.resultDueDate ? new Date(input.resultDueDate) : null,
      createdBy: ctx.userId,
    })
    .returning();

  await logAuditEvent({
    action: "CREATE_EQA_ROUND",
    resourceType: "EQA_ROUND",
    resourceId: row.id,
    organizationId: ctx.organizationId,
    metadata: { schemeId: input.schemeId, roundIdentifier: row.roundIdentifier },
  });

  revalidatePath(`/${input.orgSlug}/quality/eqa`);
  return { success: true as const, round: row };
}

export interface SubmitEqaResultInput {
  orgSlug: string;
  roundId: string;
  testId: string;
  /** Exact decimal string. */
  value: string;
}

export async function submitEqaResultAction(input: SubmitEqaResultInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const [round] = await db
    .select()
    .from(eqaRound)
    .where(and(eq(eqaRound.id, input.roundId), eq(eqaRound.organizationId, ctx.organizationId)))
    .limit(1);
  if (!round) return { error: "Round not found." };

  await db
    .insert(eqaResult)
    .values({
      id: crypto.randomUUID(),
      organizationId: ctx.organizationId,
      roundId: input.roundId,
      testId: input.testId,
      value: input.value,
    })
    .onConflictDoUpdate({
      target: [eqaResult.roundId, eqaResult.testId],
      set: { value: input.value },
    });

  await db.update(eqaRound).set({ submittedDate: new Date() }).where(eq(eqaRound.id, input.roundId));

  await logAuditEvent({
    action: "UPDATE_EQA_ROUND",
    resourceType: "EQA_ROUND",
    resourceId: input.roundId,
    organizationId: ctx.organizationId,
    metadata: { action: "submit_result", testId: input.testId },
  });

  revalidatePath(`/${input.orgSlug}/quality/eqa`);
  return { success: true as const };
}

export interface RecordEqaEvaluationInput {
  orgSlug: string;
  roundId: string;
  testId: string;
  score?: string;
  acceptable: boolean;
}

/**
 * Records the provider's own verdict for one analyte in a round. An
 * unacceptable result auto-creates a nonconformity, linked to the round —
 * skipped if that analyte in that round already has one (avoids duplicates
 * on a re-entry/correction of the same evaluation).
 */
export async function recordEqaEvaluationAction(input: RecordEqaEvaluationInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const [round] = await db
    .select()
    .from(eqaRound)
    .where(and(eq(eqaRound.id, input.roundId), eq(eqaRound.organizationId, ctx.organizationId)))
    .limit(1);
  if (!round) return { error: "Round not found." };

  const [existing] = await db
    .select()
    .from(eqaResult)
    .where(and(eq(eqaResult.roundId, input.roundId), eq(eqaResult.testId, input.testId)))
    .limit(1);

  let nonconformityId = existing?.nonconformityId ?? null;
  if (!input.acceptable && !nonconformityId) {
    const nc = await createNonconformityAction({
      orgSlug: input.orgSlug,
      title: `EQA unacceptable result — round ${round.roundIdentifier}`,
      description: `Provider reported an unacceptable result for analyte ${input.testId} in EQA round ${round.roundIdentifier}.`,
      severity: "MAJOR",
      source: "EQA_UNACCEPTABLE",
      relatedResourceType: "EQA_ROUND",
      relatedResourceId: input.roundId,
    });
    if ("success" in nc && nc.nonconformity) nonconformityId = nc.nonconformity.id;
  }

  await db
    .insert(eqaResult)
    .values({
      id: crypto.randomUUID(),
      organizationId: ctx.organizationId,
      roundId: input.roundId,
      testId: input.testId,
      score: input.score ?? null,
      acceptable: input.acceptable,
      nonconformityId,
    })
    .onConflictDoUpdate({
      target: [eqaResult.roundId, eqaResult.testId],
      set: { score: input.score ?? null, acceptable: input.acceptable, nonconformityId },
    });

  await db.update(eqaRound).set({ evaluationReceivedDate: new Date() }).where(eq(eqaRound.id, input.roundId));

  await logAuditEvent({
    action: "UPDATE_EQA_ROUND",
    resourceType: "EQA_ROUND",
    resourceId: input.roundId,
    organizationId: ctx.organizationId,
    metadata: { action: "record_evaluation", testId: input.testId, acceptable: input.acceptable },
  });

  revalidatePath(`/${input.orgSlug}/quality/eqa`);
  return { success: true as const };
}

export async function attachEqaReportAction(
  orgSlug: string,
  roundId: string,
  file: { filename: string; originalName: string; mimeType: string; size: number; buffer: Buffer },
) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const [round] = await db
    .select()
    .from(eqaRound)
    .where(and(eq(eqaRound.id, roundId), eq(eqaRound.organizationId, ctx.organizationId)))
    .limit(1);
  if (!round) return { error: "Round not found." };

  const storagePath = `eqa-reports/${ctx.organizationId}/${roundId}/${file.filename}`;
  await putObject(storagePath, file.buffer, file.mimeType);

  await db
    .update(eqaRound)
    .set({
      reportStoragePath: storagePath,
      reportFilename: file.filename,
      reportOriginalName: file.originalName,
      reportMimeType: file.mimeType,
      reportSize: file.size,
      reportUploadedBy: ctx.userId,
    })
    .where(eq(eqaRound.id, roundId));

  await logAuditEvent({
    action: "ATTACH_EQA_REPORT",
    resourceType: "EQA_ROUND",
    resourceId: roundId,
    organizationId: ctx.organizationId,
    metadata: { filename: file.originalName },
  });

  revalidatePath(`/${orgSlug}/quality/eqa`);
  return { success: true as const };
}

/** Rounds whose result is overdue — due date passed with nothing submitted. */
export async function overdueEqaRounds(organizationId: string): Promise<EqaRound[]> {
  return db
    .select()
    .from(eqaRound)
    .where(
      and(
        eq(eqaRound.organizationId, organizationId),
        isNull(eqaRound.submittedDate),
        sql`${eqaRound.resultDueDate} IS NOT NULL`,
        lt(eqaRound.resultDueDate, new Date()),
      ),
    );
}
