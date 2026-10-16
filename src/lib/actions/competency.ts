"use server";

import { revalidatePath } from "next/cache";
import { and, asc, count, desc, eq, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { competency, competencyRecord, member, user as userTable } from "@/src/lib/db/schema";
import { checkEntitlement, tryOrgAccess, tryWriteAccess } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";
import { logAuditEvent } from "./audit";

/**
 * Personnel competency — ISO/IEC 17025 §6.2, GLP personnel requirements,
 * 21 CFR Part 11 §11.10(i) (training documentation).
 *
 * The standard's demand is narrow and specific: for every activity the
 * laboratory performs, it must be able to show that the person who performed it
 * was authorised and competent at the time. Two rules follow, and both are
 * enforced here rather than left to policy:
 *
 *   - Competency is granted by someone other than the holder. Self-certification
 *     is not evidence.
 *   - Authorisations expire. A competency with a revalidation interval lapses
 *     automatically and reads as expired without anyone having to notice.
 */

export interface CreateCompetencyInput {
  orgSlug: string;
  name: string;
  description?: string;
  category?: string;
  requiredSopIds?: string[];
  revalidationMonths?: number | null;
}

export async function createCompetencyAction(input: CreateCompetencyInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may define competencies." };
  }
  if (!input.name?.trim()) return { error: "A name is required." };

  const [created] = await db
    .insert(competency)
    .values({
      id: crypto.randomUUID(),
      organizationId: ctx.organizationId,
      name: input.name.trim(),
      description: input.description?.trim() || null,
      category: input.category?.trim() || null,
      requiredSopIds: input.requiredSopIds ?? [],
      revalidationMonths: input.revalidationMonths ?? null,
      createdBy: ctx.userId,
    })
    .returning();

  await logAuditEvent({
    action: "CREATE_COMPETENCY",
    resourceType: "COMPETENCY",
    resourceId: created.id,
    organizationId: ctx.organizationId,
    metadata: {
      name: created.name,
      revalidationMonths: created.revalidationMonths,
      linkedSops: (created.requiredSopIds as string[]).length,
    },
  });

  revalidatePath(`/${input.orgSlug}/quality/competency`);
  return { success: true, competency: created };
}

export async function updateCompetencyAction(input: {
  orgSlug: string;
  id: string;
  name?: string;
  description?: string;
  category?: string;
  requiredSopIds?: string[];
  revalidationMonths?: number | null;
}) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may edit competencies." };
  }

  const [existing] = await db
    .select()
    .from(competency)
    .where(and(eq(competency.id, input.id), eq(competency.organizationId, ctx.organizationId)))
    .limit(1);

  if (!existing) return { error: "Competency not found." };

  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) patch.name = input.name.trim();
  if (input.description !== undefined) patch.description = input.description.trim() || null;
  if (input.category !== undefined) patch.category = input.category.trim() || null;
  if (input.requiredSopIds !== undefined) patch.requiredSopIds = input.requiredSopIds;
  if (input.revalidationMonths !== undefined) patch.revalidationMonths = input.revalidationMonths;

  await db.update(competency).set(patch).where(eq(competency.id, input.id));

  await logAuditEvent({
    action: "CREATE_COMPETENCY",
    resourceType: "COMPETENCY",
    resourceId: input.id,
    organizationId: ctx.organizationId,
    metadata: { name: existing.name, changed: Object.keys(patch) },
  });

  revalidatePath(`/${input.orgSlug}/quality/competency`);
  return { success: true };
}

export async function deleteCompetencyAction(orgSlug: string, id: string) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may remove competencies." };
  }

  const [existing] = await db
    .select()
    .from(competency)
    .where(and(eq(competency.id, id), eq(competency.organizationId, ctx.organizationId)))
    .limit(1);

  if (!existing) return { error: "Competency not found." };

  await db.delete(competency).where(eq(competency.id, id));

  await logAuditEvent({
    action: "REVOKE_COMPETENCY",
    resourceType: "COMPETENCY",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { name: existing.name, deleted: true },
  });

  revalidatePath(`/${orgSlug}/quality/competency`);
  return { success: true };
}

/**
 * Grant, update or revoke one person's authorisation against one competency.
 *
 * The assessor is always the acting user, never the holder — an analyst cannot
 * certify their own competence.
 */
export async function setCompetencyRecordAction(input: {
  orgSlug: string;
  competencyId: string;
  userId: string;
  status: "NOT_STARTED" | "IN_TRAINING" | "COMPETENT" | "EXPIRED" | "SUSPENDED";
  trainingCompletedAt?: string | null;
  assessmentNotes?: string;
  evidenceUrl?: string;
}) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may record competency assessments." };
  }

  if (input.status === "COMPETENT" && input.userId === ctx.userId) {
    return {
      error:
        "You cannot certify your own competence. Another owner or administrator must record this assessment.",
    };
  }

  const [comp] = await db
    .select()
    .from(competency)
    .where(
      and(eq(competency.id, input.competencyId), eq(competency.organizationId, ctx.organizationId)),
    )
    .limit(1);

  if (!comp) return { error: "Competency not found." };

  // The holder must belong to this organization.
  const [holder] = await db
    .select({ userId: member.userId })
    .from(member)
    .where(and(eq(member.organizationId, ctx.organizationId), eq(member.userId, input.userId)))
    .limit(1);

  if (!holder) return { error: "That person is not a member of this laboratory." };

  const now = new Date();
  const isGrant = input.status === "COMPETENT";

  const validUntil =
    isGrant && comp.revalidationMonths
      ? new Date(new Date(now).setMonth(now.getMonth() + comp.revalidationMonths))
      : null;

  const values = {
    id: crypto.randomUUID(),
    competencyId: input.competencyId,
    organizationId: ctx.organizationId,
    userId: input.userId,
    status: input.status,
    trainingCompletedAt: input.trainingCompletedAt ? new Date(input.trainingCompletedAt) : null,
    assessedAt: isGrant ? now : null,
    assessedBy: isGrant ? ctx.userId : null,
    assessmentNotes: input.assessmentNotes?.trim() || null,
    evidenceUrl: input.evidenceUrl?.trim() || null,
    validUntil,
  };

  await db
    .insert(competencyRecord)
    .values(values)
    .onConflictDoUpdate({
      target: [competencyRecord.competencyId, competencyRecord.userId],
      set: {
        status: values.status,
        trainingCompletedAt: values.trainingCompletedAt,
        assessedAt: values.assessedAt,
        assessedBy: values.assessedBy,
        assessmentNotes: values.assessmentNotes,
        evidenceUrl: values.evidenceUrl,
        validUntil: values.validUntil,
        updatedAt: now,
      },
    });

  await logAuditEvent({
    action: isGrant ? "GRANT_COMPETENCY" : "REVOKE_COMPETENCY",
    resourceType: "COMPETENCY",
    resourceId: input.competencyId,
    organizationId: ctx.organizationId,
    metadata: {
      competency: comp.name,
      holderUserId: input.userId,
      status: input.status,
      validUntil: validUntil?.toISOString() ?? null,
      assessedBy: ctx.userName,
    },
  });

  revalidatePath(`/${input.orgSlug}/quality/competency`);
  return { success: true };
}

/**
 * The competency matrix: every defined competency against every member, with
 * lapsed authorisations resolved at read time so the view is never stale.
 */
export async function getCompetencyMatrixAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  const [competencies, members, records] = await Promise.all([
    db
      .select()
      .from(competency)
      .where(eq(competency.organizationId, ctx.organizationId))
      .orderBy(asc(competency.name)),

    db
      .select({
        userId: member.userId,
        role: member.role,
        name: userTable.name,
        email: userTable.email,
      })
      .from(member)
      .innerJoin(userTable, eq(member.userId, userTable.id))
      .where(eq(member.organizationId, ctx.organizationId))
      .orderBy(asc(userTable.name)),

    db
      .select({
        competencyId: competencyRecord.competencyId,
        userId: competencyRecord.userId,
        status: competencyRecord.status,
        assessedAt: competencyRecord.assessedAt,
        assessedBy: competencyRecord.assessedBy,
        assessmentNotes: competencyRecord.assessmentNotes,
        validUntil: competencyRecord.validUntil,
        trainingCompletedAt: competencyRecord.trainingCompletedAt,
      })
      .from(competencyRecord)
      .where(eq(competencyRecord.organizationId, ctx.organizationId)),
  ]);

  const now = Date.now();

  // A stored status of COMPETENT with a past validUntil is, in fact, expired.
  // Resolving this at read time means an authorisation cannot silently persist
  // past its revalidation date.
  const resolved = records.map((r) => ({
    ...r,
    effectiveStatus:
      r.status === "COMPETENT" && r.validUntil && new Date(r.validUntil).getTime() < now
        ? ("EXPIRED" as const)
        : r.status,
    expiringSoon:
      r.status === "COMPETENT" &&
      !!r.validUntil &&
      new Date(r.validUntil).getTime() >= now &&
      new Date(r.validUntil).getTime() - now < 60 * 24 * 60 * 60 * 1000,
  }));

  return {
    success: true,
    competencies,
    members,
    records: resolved,
  };
}

/** Headline numbers for the accreditation dashboard. */
export async function getCompetencyStatsAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  // `defined` is counted separately rather than as an inline subquery: columns
  // interpolated into a raw `sql` subquery are emitted unqualified, and both
  // tables here have an `organization_id`, so which one it bound to depended on
  // scoping rules rather than on intent.
  const [[stats], [definedRow]] = await Promise.all([
    db
      .select({
        competent: sql<number>`COUNT(*) FILTER (WHERE ${competencyRecord.status} = 'COMPETENT' AND (${competencyRecord.validUntil} IS NULL OR ${competencyRecord.validUntil} >= NOW()))::int`,
        expired: sql<number>`COUNT(*) FILTER (WHERE ${competencyRecord.status} = 'EXPIRED' OR (${competencyRecord.status} = 'COMPETENT' AND ${competencyRecord.validUntil} < NOW()))::int`,
        expiringSoon: sql<number>`COUNT(*) FILTER (WHERE ${competencyRecord.status} = 'COMPETENT' AND ${competencyRecord.validUntil} BETWEEN NOW() AND NOW() + INTERVAL '60 days')::int`,
        inTraining: sql<number>`COUNT(*) FILTER (WHERE ${competencyRecord.status} = 'IN_TRAINING')::int`,
      })
      .from(competencyRecord)
      .where(eq(competencyRecord.organizationId, access.ctx.organizationId)),

    db
      .select({ n: count() })
      .from(competency)
      .where(eq(competency.organizationId, access.ctx.organizationId)),
  ]);

  return {
    success: true,
    stats: { ...stats, defined: definedRow?.n ?? 0 },
  };
}

/** Competencies whose authorisation lapses within the window — drives reminders. */
export async function getExpiringCompetenciesAction(orgSlug: string, withinDays = 60) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const rows = await db
    .select({
      competencyName: competency.name,
      holderName: userTable.name,
      holderEmail: userTable.email,
      validUntil: competencyRecord.validUntil,
      status: competencyRecord.status,
    })
    .from(competencyRecord)
    .innerJoin(competency, eq(competencyRecord.competencyId, competency.id))
    .innerJoin(userTable, eq(competencyRecord.userId, userTable.id))
    .where(
      and(
        eq(competencyRecord.organizationId, access.ctx.organizationId),
        sql`${competencyRecord.validUntil} IS NOT NULL`,
        sql`${competencyRecord.validUntil} <= NOW() + (${withinDays} || ' days')::interval`,
      ),
    )
    .orderBy(asc(competencyRecord.validUntil));

  return { success: true, expiring: rows };
}

