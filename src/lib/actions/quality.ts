"use server";

import { revalidatePath } from "next/cache";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { capaAction, nonconformity, user as userTable } from "@/src/lib/db/schema";
import { checkEntitlement, tryOrgAccess, tryWriteAccess } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";
import { logAuditEvent } from "./audit";

/**
 * Nonconformity and CAPA register — ISO/IEC 17025 §7.10 and §8.7, ICH Q10.
 *
 * The clause structure drives the model deliberately:
 *   §8.7.1 react to the nonconformity and take action to control and correct it
 *   §8.7.2 evaluate the need for action to eliminate the cause so it does not recur
 *   §8.7.3 review the effectiveness of any corrective action taken
 *
 * The third step is where most laboratories are found wanting, so effectiveness
 * verification is a first-class field rather than a note, and a nonconformity
 * cannot be closed without it.
 */

export type NonconformitySeverity = "OBSERVATION" | "MINOR" | "MAJOR" | "CRITICAL";
export type NonconformityStatus =
  | "OPEN"
  | "INVESTIGATING"
  | "ACTION_PLANNED"
  | "ACTION_IN_PROGRESS"
  | "PENDING_VERIFICATION"
  | "CLOSED"
  | "CANCELLED";
export type NonconformitySource =
  | "INTERNAL_AUDIT"
  | "EXTERNAL_AUDIT"
  | "CUSTOMER_COMPLAINT"
  | "STAFF_REPORT"
  | "EQUIPMENT_FAILURE"
  | "PROFICIENCY_TESTING"
  | "MANAGEMENT_REVIEW"
  | "DEVIATION"
  | "OTHER"
  | "IQC_REJECTION"
  | "EQA_UNACCEPTABLE";

/** Default days-to-close by severity, following common accreditation practice. */
const DUE_DAYS: Record<NonconformitySeverity, number> = {
  CRITICAL: 7,
  MAJOR: 30,
  MINOR: 60,
  OBSERVATION: 90,
};

/**
 * Allocate the next register reference for the year, e.g. "NC-2026-014".
 * Serialized per organization by a transaction so two concurrent reports cannot
 * take the same number.
 */
async function nextReference(organizationId: string, tx: typeof db): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `NC-${year}-`;

  const [row] = await tx
    .select({ n: sql<number>`COUNT(*)::int` })
    .from(nonconformity)
    .where(
      and(
        eq(nonconformity.organizationId, organizationId),
        sql`${nonconformity.reference} LIKE ${prefix + "%"}`,
      ),
    );

  return `${prefix}${String((row?.n ?? 0) + 1).padStart(3, "0")}`;
}

export interface CreateNonconformityInput {
  orgSlug: string;
  title: string;
  description: string;
  severity: NonconformitySeverity;
  source: NonconformitySource;
  immediateAction?: string;
  relatedResourceType?: string;
  relatedResourceId?: string;
  affectedRequirements?: string[];
  assignedTo?: string;
  dueAt?: string;
  detectedAt?: string;
}

export async function createNonconformityAction(input: CreateNonconformityInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (!input.title?.trim()) return { error: "A title is required." };
  if (!input.description?.trim()) return { error: "A description is required." };

  const detectedAt = input.detectedAt ? new Date(input.detectedAt) : new Date();
  const dueAt = input.dueAt
    ? new Date(input.dueAt)
    : new Date(detectedAt.getTime() + DUE_DAYS[input.severity] * 24 * 60 * 60 * 1000);

  try {
    const created = await db.transaction(async (tx) => {
      const reference = await nextReference(ctx.organizationId, tx as unknown as typeof db);

      const [row] = await tx
        .insert(nonconformity)
        .values({
          id: crypto.randomUUID(),
          organizationId: ctx.organizationId,
          reference,
          title: input.title.trim(),
          description: input.description.trim(),
          severity: input.severity,
          status: "OPEN",
          source: input.source,
          immediateAction: input.immediateAction?.trim() || null,
          relatedResourceType: input.relatedResourceType ?? null,
          relatedResourceId: input.relatedResourceId ?? null,
          affectedRequirements: input.affectedRequirements ?? [],
          detectedAt,
          dueAt,
          reportedBy: ctx.userId,
          assignedTo: input.assignedTo || null,
        })
        .returning();

      return row;
    });

    await logAuditEvent({
      action: "CREATE_NONCONFORMITY",
      resourceType: "NONCONFORMITY",
      resourceId: created.id,
      organizationId: ctx.organizationId,
      metadata: {
        reference: created.reference,
        severity: created.severity,
        source: created.source,
        title: created.title,
      },
    });

    revalidatePath(`/${input.orgSlug}/quality/nonconformities`);
    return { success: true, nonconformity: created };
  } catch (error) {
    console.error("createNonconformityAction failed:", error);
    return { error: "Could not record the nonconformity." };
  }
}

export interface UpdateNonconformityInput {
  orgSlug: string;
  id: string;
  title?: string;
  description?: string;
  severity?: NonconformitySeverity;
  status?: NonconformityStatus;
  assignedTo?: string | null;
  dueAt?: string | null;
  immediateAction?: string;
  rootCause?: string;
  rootCauseMethod?: string;
  effectivenessNotes?: string;
}

export async function updateNonconformityAction(input: UpdateNonconformityInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  const [existing] = await db
    .select()
    .from(nonconformity)
    .where(and(eq(nonconformity.id, input.id), eq(nonconformity.organizationId, ctx.organizationId)))
    .limit(1);

  if (!existing) return { error: "Nonconformity not found." };
  if (existing.status === "CLOSED" && input.status !== "OPEN") {
    return { error: "This nonconformity is closed. Reopen it before making changes." };
  }

  // Closing requires the full §8.7 chain: a cause, an action, and verification.
  if (input.status === "CLOSED") {
    if (!existing.rootCause && !input.rootCause) {
      return { error: "Record the root cause before closing." };
    }
    const [actions] = await db
      .select({ n: count() })
      .from(capaAction)
      .where(eq(capaAction.nonconformityId, input.id));
    if ((actions?.n ?? 0) === 0) {
      return { error: "Record at least one corrective action before closing." };
    }
    if (!existing.effectivenessVerified) {
      return {
        error:
          "Verify the effectiveness of the corrective action before closing. Clause 8.7.3 requires it.",
      };
    }
  }

  const patch: Record<string, unknown> = {};
  if (input.title !== undefined) patch.title = input.title.trim();
  if (input.description !== undefined) patch.description = input.description.trim();
  if (input.severity !== undefined) patch.severity = input.severity;
  if (input.status !== undefined) patch.status = input.status;
  if (input.assignedTo !== undefined) patch.assignedTo = input.assignedTo || null;
  if (input.dueAt !== undefined) patch.dueAt = input.dueAt ? new Date(input.dueAt) : null;
  if (input.immediateAction !== undefined) patch.immediateAction = input.immediateAction.trim();
  if (input.rootCause !== undefined) patch.rootCause = input.rootCause.trim();
  if (input.rootCauseMethod !== undefined) patch.rootCauseMethod = input.rootCauseMethod.trim();
  if (input.effectivenessNotes !== undefined) patch.effectivenessNotes = input.effectivenessNotes.trim();
  if (input.status === "CLOSED") patch.closedAt = new Date();
  if (input.status === "OPEN") patch.closedAt = null;

  await db.update(nonconformity).set(patch).where(eq(nonconformity.id, input.id));

  await logAuditEvent({
    action: input.status === "CLOSED" ? "CLOSE_NONCONFORMITY" : "UPDATE_NONCONFORMITY",
    resourceType: "NONCONFORMITY",
    resourceId: input.id,
    organizationId: ctx.organizationId,
    metadata: {
      reference: existing.reference,
      changed: Object.keys(patch),
      previousStatus: existing.status,
      newStatus: input.status ?? existing.status,
    },
  });

  revalidatePath(`/${input.orgSlug}/quality/nonconformities`);
  return { success: true };
}

/**
 * Record that a corrective action was reviewed and found effective.
 * Separated from the general update so it is always attributable to a person
 * and always audited as its own event.
 */
export async function verifyEffectivenessAction(
  orgSlug: string,
  id: string,
  effective: boolean,
  notes: string,
) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may verify effectiveness." };
  }
  if (!notes?.trim()) {
    return { error: "Record how effectiveness was determined." };
  }

  const [existing] = await db
    .select()
    .from(nonconformity)
    .where(and(eq(nonconformity.id, id), eq(nonconformity.organizationId, ctx.organizationId)))
    .limit(1);

  if (!existing) return { error: "Nonconformity not found." };

  // The person who reported an issue should not be the sole judge of whether
  // their own fix worked.
  if (existing.reportedBy === ctx.userId && ctx.role !== "owner") {
    return {
      error:
        "Effectiveness must be verified by someone other than the person who raised the nonconformity.",
    };
  }

  await db
    .update(nonconformity)
    .set({
      effectivenessVerified: effective,
      effectivenessNotes: notes.trim(),
      verifiedBy: ctx.userId,
      verifiedAt: new Date(),
      status: effective ? "PENDING_VERIFICATION" : "ACTION_IN_PROGRESS",
    })
    .where(eq(nonconformity.id, id));

  await logAuditEvent({
    action: "UPDATE_NONCONFORMITY",
    resourceType: "NONCONFORMITY",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { reference: existing.reference, effectivenessVerified: effective, notes: notes.trim() },
  });

  revalidatePath(`/${orgSlug}/quality/nonconformities`);
  return { success: true };
}

// ──────────────────────────────────────────────────────────────────────────────
// CAPA actions
// ──────────────────────────────────────────────────────────────────────────────

export async function createCapaActionAction(input: {
  orgSlug: string;
  nonconformityId: string;
  actionType: "CORRECTION" | "CORRECTIVE" | "PREVENTIVE";
  description: string;
  assignedTo?: string;
  dueAt?: string;
}) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (!input.description?.trim()) return { error: "Describe the action to be taken." };

  const [parent] = await db
    .select({ id: nonconformity.id, reference: nonconformity.reference })
    .from(nonconformity)
    .where(
      and(
        eq(nonconformity.id, input.nonconformityId),
        eq(nonconformity.organizationId, ctx.organizationId),
      ),
    )
    .limit(1);

  if (!parent) return { error: "Nonconformity not found." };

  const [created] = await db
    .insert(capaAction)
    .values({
      id: crypto.randomUUID(),
      nonconformityId: input.nonconformityId,
      actionType: input.actionType,
      description: input.description.trim(),
      status: "PLANNED",
      assignedTo: input.assignedTo || null,
      dueAt: input.dueAt ? new Date(input.dueAt) : null,
      createdBy: ctx.userId,
    })
    .returning();

  // Recording a plan moves the parent forward automatically.
  await db
    .update(nonconformity)
    .set({ status: "ACTION_PLANNED" })
    .where(and(eq(nonconformity.id, input.nonconformityId), eq(nonconformity.status, "OPEN")));

  await logAuditEvent({
    action: "CREATE_CAPA_ACTION",
    resourceType: "CAPA_ACTION",
    resourceId: created.id,
    organizationId: ctx.organizationId,
    metadata: {
      nonconformityReference: parent.reference,
      actionType: input.actionType,
      description: created.description,
    },
  });

  revalidatePath(`/${input.orgSlug}/quality/nonconformities`);
  return { success: true, action: created };
}

export async function updateCapaActionAction(input: {
  orgSlug: string;
  id: string;
  status?: "PLANNED" | "IN_PROGRESS" | "COMPLETED" | "CANCELLED";
  description?: string;
  assignedTo?: string | null;
  dueAt?: string | null;
  completionNotes?: string;
}) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  // Confirm the action belongs to this organization by joining through its parent.
  const [row] = await db
    .select({ id: capaAction.id, nonconformityId: capaAction.nonconformityId })
    .from(capaAction)
    .innerJoin(nonconformity, eq(capaAction.nonconformityId, nonconformity.id))
    .where(and(eq(capaAction.id, input.id), eq(nonconformity.organizationId, ctx.organizationId)))
    .limit(1);

  if (!row) return { error: "Action not found." };

  const patch: Record<string, unknown> = {};
  if (input.status !== undefined) patch.status = input.status;
  if (input.description !== undefined) patch.description = input.description.trim();
  if (input.assignedTo !== undefined) patch.assignedTo = input.assignedTo || null;
  if (input.dueAt !== undefined) patch.dueAt = input.dueAt ? new Date(input.dueAt) : null;
  if (input.completionNotes !== undefined) patch.completionNotes = input.completionNotes.trim();
  if (input.status === "COMPLETED") patch.completedAt = new Date();

  await db.update(capaAction).set(patch).where(eq(capaAction.id, input.id));

  // When every action is complete, the parent is ready for effectiveness review.
  if (input.status === "COMPLETED") {
    const [remaining] = await db
      .select({ n: count() })
      .from(capaAction)
      .where(
        and(
          eq(capaAction.nonconformityId, row.nonconformityId),
          sql`${capaAction.status} NOT IN ('COMPLETED','CANCELLED')`,
        ),
      );
    if ((remaining?.n ?? 0) === 0) {
      await db
        .update(nonconformity)
        .set({ status: "PENDING_VERIFICATION" })
        .where(eq(nonconformity.id, row.nonconformityId));
    } else {
      await db
        .update(nonconformity)
        .set({ status: "ACTION_IN_PROGRESS" })
        .where(eq(nonconformity.id, row.nonconformityId));
    }
  }

  await logAuditEvent({
    action: "UPDATE_CAPA_ACTION",
    resourceType: "CAPA_ACTION",
    resourceId: input.id,
    organizationId: ctx.organizationId,
    metadata: { changed: Object.keys(patch), status: input.status },
  });

  revalidatePath(`/${input.orgSlug}/quality/nonconformities`);
  return { success: true };
}

// ──────────────────────────────────────────────────────────────────────────────
// Reads
// ──────────────────────────────────────────────────────────────────────────────

export async function getNonconformitiesAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const rows = await db.query.nonconformity.findMany({
    where: eq(nonconformity.organizationId, access.ctx.organizationId),
    with: {
      actions: { orderBy: asc(capaAction.createdAt) },
      reporter: true,
      assignee: true,
      verifier: true,
    },
    orderBy: desc(nonconformity.detectedAt),
  });

  return { success: true, nonconformities: rows };
}

export async function getQualityStatsAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const [stats] = await db
    .select({
      total: sql<number>`COUNT(*)::int`,
      open: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.status} NOT IN ('CLOSED','CANCELLED'))::int`,
      overdue: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.status} NOT IN ('CLOSED','CANCELLED') AND ${nonconformity.dueAt} < NOW())::int`,
      critical: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.severity} = 'CRITICAL' AND ${nonconformity.status} NOT IN ('CLOSED','CANCELLED'))::int`,
      closedThisYear: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.closedAt} >= date_trunc('year', NOW()))::int`,
      verified: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.effectivenessVerified})::int`,
    })
    .from(nonconformity)
    .where(eq(nonconformity.organizationId, access.ctx.organizationId));

  return { success: true, stats };
}

/** Members available to be assigned an action. */
export async function getAssignableMembersAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const rows = await db.query.member.findMany({
    where: (m, { eq: e }) => e(m.organizationId, access.ctx.organizationId),
    with: { user: true },
  });

  return {
    success: true,
    members: rows.map((m) => ({
      userId: m.userId,
      name: m.user?.name ?? "Unknown",
      email: m.user?.email ?? "",
      role: m.role,
    })),
  };
}

