/**
 * Central authorization for Archon.
 *
 * Every read or write of a tenant-owned resource must pass through this module.
 * The rule is absolute: **possession of a resource ID is never authorization.**
 * A caller must be a member of the organization that owns the resource.
 *
 * Two layers:
 *   1. `requireOrgAccess(orgSlug)`   — is the caller a member of this org?
 *   2. `requireResourceAccess(...)`  — does this resource actually belong to it?
 *
 * Layer 2 is what closes the IDOR class of bug: without it, any member of any
 * organization can read any other tenant's records by guessing a UUID.
 */

import { cache } from "react";
import { eq, and } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { getSession } from "./get-session";
import {
  member,
  organization,
  project,
  notebook,
  sample,
  sampleStage,
  attachment,
  sampleAttachment,
  protocolTemplate,
  protocolExecution,
  sop,
  dataSet,
  equipment,
  stockItem,
  supplier,
  storageUnit,
  monitorEnvironment,
  workflow,
  sopCompletion,
  specimenLocation,
  memberPermissions,
  researchMember,
  labFieldDefinition,
  labIdTemplate,
  labSampleType,
  labTestGroup,
  labTest,
  patient,
  patientVisit,
  sampleResult,
  managementReview,
  type MemberPermissionSet,
} from "@/src/lib/db/schema";
import { hasPermission } from "@/src/lib/permissions/check";
import { getEntitlements, minimumTierFor } from "@/src/lib/licence/entitlements";
import {
  FEATURES,
  TIER_LABELS,
  canRecordWork,
  licenceRequiredMessage,
  type Entitlements,
  type Feature,
} from "@/src/lib/licence/types";

/**
 * Standing in the laboratory.
 *
 * `collaborator` is the odd one out: it is not a smaller `member`, it is a
 * different shape of access. The first three see the laboratory and are then
 * restricted within it; a collaborator sees no laboratory at all, only the
 * researches they have been named on. See `isResearchScoped`.
 */
export type OrgRole = "owner" | "admin" | "member" | "collaborator";

/** The three that carry standing in the laboratory itself. */
export const LAB_WIDE_ROLES: readonly OrgRole[] = ["owner", "admin", "member"];

export class AccessError extends Error {
  constructor(
    message: string,
    public readonly code:
      | "UNAUTHENTICATED"
      | "NOT_A_MEMBER"
      | "FORBIDDEN"
      | "NOT_FOUND"
      | "PAYMENT_REQUIRED",
  ) {
    super(message);
    this.name = "AccessError";
  }
}

export interface OrgContext {
  userId: string;
  userName: string;
  userEmail: string;
  organizationId: string;
  organizationSlug: string;
  organizationName: string;
  role: OrgRole;
  memberId: string;
  permissions: MemberPermissionSet | null;
  /** What this organization's licence unlocks. Read-only when unlicensed. */
  entitlements: Entitlements;
}

// ──────────────────────────────────────────────────────────────────────────────
// Layer 1 — organization membership
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Resolve the caller's context within an organization, verifying membership.
 *
 * Wrapped in React `cache` so that a page which calls it in the layout and
 * again in the page body issues a single set of queries per request.
 */
export const getOrgContext = cache(async function getOrgContext(
  orgSlug: string,
): Promise<OrgContext | null> {
  const session = await getSession();
  if (!session) return null;

  const row = await db
    .select({
      orgId: organization.id,
      orgSlug: organization.slug,
      orgName: organization.name,
      memberId: member.id,
      role: member.role,
    })
    .from(organization)
    .innerJoin(
      member,
      and(eq(member.organizationId, organization.id), eq(member.userId, session.user.id)),
    )
    .where(eq(organization.slug, orgSlug))
    .limit(1);

  if (!row.length) return null;

  const [found] = row;

  const [perms, entitlements] = await Promise.all([
    db.query.memberPermissions.findFirst({
      where: eq(memberPermissions.memberId, found.memberId),
    }),
    getEntitlements(found.orgId),
  ]);

  return {
    userId: session.user.id,
    userName: session.user.name,
    userEmail: session.user.email,
    organizationId: found.orgId,
    organizationSlug: found.orgSlug,
    organizationName: found.orgName,
    role: (found.role ?? "member") as OrgRole,
    memberId: found.memberId,
    permissions: (perms?.permissions as MemberPermissionSet | undefined) ?? null,
    entitlements,
  };
});

/** Throwing variant — use in Server Components and route handlers. */
export async function requireOrgAccess(orgSlug: string): Promise<OrgContext> {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) {
    const session = await getSession();
    throw new AccessError(
      session ? "You are not a member of this organization" : "Not signed in",
      session ? "NOT_A_MEMBER" : "UNAUTHENTICATED",
    );
  }
  return ctx;
}

/** Non-throwing variant for Server Actions, which return `{ error }` objects. */
export async function tryOrgAccess(
  orgSlug: string,
): Promise<{ ok: true; ctx: OrgContext } | { ok: false; error: string }> {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return { ok: false, error: "Unauthorized" };
  return { ok: true, ctx };
}

export function requireRole(ctx: OrgContext, ...roles: OrgRole[]): void {
  if (!roles.includes(ctx.role)) {
    throw new AccessError(
      `This action requires the ${roles.join(" or ")} role`,
      "FORBIDDEN",
    );
  }
}

export function isAdmin(ctx: OrgContext): boolean {
  return ctx.role === "owner" || ctx.role === "admin";
}

/**
 * True when this person is in the laboratory only through named researches.
 *
 * Everything that is the laboratory's rather than a study's — the stock ledger,
 * the equipment register, the audit trail, the accreditation file, the member
 * list, the settings — is closed to them. Not hidden: closed. The navigation
 * omits it *and* the guards refuse it, because a link that is merely absent is
 * still a link somebody can type.
 */
export function isResearchScoped(ctx: OrgContext): boolean {
  return ctx.role === "collaborator";
}

/** True when this person has standing in the laboratory itself. */
export function isLabWide(ctx: OrgContext): boolean {
  return !isResearchScoped(ctx);
}

/** Refuse a caller who is only here for their own studies. */
export function requireLabWide(ctx: OrgContext): void {
  if (isResearchScoped(ctx)) {
    throw new AccessError(
      "This is part of the laboratory's own record. Your access is to the research you were invited to.",
      "FORBIDDEN",
    );
  }
}

/**
 * Which researches this person may see, or `null` for "all of them".
 *
 * `null` rather than the full list of ids on purpose: a lab-wide caller's
 * queries should not carry a WHERE clause enumerating every research in the
 * building, and the null forces callers to handle the unrestricted case
 * explicitly instead of silently truncating at whatever the list happened to
 * contain when it was fetched.
 */
export const getVisibleResearchIds = cache(async function getVisibleResearchIds(
  ctx: OrgContext,
): Promise<string[] | null> {
  if (isLabWide(ctx)) return null;

  const rows = await db
    .select({ projectId: researchMember.projectId })
    .from(researchMember)
    .innerJoin(project, eq(researchMember.projectId, project.id))
    .where(
      and(
        eq(researchMember.userId, ctx.userId),
        // A research id from a laboratory this person also collaborates with
        // must not widen what they can see in *this* one.
        eq(project.organizationId, ctx.organizationId),
      ),
    );

  return rows.map((r) => r.projectId);
});

/** Whether this person may open one particular research. */
export async function canSeeResearch(ctx: OrgContext, researchId: string): Promise<boolean> {
  const visible = await getVisibleResearchIds(ctx);
  return visible === null || visible.includes(researchId);
}

export function can(ctx: OrgContext, key: keyof MemberPermissionSet): boolean {
  return hasPermission(ctx.permissions, ctx.role, key);
}

export function requirePermission(ctx: OrgContext, key: keyof MemberPermissionSet): void {
  if (!can(ctx, key)) {
    throw new AccessError(`Missing permission: ${String(key)}`, "FORBIDDEN");
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Layer 1.5 — research membership
//
// Belonging to a laboratory does not mean belonging to every study inside it.
// A laboratory running a TB surveillance programme and a malaria vector study
// at the same time has people on one and not the other, and an assessor
// examining either expects the access list to say so.
//
// The lab's owners and admins retain sight of every research in their lab —
// they are accountable for all of it, and a lead who locks the owner out of
// their own laboratory's work would be a governance failure, not a feature.
// ──────────────────────────────────────────────────────────────────────────────

export type ResearchRole = "lead" | "contributor" | "viewer";

export interface ResearchContext extends OrgContext {
  researchId: string;
  researchName: string;
  /** The caller's role on this research. Null when they reach it as lab admin. */
  researchRole: ResearchRole | null;
  /** True when they may change this research's membership or archive it. */
  canManageResearch: boolean;
  /** True when they may record work here. */
  canContribute: boolean;
  isArchived: boolean;
}

/**
 * Resolve the caller's standing on one research.
 *
 * Verifies, in order: that the research exists, that it belongs to the
 * organization in the URL, and that the caller is either a member of the
 * research or an administrator of the laboratory that owns it. The middle step
 * is what stops a research id from another laboratory being read by pasting it
 * into this lab's URL.
 */
export async function requireResearchAccess(
  orgSlug: string,
  researchId: string,
): Promise<ResearchContext> {
  const ctx = await requireOrgAccess(orgSlug);

  const research = await db.query.project.findFirst({
    where: eq(project.id, researchId),
    columns: {
      id: true,
      name: true,
      organizationId: true,
      archivedAt: true,
    },
  });

  // Deliberately the same error for "does not exist" and "belongs to another
  // laboratory". Distinguishing them would confirm the existence of a record
  // in a tenant the caller cannot see.
  if (!research || research.organizationId !== ctx.organizationId) {
    throw new AccessError("Research not found", "NOT_FOUND");
  }

  const membership = await db.query.researchMember.findFirst({
    where: and(
      eq(researchMember.projectId, researchId),
      eq(researchMember.userId, ctx.userId),
    ),
    columns: { role: true },
  });

  const labAdmin = isAdmin(ctx);

  if (!membership && !labAdmin) {
    throw new AccessError(
      "You are not a member of this research. Its lead can add you.",
      "FORBIDDEN",
    );
  }

  const researchRole = (membership?.role as ResearchRole | undefined) ?? null;
  const isArchived = research.archivedAt !== null;

  return {
    ...ctx,
    researchId: research.id,
    researchName: research.name,
    researchRole,
    canManageResearch: labAdmin || researchRole === "lead",
    // An archived research is readable by design and writable by nobody. That
    // is the whole point of closing one: the record stops moving.
    canContribute:
      !isArchived && (labAdmin || researchRole === "lead" || researchRole === "contributor"),
    isArchived,
  };
}

/** Non-throwing variant for server actions. */
export async function tryResearchAccess(
  orgSlug: string,
  researchId: string,
): Promise<{ ok: true; ctx: ResearchContext } | { ok: false; error: string }> {
  try {
    return { ok: true, ctx: await requireResearchAccess(orgSlug, researchId) };
  } catch (error) {
    return {
      ok: false,
      error: error instanceof AccessError ? error.message : "Research not found",
    };
  }
}

/**
 * Refuse a write to a research the caller may not contribute to.
 *
 * Licensing is checked here too, and deliberately *last*: a laboratory whose
 * licence has lapsed should be told that, not told it lacks permission, and a
 * person who genuinely lacks permission should not be sent to the billing page.
 */
export function requireContribution(ctx: ResearchContext): void {
  if (ctx.isArchived) {
    throw new AccessError(
      `"${ctx.researchName}" is archived. Reopen it to record new work.`,
      "FORBIDDEN",
    );
  }
  if (!ctx.canContribute) {
    throw new AccessError("You have read-only access to this research.", "FORBIDDEN");
  }
  requireRecording(ctx);
}

// ──────────────────────────────────────────────────────────────────────────────
// Licensing
//
// Capability gating is enforced here, server-side, alongside authorization.
// Hiding a button in the UI is presentation, not enforcement — every paid
// capability must also refuse to execute for an unlicensed caller.
// ──────────────────────────────────────────────────────────────────────────────

export function hasEntitlement(ctx: OrgContext, feature: Feature): boolean {
  return ctx.entitlements.features.includes(feature);
}

export function requireEntitlement(ctx: OrgContext, feature: Feature): void {
  if (!hasEntitlement(ctx, feature)) {
    throw new AccessError(
      `This feature requires a ${minimumTierFor(feature)} licence.`,
      "PAYMENT_REQUIRED",
    );
  }
}

/** Non-throwing variant for Server Actions, which return `{ error }` objects. */
export function checkEntitlement(
  ctx: OrgContext,
  feature: Feature,
): { ok: true } | { ok: false; error: string; upgradeTo: string } {
  if (hasEntitlement(ctx, feature)) return { ok: true };
  const tier = minimumTierFor(feature);
  return {
    ok: false,
    error: `This feature requires a ${TIER_LABELS[tier]} licence.`,
    upgradeTo: tier,
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Recording — the capability every write depends on
//
// Archon has no free tier of the software. Reading and exporting records a
// laboratory has already written are open forever and are never gated; writing
// a new one requires a current licence — a trial, a pilot grant, or a paid key.
//
// These three wrappers exist so that enforcement lands in the same call that
// already establishes tenancy, rather than as a second line somebody can
// forget. **A mutation guarded with `tryOrgAccess` instead of `tryWriteAccess`
// is an unlicensed write**, which is why the write variants are the default
// shape in `src/lib/actions/` and the read variants are the exception.
// ──────────────────────────────────────────────────────────────────────────────

/** Whether this laboratory may record new work at all. */
export function canRecord(ctx: OrgContext): boolean {
  return canRecordWork(ctx.entitlements);
}

/**
 * Refuse a write by a laboratory with no current licence.
 *
 * `PAYMENT_REQUIRED` rather than `FORBIDDEN`: nothing is wrong with the caller
 * or the record, and the distinction is what lets the UI offer the billing page
 * instead of a 404.
 */
export function requireRecording(ctx: OrgContext): void {
  if (!canRecord(ctx)) {
    throw new AccessError(licenceRequiredMessage(ctx.entitlements), "PAYMENT_REQUIRED");
  }
}

/** Non-throwing variant, for Server Actions that return `{ error }`. */
export function checkRecording(
  ctx: OrgContext,
): { ok: true } | { ok: false; error: string; upgradeTo: string } {
  if (canRecord(ctx)) return { ok: true };
  return {
    ok: false,
    error: licenceRequiredMessage(ctx.entitlements),
    upgradeTo: minimumTierFor(FEATURES.RECORDS),
  };
}

/**
 * `tryOrgAccess`, for a mutation: membership *and* a licence that permits
 * writing.
 */
export async function tryWriteAccess(
  orgSlug: string,
): Promise<{ ok: true; ctx: OrgContext } | { ok: false; error: string }> {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return access;
  const licensed = checkRecording(access.ctx);
  if (!licensed.ok) return { ok: false, error: licensed.error };
  return access;
}

/** `tryResourceAccess`, for a mutation. */
export async function tryResourceWrite(
  kind: ResourceKind,
  resourceId: string,
  orgSlug: string,
): Promise<{ ok: true; ctx: OrgContext } | { ok: false; error: string }> {
  const access = await tryResourceAccess(kind, resourceId, orgSlug);
  if (!access.ok) return access;
  const licensed = checkRecording(access.ctx);
  if (!licensed.ok) return { ok: false, error: licensed.error };
  return access;
}

/**
 * `tryResearchAccess`, for a mutation.
 *
 * Does not imply `requireContribution` — whether this person may contribute to
 * this study is a separate question from whether the laboratory is licensed,
 * and actions that need both still ask for both.
 */
export async function tryResearchWrite(
  orgSlug: string,
  researchId: string,
): Promise<{ ok: true; ctx: ResearchContext } | { ok: false; error: string }> {
  const access = await tryResearchAccess(orgSlug, researchId);
  if (!access.ok) return access;
  const licensed = checkRecording(access.ctx);
  if (!licensed.ok) return { ok: false, error: licensed.error };
  return access;
}

/** `requireOrgAccess`, for a mutation. Throws rather than returning. */
export async function requireWriteAccess(orgSlug: string): Promise<OrgContext> {
  const ctx = await requireOrgAccess(orgSlug);
  requireRecording(ctx);
  return ctx;
}

/**
 * The licence half of a write check, for a module that has already established
 * membership by organization *id* rather than by slug.
 *
 * Membership is still that module's job — this adds nothing to it. It exists so
 * an action that resolved its organization from a record it had just loaded
 * does not have to reverse-engineer a slug to ask one question.
 */
export async function checkRecordingForOrg(
  organizationId: string,
): Promise<{ ok: true } | { ok: false; error: string }> {
  const entitlements = await getEntitlements(organizationId);
  if (canRecordWork(entitlements)) return { ok: true };
  return { ok: false, error: licenceRequiredMessage(entitlements) };
}

// ──────────────────────────────────────────────────────────────────────────────
// Layer 2 — resource ownership
// ──────────────────────────────────────────────────────────────────────────────

export type ResourceKind =
  | "project"
  | "notebook"
  | "sample"
  | "sampleStage"
  | "attachment"
  | "sampleAttachment"
  | "protocolTemplate"
  | "protocolExecution"
  | "sop"
  | "sopCompletion"
  | "dataset"
  | "equipment"
  | "stockItem"
  | "supplier"
  | "storageUnit"
  | "monitorEnvironment"
  | "workflow"
  | "specimenLocation"
  // Dynamic LIMS configuration and the clinical records built on it.
  | "labFieldDefinition"
  | "labIdTemplate"
  | "labSampleType"
  | "labTestGroup"
  | "labTest"
  | "patient"
  | "patientVisit"
  | "sampleResult"
  | "managementReview";

/**
 * Where a resource sits: which laboratory owns it, and which research it is
 * filed under.
 *
 * The ownership chain is followed where the resource does not carry
 * `organizationId` directly:
 *
 *   notebook          → project → organization
 *   sample            → project → organization
 *   sampleStage       → sample  → project → organization
 *   attachment        → notebook → project → organization
 *   sampleAttachment  → sampleStage → sample → project → organization
 *   protocolExecution → project → organization
 *
 * A `researchId` of `null` means the resource belongs to the laboratory rather
 * than to any one study — the stock ledger, the equipment register, an SOP.
 * That distinction is what lets a collaborator be admitted to their study's
 * records and refused the institution's.
 *
 * Returns `null` when the resource does not exist.
 */
export async function resolveResourceScope(
  kind: ResourceKind,
  id: string,
): Promise<{ orgId: string; researchId: string | null } | null> {
  if (!id) return null;

  const filed = (row: { orgId: string; researchId: string } | undefined) =>
    row ? { orgId: row.orgId, researchId: row.researchId } : null;

  const labWide = (row: { orgId: string } | undefined) =>
    row ? { orgId: row.orgId, researchId: null } : null;

  switch (kind) {
    case "project": {
      const [r] = await db
        .select({ orgId: project.organizationId, researchId: project.id })
        .from(project)
        .where(eq(project.id, id))
        .limit(1);
      return filed(r);
    }

    case "notebook": {
      const [r] = await db
        .select({ orgId: project.organizationId, researchId: project.id })
        .from(notebook)
        .innerJoin(project, eq(notebook.projectId, project.id))
        .where(eq(notebook.id, id))
        .limit(1);
      return filed(r);
    }

    case "sample": {
      const [r] = await db
        .select({ orgId: project.organizationId, researchId: project.id })
        .from(sample)
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(eq(sample.id, id))
        .limit(1);
      return filed(r);
    }

    case "sampleStage": {
      const [r] = await db
        .select({ orgId: project.organizationId, researchId: project.id })
        .from(sampleStage)
        .innerJoin(sample, eq(sampleStage.sampleId, sample.id))
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(eq(sampleStage.id, id))
        .limit(1);
      return filed(r);
    }

    case "attachment": {
      const [r] = await db
        .select({ orgId: project.organizationId, researchId: project.id })
        .from(attachment)
        .innerJoin(notebook, eq(attachment.notebookId, notebook.id))
        .innerJoin(project, eq(notebook.projectId, project.id))
        .where(eq(attachment.id, id))
        .limit(1);
      return filed(r);
    }

    case "sampleAttachment": {
      const [r] = await db
        .select({ orgId: project.organizationId, researchId: project.id })
        .from(sampleAttachment)
        .innerJoin(sampleStage, eq(sampleAttachment.sampleStageId, sampleStage.id))
        .innerJoin(sample, eq(sampleStage.sampleId, sample.id))
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(eq(sampleAttachment.id, id))
        .limit(1);
      return filed(r);
    }

    case "protocolExecution": {
      const [r] = await db
        .select({ orgId: project.organizationId, researchId: project.id })
        .from(protocolExecution)
        .innerJoin(project, eq(protocolExecution.projectId, project.id))
        .where(eq(protocolExecution.id, id))
        .limit(1);
      return filed(r);
    }

    case "specimenLocation": {
      const [r] = await db
        .select({ orgId: project.organizationId, researchId: project.id })
        .from(specimenLocation)
        .innerJoin(sample, eq(specimenLocation.sampleId, sample.id))
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(eq(specimenLocation.id, id))
        .limit(1);
      return filed(r);
    }

    case "sopCompletion": {
      const [r] = await db
        .select({ orgId: sop.organizationId })
        .from(sopCompletion)
        .innerJoin(sop, eq(sopCompletion.sopId, sop.id))
        .where(eq(sopCompletion.id, id))
        .limit(1);
      return labWide(r);
    }

    // Resources that belong to the laboratory rather than to one research.
    case "protocolTemplate": {
      const [r] = await db
        .select({ orgId: protocolTemplate.organizationId })
        .from(protocolTemplate)
        .where(eq(protocolTemplate.id, id))
        .limit(1);
      return labWide(r);
    }
    case "sop": {
      const [r] = await db
        .select({ orgId: sop.organizationId })
        .from(sop)
        .where(eq(sop.id, id))
        .limit(1);
      return labWide(r);
    }
    case "dataset": {
      const [r] = await db
        .select({ orgId: dataSet.organizationId })
        .from(dataSet)
        .where(eq(dataSet.id, id))
        .limit(1);
      return labWide(r);
    }
    case "equipment": {
      const [r] = await db
        .select({ orgId: equipment.organizationId })
        .from(equipment)
        .where(eq(equipment.id, id))
        .limit(1);
      return labWide(r);
    }
    case "managementReview": {
      const [r] = await db
        .select({ orgId: managementReview.organizationId })
        .from(managementReview)
        .where(eq(managementReview.id, id))
        .limit(1);
      return labWide(r);
    }
    case "stockItem": {
      const [r] = await db
        .select({ orgId: stockItem.organizationId })
        .from(stockItem)
        .where(eq(stockItem.id, id))
        .limit(1);
      return labWide(r);
    }
    case "supplier": {
      const [r] = await db
        .select({ orgId: supplier.organizationId })
        .from(supplier)
        .where(eq(supplier.id, id))
        .limit(1);
      return labWide(r);
    }
    case "storageUnit": {
      const [r] = await db
        .select({ orgId: storageUnit.organizationId })
        .from(storageUnit)
        .where(eq(storageUnit.id, id))
        .limit(1);
      return labWide(r);
    }
    case "monitorEnvironment": {
      const [r] = await db
        .select({ orgId: monitorEnvironment.organizationId })
        .from(monitorEnvironment)
        .where(eq(monitorEnvironment.id, id))
        .limit(1);
      return labWide(r);
    }
    case "workflow": {
      const [r] = await db
        .select({ orgId: workflow.organizationId })
        .from(workflow)
        .where(eq(workflow.id, id))
        .limit(1);
      return labWide(r);
    }

    // The LIMS configuration is the laboratory's own description of how it
    // works — not any one study's — so it is lab-wide and closed to a
    // collaborator, who should not be able to read the test catalogue of a
    // laboratory they merely collaborate with on one study.
    case "labFieldDefinition": {
      const [r] = await db
        .select({ orgId: labFieldDefinition.organizationId })
        .from(labFieldDefinition)
        .where(eq(labFieldDefinition.id, id))
        .limit(1);
      return labWide(r);
    }
    case "labIdTemplate": {
      const [r] = await db
        .select({ orgId: labIdTemplate.organizationId })
        .from(labIdTemplate)
        .where(eq(labIdTemplate.id, id))
        .limit(1);
      return labWide(r);
    }
    case "labSampleType": {
      const [r] = await db
        .select({ orgId: labSampleType.organizationId })
        .from(labSampleType)
        .where(eq(labSampleType.id, id))
        .limit(1);
      return labWide(r);
    }
    case "labTestGroup": {
      const [r] = await db
        .select({ orgId: labTestGroup.organizationId })
        .from(labTestGroup)
        .where(eq(labTestGroup.id, id))
        .limit(1);
      return labWide(r);
    }
    case "labTest": {
      const [r] = await db
        .select({ orgId: labTest.organizationId })
        .from(labTest)
        .where(eq(labTest.id, id))
        .limit(1);
      return labWide(r);
    }

    // Patients are the laboratory's, not a study's. A clinical record is held
    // by the institution and its confidentiality does not vary by project.
    case "patient": {
      const [r] = await db
        .select({ orgId: patient.organizationId })
        .from(patient)
        .where(eq(patient.id, id))
        .limit(1);
      return labWide(r);
    }
    case "patientVisit": {
      const [r] = await db
        .select({ orgId: patientVisit.organizationId })
        .from(patientVisit)
        .where(eq(patientVisit.id, id))
        .limit(1);
      return labWide(r);
    }

    // A result, by contrast, is resolved through its sample so that it inherits
    // exactly the same research boundary the sample already has.
    case "sampleResult": {
      const [r] = await db
        .select({ orgId: project.organizationId, researchId: project.id })
        .from(sampleResult)
        .innerJoin(sample, eq(sampleResult.sampleId, sample.id))
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(eq(sampleResult.id, id))
        .limit(1);
      return filed(r);
    }

    default: {
      const exhaustive: never = kind;
      throw new Error(`Unhandled resource kind: ${String(exhaustive)}`);
    }
  }
}

/** Which organization owns a resource. `null` when it does not exist. */
export async function resolveResourceOrg(
  kind: ResourceKind,
  id: string,
): Promise<string | null> {
  const scope = await resolveResourceScope(kind, id);
  return scope?.orgId ?? null;
}

/**
 * The primary guard. Verifies in one call that:
 *   - the caller is signed in,
 *   - the caller is a member of `orgSlug`,
 *   - the resource exists,
 *   - the resource belongs to that same organization,
 *   - and, for a caller who is only here for named researches, that the
 *     resource is filed under one of them.
 *
 * That last step is what makes a collaborator's boundary real. Without it the
 * boundary would exist only in the navigation, and a study technician could
 * read a neighbouring study's notebooks by pasting an id — precisely the leak
 * the separate access list was introduced to prevent.
 *
 * A resource belonging to another tenant — or to a research the caller is not
 * on — is reported as NOT_FOUND rather than FORBIDDEN, so the API does not
 * confirm the existence of ids the caller has no business knowing about.
 */
export async function requireResourceAccess(
  kind: ResourceKind,
  resourceId: string,
  orgSlug: string,
): Promise<OrgContext> {
  const ctx = await requireOrgAccess(orgSlug);
  const scope = await resolveResourceScope(kind, resourceId);

  if (scope === null || scope.orgId !== ctx.organizationId) {
    throw new AccessError(`${kind} not found`, "NOT_FOUND");
  }

  if (isResearchScoped(ctx)) {
    // Laboratory-wide resources have no research to be a member of, so there is
    // no membership that could admit a collaborator to them.
    if (scope.researchId === null || !(await canSeeResearch(ctx, scope.researchId))) {
      throw new AccessError(`${kind} not found`, "NOT_FOUND");
    }
  }

  return ctx;
}

/** Non-throwing variant for Server Actions. */
export async function tryResourceAccess(
  kind: ResourceKind,
  resourceId: string,
  orgSlug: string,
): Promise<{ ok: true; ctx: OrgContext } | { ok: false; error: string }> {
  try {
    const ctx = await requireResourceAccess(kind, resourceId, orgSlug);
    return { ok: true, ctx };
  } catch (err) {
    if (err instanceof AccessError) return { ok: false, error: err.message };
    throw err;
  }
}

/**
 * Verify a resource belongs to an organization already known by ID.
 * Used by API-key authenticated routes, which resolve the org from the key.
 */
export async function resourceBelongsToOrg(
  kind: ResourceKind,
  resourceId: string,
  organizationId: string,
): Promise<boolean> {
  const ownerOrgId = await resolveResourceOrg(kind, resourceId);
  return ownerOrgId !== null && ownerOrgId === organizationId;
}
