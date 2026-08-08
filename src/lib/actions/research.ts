"use server";

/**
 * Running a research: who is on it, and when it closes.
 *
 * The two things this file governs are the two an assessor asks about a study:
 * who had access to it, and what happened when it finished. Both are recorded
 * in the audit chain rather than merely reflected in the current state, so the
 * answer to "who could see this in March" is retrievable in November.
 */

import { revalidatePath } from "next/cache";
import { and, count, eq, isNull } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { member, project, researchMember, user } from "@/src/lib/db/schema";
import {
  tryOrgAccess,
  tryResearchAccess,
  requireRole,
  isAdmin,
  type OrgContext,
} from "@/src/lib/auth/access";
import { getResearchCapacity } from "@/src/lib/licence/entitlements";
import { TIER_LABELS } from "@/src/lib/licence/types";
import { logAuditEvent } from "./audit";

type ResearchRole = "lead" | "contributor" | "viewer";

async function requireLabAdmin(
  orgSlug: string,
): Promise<{ ok: true; ctx: OrgContext } | { ok: false; error: string }> {
  const auth = await tryOrgAccess(orgSlug);
  if (!auth.ok) return auth;
  try {
    requireRole(auth.ctx, "owner", "admin");
  } catch {
    return { ok: false, error: "This requires the laboratory's owner or admin role." };
  }
  return auth;
}

// ──────────────────────────────────────────────────────────────────────────────
// Capacity
// ──────────────────────────────────────────────────────────────────────────────

/** What this laboratory's plan allows, and how much of it is in use. */
export async function getResearchCapacityAction(orgSlug: string) {
  const auth = await tryOrgAccess(orgSlug);
  if (!auth.ok) return null;
  return getResearchCapacity(auth.ctx.organizationId);
}

// ──────────────────────────────────────────────────────────────────────────────
// Creating
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Open a new research.
 *
 * Refuses past the plan's concurrent limit. The refusal deliberately offers two
 * ways out and names both: archive something finished, or move up a plan. A
 * limit that can only be resolved by paying reads as a hostage situation; this
 * one is resolvable by doing the housekeeping the laboratory should be doing
 * anyway.
 */
export async function createResearchAction(
  orgSlug: string,
  input: { name: string; description?: string; leadUserId?: string; color?: string },
) {
  const auth = await requireLabAdmin(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  const name = input.name.trim();
  if (!name) return { success: false as const, error: "A research needs a name." };

  const capacity = await getResearchCapacity(ctx.organizationId);
  if (capacity.atLimit) {
    return {
      success: false as const,
      error:
        `The ${TIER_LABELS[capacity.tier]} plan runs ${capacity.limit} research` +
        `${capacity.limit === 1 ? "" : "es"} at a time, and ${capacity.active} ` +
        `${capacity.active === 1 ? "is" : "are"} open. Archive one that has finished — ` +
        `its records stay readable and archiving is unlimited — or move to a larger plan.`,
      atLimit: true as const,
    };
  }

  const researchId = crypto.randomUUID();

  await db.insert(project).values({
    id: researchId,
    name,
    description: input.description?.trim() || null,
    color: input.color ?? "#3b82f6",
    status: "Active",
    organizationId: ctx.organizationId,
    createdBy: ctx.userId,
    createdAt: new Date(),
    updatedAt: new Date(),
  });

  // Whoever is accountable for it. Defaults to the person opening it, because
  // a research with no named lead is one nobody is answerable for.
  const leadId = input.leadUserId ?? ctx.userId;

  await db.insert(researchMember).values({
    id: crypto.randomUUID(),
    projectId: researchId,
    userId: leadId,
    role: "lead",
    addedBy: ctx.userId,
    addedAt: new Date(),
  });

  await logAuditEvent({
    action: "CREATE",
    resourceType: "PROJECT",
    resourceId: researchId,
    organizationId: ctx.organizationId,
    metadata: { name, leadUserId: leadId, tier: capacity.tier },
  });

  revalidatePath(`/${orgSlug}/projects`);
  return { success: true as const, researchId };
}

// ──────────────────────────────────────────────────────────────────────────────
// Membership
// ──────────────────────────────────────────────────────────────────────────────

/** Everyone on this research, plus the lab members who could be added. */
export async function getResearchMembersAction(orgSlug: string, researchId: string) {
  const auth = await tryResearchAccess(orgSlug, researchId);
  if (!auth.ok) return null;
  const { ctx } = auth;

  const [members, labMembers] = await Promise.all([
    db.query.researchMember.findMany({
      where: eq(researchMember.projectId, researchId),
      with: { user: { columns: { id: true, name: true, email: true, image: true } } },
    }),
    db.query.member.findMany({
      where: eq(member.organizationId, ctx.organizationId),
      with: { user: { columns: { id: true, name: true, email: true, image: true } } },
    }),
  ]);

  const onResearch = new Set(members.map((m) => m.userId));

  return {
    researchName: ctx.researchName,
    canManage: ctx.canManageResearch,
    isArchived: ctx.isArchived,
    members: members.map((m) => ({
      id: m.id,
      userId: m.userId,
      role: m.role as ResearchRole,
      addedAt: m.addedAt,
      name: m.user?.name ?? "Unknown",
      email: m.user?.email ?? "",
      image: m.user?.image ?? null,
    })),
    // Lab members not yet on this research — the candidates for adding.
    available: labMembers
      .filter((m) => !onResearch.has(m.userId))
      .map((m) => ({
        userId: m.userId,
        name: m.user?.name ?? "Unknown",
        email: m.user?.email ?? "",
        image: m.user?.image ?? null,
      })),
  };
}

/**
 * Put somebody on a research.
 *
 * They must already be a member of the laboratory. Adding a stranger to a study
 * would be a way to grant laboratory access through a side door, bypassing the
 * invitation flow and the audit entry that goes with it.
 */
export async function addResearchMemberAction(
  orgSlug: string,
  researchId: string,
  userId: string,
  role: ResearchRole,
) {
  const auth = await tryResearchAccess(orgSlug, researchId);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  if (!ctx.canManageResearch) {
    return { success: false as const, error: "Only this research's lead can change who is on it." };
  }

  const labMembership = await db.query.member.findFirst({
    where: and(eq(member.organizationId, ctx.organizationId), eq(member.userId, userId)),
  });

  if (!labMembership) {
    return {
      success: false as const,
      error: "That person is not a member of this laboratory. Invite them to the lab first.",
    };
  }

  const [added] = await db
    .insert(researchMember)
    .values({
      id: crypto.randomUUID(),
      projectId: researchId,
      userId,
      role,
      addedBy: ctx.userId,
      addedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [researchMember.projectId, researchMember.userId],
      set: { role },
    })
    .returning();

  const target = await db.query.user.findFirst({
    where: eq(user.id, userId),
    columns: { name: true, email: true },
  });

  await logAuditEvent({
    action: "UPDATE",
    resourceType: "PROJECT",
    resourceId: researchId,
    organizationId: ctx.organizationId,
    metadata: {
      change: "research member added",
      research: ctx.researchName,
      member: target?.email ?? userId,
      role,
    },
  });

  revalidatePath(`/${orgSlug}/projects/${researchId}`);
  return { success: true as const, member: added };
}

export async function updateResearchMemberRoleAction(
  orgSlug: string,
  researchId: string,
  userId: string,
  role: ResearchRole,
) {
  const auth = await tryResearchAccess(orgSlug, researchId);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  if (!ctx.canManageResearch) {
    return { success: false as const, error: "Only this research's lead can change roles." };
  }

  // A research without a lead has nobody accountable for it, so the last one
  // cannot step down — they must hand over first.
  if (role !== "lead") {
    const [leads] = await db
      .select({ total: count() })
      .from(researchMember)
      .where(and(eq(researchMember.projectId, researchId), eq(researchMember.role, "lead")));

    const current = await db.query.researchMember.findFirst({
      where: and(
        eq(researchMember.projectId, researchId),
        eq(researchMember.userId, userId),
      ),
      columns: { role: true },
    });

    if (current?.role === "lead" && (leads?.total ?? 0) <= 1) {
      return {
        success: false as const,
        error: "This is the only lead. Make somebody else lead first, so the research keeps an owner.",
      };
    }
  }

  await db
    .update(researchMember)
    .set({ role })
    .where(
      and(eq(researchMember.projectId, researchId), eq(researchMember.userId, userId)),
    );

  await logAuditEvent({
    action: "UPDATE",
    resourceType: "PROJECT",
    resourceId: researchId,
    organizationId: ctx.organizationId,
    metadata: { change: "research role changed", research: ctx.researchName, userId, role },
  });

  revalidatePath(`/${orgSlug}/projects/${researchId}`);
  return { success: true as const };
}

export async function removeResearchMemberAction(
  orgSlug: string,
  researchId: string,
  userId: string,
) {
  const auth = await tryResearchAccess(orgSlug, researchId);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  if (!ctx.canManageResearch) {
    return { success: false as const, error: "Only this research's lead can remove people." };
  }

  const target = await db.query.researchMember.findFirst({
    where: and(
      eq(researchMember.projectId, researchId),
      eq(researchMember.userId, userId),
    ),
    columns: { role: true },
  });

  if (target?.role === "lead") {
    const [leads] = await db
      .select({ total: count() })
      .from(researchMember)
      .where(and(eq(researchMember.projectId, researchId), eq(researchMember.role, "lead")));

    if ((leads?.total ?? 0) <= 1) {
      return {
        success: false as const,
        error: "This is the only lead. Appoint another before removing them.",
      };
    }
  }

  await db
    .delete(researchMember)
    .where(
      and(eq(researchMember.projectId, researchId), eq(researchMember.userId, userId)),
    );

  await logAuditEvent({
    action: "UPDATE",
    resourceType: "PROJECT",
    resourceId: researchId,
    organizationId: ctx.organizationId,
    metadata: { change: "research member removed", research: ctx.researchName, userId },
  });

  revalidatePath(`/${orgSlug}/projects/${researchId}`);
  return { success: true as const };
}

// ──────────────────────────────────────────────────────────────────────────────
// Archiving
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Close a research.
 *
 * Nothing is deleted and nothing becomes harder to read. What changes is that
 * the record stops moving — no new work is recorded against it — and the slot
 * it occupied is released. A study that concluded in 2024 should still open
 * instantly for the assessor who asks about it in 2027.
 */
export async function archiveResearchAction(
  orgSlug: string,
  researchId: string,
  note?: string,
) {
  const auth = await tryResearchAccess(orgSlug, researchId);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  if (!ctx.canManageResearch) {
    return { success: false as const, error: "Only this research's lead can archive it." };
  }
  if (ctx.isArchived) {
    return { success: false as const, error: "This research is already archived." };
  }

  await db
    .update(project)
    .set({
      status: "Archived",
      archivedAt: new Date(),
      archivedBy: ctx.userId,
      archiveNote: note?.trim() || null,
      updatedAt: new Date(),
    })
    .where(eq(project.id, researchId));

  await logAuditEvent({
    action: "ARCHIVE_NOTEBOOK", // closest existing verb for "closed a body of work"
    resourceType: "PROJECT",
    resourceId: researchId,
    organizationId: ctx.organizationId,
    metadata: { change: "research archived", research: ctx.researchName, note: note ?? null },
  });

  revalidatePath(`/${orgSlug}/projects`);
  return { success: true as const };
}

/** Reopen an archived research, if the plan has room for it. */
export async function reopenResearchAction(orgSlug: string, researchId: string) {
  const auth = await tryResearchAccess(orgSlug, researchId);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  if (!ctx.canManageResearch) {
    return { success: false as const, error: "Only this research's lead can reopen it." };
  }
  if (!ctx.isArchived) {
    return { success: false as const, error: "This research is already open." };
  }

  // Reopening consumes a slot, so it faces the same limit as creating.
  const capacity = await getResearchCapacity(ctx.organizationId);
  if (capacity.atLimit) {
    return {
      success: false as const,
      error:
        `Reopening this would exceed the ${TIER_LABELS[capacity.tier]} plan's limit of ` +
        `${capacity.limit} concurrent research${capacity.limit === 1 ? "" : "es"}. ` +
        `Archive another first, or move to a larger plan.`,
      atLimit: true as const,
    };
  }

  await db
    .update(project)
    .set({
      status: "Active",
      archivedAt: null,
      archivedBy: null,
      archiveNote: null,
      updatedAt: new Date(),
    })
    .where(eq(project.id, researchId));

  await logAuditEvent({
    action: "RESTORE_NOTEBOOK",
    resourceType: "PROJECT",
    resourceId: researchId,
    organizationId: ctx.organizationId,
    metadata: { change: "research reopened", research: ctx.researchName },
  });

  revalidatePath(`/${orgSlug}/projects`);
  return { success: true as const };
}

/** Researches in this laboratory, split by whether they are still running. */
export async function listResearchesAction(orgSlug: string) {
  const auth = await tryOrgAccess(orgSlug);
  if (!auth.ok) return null;
  const { ctx } = auth;

  const all = await db.query.project.findMany({
    where: eq(project.organizationId, ctx.organizationId),
    with: {
      members: { with: { user: { columns: { id: true, name: true, image: true } } } },
    },
    orderBy: (t, { desc }) => [desc(t.updatedAt)],
  });

  // A lab admin sees everything; anyone else sees what they are on.
  const visible = isAdmin(ctx)
    ? all
    : all.filter((r) => r.members.some((m) => m.userId === ctx.userId));

  const shape = (r: (typeof all)[number]) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    color: r.color,
    archivedAt: r.archivedAt,
    archiveNote: r.archiveNote,
    updatedAt: r.updatedAt,
    lead: r.members.find((m) => m.role === "lead")?.user ?? null,
    memberCount: r.members.length,
    myRole: (r.members.find((m) => m.userId === ctx.userId)?.role ?? null) as ResearchRole | null,
  });

  return {
    active: visible.filter((r) => !r.archivedAt).map(shape),
    archived: visible.filter((r) => r.archivedAt).map(shape),
    capacity: await getResearchCapacity(ctx.organizationId),
    isLabAdmin: isAdmin(ctx),
  };
}
