"use server";

/**
 * Management review — ISO 15189 §8.9.
 *
 * Creating a review snapshots Archon's own data immutably at that moment —
 * never recomputed, since a signed set of minutes must forever reflect what
 * was actually reviewed that day, not whatever the live numbers say later.
 * Minutes are finalised with the same content-bound electronic signature
 * every other signed record in this system uses; a signed review's agenda,
 * decisions and minutes cannot be edited — invalidate the signature first
 * (`invalidateSignatureAction`, reused as-is) and record a fresh one.
 */

import { revalidatePath } from "next/cache";
import { and, desc, eq, isNull, lt, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  managementReview,
  managementReviewAction,
  electronicSignature,
  nonconformity,
  competencyRecord,
  equipment,
  type ManagementReviewAgendaInput,
  type ManagementReviewSnapshot,
} from "@/src/lib/db/schema";
import { checkEntitlement, tryWriteAccess } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";
import { logAuditEvent } from "./audit";
import { signRecordAction, hashContent } from "./signatures";
import { verifyAuditChain } from "@/src/lib/audit/chain";
import { assessReadiness } from "@/src/lib/compliance/readiness";

function isManager(role: string) {
  return role === "owner" || role === "admin";
}

/**
 * Typical ISO 15189:2022 §8.9.2 agenda inputs. Seeded as a starting
 * checklist, not authoritative text.
 *
 * TODO: verify this list and its wording against a licensed copy of ISO
 * 15189:2022 §8.9.2 before relying on it as a complete agenda for an
 * actual accreditation review — reconstructed from the standard's known
 * structure, the same caveat already carried by the §6.4.x clause
 * citations in built-in-frameworks.ts and evidence-pack.ts.
 */
export const DEFAULT_AGENDA_INPUTS: string[] = [
  "Status of actions from previous management reviews",
  "Changes in internal and external issues relevant to the quality management system",
  "Fulfilment of quality objectives",
  "Adequacy of resources",
  "Results of risk identification and management of opportunities for improvement",
  "Results of process improvement actions",
  "Outcome(s) of the most recent internal audits",
  "Assessment outcomes by external bodies",
  "Changes in volume and type of work, or in the scope of laboratory activities",
  "Feedback from users and staff, including complaints",
  "Results of participation in interlaboratory comparisons (EQA/PT)",
  "Monitoring and reporting of errors, incident reports, risk management, and improvement of processes",
  "Performance of external providers (suppliers)",
  "Results of quality indicator monitoring, including internal quality control",
  "Nonconformities and corrective actions",
  "Outcomes of continual improvement, including the current status of action plans",
  "Other relevant factors, e.g. monitoring activities and training",
  "New or revised regulatory or accreditation requirements",
  "Recommendations for improvement",
];

async function buildSnapshot(organizationId: string, previousReviewId: string | null): Promise<ManagementReviewSnapshot> {
  const [chain, readiness] = await Promise.all([verifyAuditChain(organizationId), assessReadiness(organizationId)]);
  const f = readiness.facts;

  const [nonconformityRows, competencyRows, equipmentRows] = await Promise.all([
    db
      .select({
        open: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.status} NOT IN ('CLOSED','CANCELLED'))::int`,
        overdue: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.status} NOT IN ('CLOSED','CANCELLED') AND ${nonconformity.dueAt} IS NOT NULL AND ${nonconformity.dueAt} < NOW())::int`,
      })
      .from(nonconformity)
      .where(eq(nonconformity.organizationId, organizationId)),

    db
      .select({ expired: sql<number>`COUNT(*) FILTER (WHERE ${competencyRecord.status} = 'EXPIRED')::int` })
      .from(competencyRecord)
      .where(eq(competencyRecord.organizationId, organizationId)),

    db
      .select({
        overdue: sql<number>`COUNT(*) FILTER (WHERE ${equipment.requiresCalibration} AND (${equipment.nextCalibrationDate} IS NULL OR ${equipment.nextCalibrationDate} < NOW()))::int`,
      })
      .from(equipment)
      .where(eq(equipment.organizationId, organizationId)),
  ]);

  return {
    nonconformityOpenCount: nonconformityRows[0]?.open ?? 0,
    nonconformityOverdueCount: nonconformityRows[0]?.overdue ?? 0,
    iqcRejectedRunCount: f.iqcRejectedRunCount,
    iqcRejectedRunsWithoutActionCount: f.iqcRejectedRunsWithoutActionCount,
    eqaUnacceptableCount: f.eqaUnacceptableCount,
    eqaOverdueRoundCount: f.eqaOverdueRoundCount,
    competencyExpiredCount: competencyRows[0]?.expired ?? 0,
    equipmentOverdueCount: equipmentRows[0]?.overdue ?? 0,
    auditChainValid: chain.valid,
    evidencedOverallScore: readiness.evidencedOverallScore,
    ...(previousReviewId ? { previousReviewId } : {}),
  };
}

export interface CreateManagementReviewInput {
  orgSlug: string;
  reviewDate: string;
  chairUserId: string;
  attendeeUserIds?: string[];
  attendeeFreeText?: string;
  agendaInputs?: ManagementReviewAgendaInput[];
}

export async function createManagementReviewAction(input: CreateManagementReviewInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (!isManager(ctx.role)) {
    return { error: "Only an owner or administrator may convene a management review." };
  }

  const [previous] = await db
    .select({ id: managementReview.id })
    .from(managementReview)
    .where(eq(managementReview.organizationId, ctx.organizationId))
    .orderBy(desc(managementReview.reviewDate))
    .limit(1);

  const snapshot = await buildSnapshot(ctx.organizationId, previous?.id ?? null);

  const agendaInputs =
    input.agendaInputs ?? DEFAULT_AGENDA_INPUTS.map((item) => ({ item, checked: false }));

  const [row] = await db
    .insert(managementReview)
    .values({
      id: crypto.randomUUID(),
      organizationId: ctx.organizationId,
      reviewDate: new Date(input.reviewDate),
      chairUserId: input.chairUserId,
      attendeeUserIds: input.attendeeUserIds ?? [],
      attendeeFreeText: input.attendeeFreeText ?? null,
      agendaInputs,
      snapshot,
      createdBy: ctx.userId,
    })
    .returning();

  await logAuditEvent({
    action: "CREATE_MANAGEMENT_REVIEW",
    resourceType: "MANAGEMENT_REVIEW",
    resourceId: row.id,
    organizationId: ctx.organizationId,
    metadata: { reviewDate: input.reviewDate, chairUserId: input.chairUserId },
  });

  revalidatePath(`/${input.orgSlug}/quality/management-review`);
  return { success: true as const, review: row };
}

export interface UpdateManagementReviewInput {
  orgSlug: string;
  reviewId: string;
  agendaInputs?: ManagementReviewAgendaInput[];
  decisions?: string;
  minutes?: string;
}

/** Refused once the review's minutes are signed — amend via invalidate + re-sign, never a silent edit. */
export async function updateManagementReviewAction(input: UpdateManagementReviewInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const [review] = await db
    .select()
    .from(managementReview)
    .where(and(eq(managementReview.id, input.reviewId), eq(managementReview.organizationId, ctx.organizationId)))
    .limit(1);
  if (!review) return { error: "Review not found." };

  const [activeSignature] = await db
    .select({ id: electronicSignature.id })
    .from(electronicSignature)
    .where(
      and(
        eq(electronicSignature.resourceType, "MANAGEMENT_REVIEW"),
        eq(electronicSignature.resourceId, input.reviewId),
        isNull(electronicSignature.invalidatedAt),
      ),
    )
    .limit(1);
  if (activeSignature) {
    return {
      error: "These minutes are signed and cannot be edited. Invalidate the existing signature with a reason, then record a fresh one after correcting it.",
    };
  }

  await db
    .update(managementReview)
    .set({
      agendaInputs: input.agendaInputs ?? review.agendaInputs,
      decisions: input.decisions ?? review.decisions,
      minutes: input.minutes ?? review.minutes,
      updatedAt: new Date(),
    })
    .where(eq(managementReview.id, input.reviewId));

  await logAuditEvent({
    action: "UPDATE_MANAGEMENT_REVIEW_ACTION",
    resourceType: "MANAGEMENT_REVIEW",
    resourceId: input.reviewId,
    organizationId: ctx.organizationId,
    metadata: { action: "update_minutes" },
  });

  revalidatePath(`/${input.orgSlug}/quality/management-review`);
  return { success: true as const };
}

/**
 * Finalises the minutes with the chair's electronic signature. The exact
 * content signed is the review's agenda, decisions and minutes — altering
 * any of them after signing is exactly what breaks the content-binding
 * digest and is refused by `updateManagementReviewAction` above.
 */
export async function signManagementReviewAction(orgSlug: string, reviewId: string, password: string) {
  const [review] = await db.select().from(managementReview).where(eq(managementReview.id, reviewId)).limit(1);
  if (!review) return { error: "Review not found." };

  const content = JSON.stringify({
    agendaInputs: review.agendaInputs,
    decisions: review.decisions,
    minutes: review.minutes,
  });

  const result = await signRecordAction({
    orgSlug,
    resourceKind: "managementReview",
    resourceType: "MANAGEMENT_REVIEW",
    resourceId: reviewId,
    content,
    meaning: "APPROVAL",
    password,
    reason: "Management review minutes finalised by the chair.",
  });

  if ("error" in result) return result;

  await logAuditEvent({
    action: "SIGN_MANAGEMENT_REVIEW",
    resourceType: "MANAGEMENT_REVIEW",
    resourceId: reviewId,
    metadata: { contentHash: await hashContent(content) },
  });

  revalidatePath(`/${orgSlug}/quality/management-review`);
  return { success: true as const };
}

export interface CreateManagementReviewActionInput {
  orgSlug: string;
  reviewId: string;
  description: string;
  ownerUserId: string;
  dueDate: string;
}

export async function createManagementReviewActionItemAction(input: CreateManagementReviewActionInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const [review] = await db
    .select({ id: managementReview.id })
    .from(managementReview)
    .where(and(eq(managementReview.id, input.reviewId), eq(managementReview.organizationId, ctx.organizationId)))
    .limit(1);
  if (!review) return { error: "Review not found." };
  if (!input.description?.trim()) return { error: "A description is required." };

  const [row] = await db
    .insert(managementReviewAction)
    .values({
      id: crypto.randomUUID(),
      reviewId: input.reviewId,
      description: input.description.trim(),
      ownerUserId: input.ownerUserId,
      dueDate: new Date(input.dueDate),
    })
    .returning();

  revalidatePath(`/${input.orgSlug}/quality/management-review`);
  return { success: true as const, action: row };
}

export async function updateManagementReviewActionStatusAction(
  orgSlug: string,
  actionId: string,
  status: "PLANNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED",
) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  await db
    .update(managementReviewAction)
    .set({ status, closedAt: status === "COMPLETED" || status === "CANCELLED" ? new Date() : null })
    .where(eq(managementReviewAction.id, actionId));

  revalidatePath(`/${orgSlug}/quality/management-review`);
  return { success: true as const };
}

/** The most recent review's actions still open past their due date. */
export async function overdueManagementReviewActions(reviewId: string) {
  return db
    .select()
    .from(managementReviewAction)
    .where(
      and(
        eq(managementReviewAction.reviewId, reviewId),
        sql`${managementReviewAction.status} NOT IN ('COMPLETED', 'CANCELLED')`,
        lt(managementReviewAction.dueDate, new Date()),
      ),
    );
}
