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
  memberPermissions,
  type MemberPermissionSet,
} from "@/src/lib/db/schema";
import { hasPermission } from "@/src/lib/permissions/check";
import { getEntitlements, minimumTierFor } from "@/src/lib/licence/entitlements";
import type { Entitlements, Feature } from "@/src/lib/licence/types";

export type OrgRole = "owner" | "admin" | "member";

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
  /** What this organization's licence unlocks. Community when unlicensed. */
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

export function can(ctx: OrgContext, key: keyof MemberPermissionSet): boolean {
  return hasPermission(ctx.permissions, ctx.role, key);
}

export function requirePermission(ctx: OrgContext, key: keyof MemberPermissionSet): void {
  if (!can(ctx, key)) {
    throw new AccessError(`Missing permission: ${String(key)}`, "FORBIDDEN");
  }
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
    error: `This feature requires a ${tier} licence.`,
    upgradeTo: tier,
  };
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
  | "dataset"
  | "equipment"
  | "stockItem"
  | "supplier"
  | "storageUnit"
  | "monitorEnvironment"
  | "workflow";

/**
 * Resolve which organization owns a given resource, following the ownership
 * chain where the resource does not carry `organizationId` directly.
 *
 *   notebook          → project → organization
 *   sample            → project → organization
 *   sampleStage       → sample  → project → organization
 *   attachment        → notebook → project → organization
 *   sampleAttachment  → sampleStage → sample → project → organization
 *   protocolExecution → project → organization
 *
 * Returns `null` when the resource does not exist.
 */
export async function resolveResourceOrg(
  kind: ResourceKind,
  id: string,
): Promise<string | null> {
  if (!id) return null;

  switch (kind) {
    case "project": {
      const [r] = await db
        .select({ orgId: project.organizationId })
        .from(project)
        .where(eq(project.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }

    case "notebook": {
      const [r] = await db
        .select({ orgId: project.organizationId })
        .from(notebook)
        .innerJoin(project, eq(notebook.projectId, project.id))
        .where(eq(notebook.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }

    case "sample": {
      const [r] = await db
        .select({ orgId: project.organizationId })
        .from(sample)
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(eq(sample.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }

    case "sampleStage": {
      const [r] = await db
        .select({ orgId: project.organizationId })
        .from(sampleStage)
        .innerJoin(sample, eq(sampleStage.sampleId, sample.id))
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(eq(sampleStage.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }

    case "attachment": {
      const [r] = await db
        .select({ orgId: project.organizationId })
        .from(attachment)
        .innerJoin(notebook, eq(attachment.notebookId, notebook.id))
        .innerJoin(project, eq(notebook.projectId, project.id))
        .where(eq(attachment.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }

    case "sampleAttachment": {
      const [r] = await db
        .select({ orgId: project.organizationId })
        .from(sampleAttachment)
        .innerJoin(sampleStage, eq(sampleAttachment.sampleStageId, sampleStage.id))
        .innerJoin(sample, eq(sampleStage.sampleId, sample.id))
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(eq(sampleAttachment.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }

    case "protocolExecution": {
      const [r] = await db
        .select({ orgId: project.organizationId })
        .from(protocolExecution)
        .innerJoin(project, eq(protocolExecution.projectId, project.id))
        .where(eq(protocolExecution.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }

    // Resources that carry organizationId directly.
    case "protocolTemplate": {
      const [r] = await db
        .select({ orgId: protocolTemplate.organizationId })
        .from(protocolTemplate)
        .where(eq(protocolTemplate.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }
    case "sop": {
      const [r] = await db
        .select({ orgId: sop.organizationId })
        .from(sop)
        .where(eq(sop.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }
    case "dataset": {
      const [r] = await db
        .select({ orgId: dataSet.organizationId })
        .from(dataSet)
        .where(eq(dataSet.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }
    case "equipment": {
      const [r] = await db
        .select({ orgId: equipment.organizationId })
        .from(equipment)
        .where(eq(equipment.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }
    case "stockItem": {
      const [r] = await db
        .select({ orgId: stockItem.organizationId })
        .from(stockItem)
        .where(eq(stockItem.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }
    case "supplier": {
      const [r] = await db
        .select({ orgId: supplier.organizationId })
        .from(supplier)
        .where(eq(supplier.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }
    case "storageUnit": {
      const [r] = await db
        .select({ orgId: storageUnit.organizationId })
        .from(storageUnit)
        .where(eq(storageUnit.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }
    case "monitorEnvironment": {
      const [r] = await db
        .select({ orgId: monitorEnvironment.organizationId })
        .from(monitorEnvironment)
        .where(eq(monitorEnvironment.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }
    case "workflow": {
      const [r] = await db
        .select({ orgId: workflow.organizationId })
        .from(workflow)
        .where(eq(workflow.id, id))
        .limit(1);
      return r?.orgId ?? null;
    }

    default: {
      const exhaustive: never = kind;
      throw new Error(`Unhandled resource kind: ${String(exhaustive)}`);
    }
  }
}

/**
 * The primary guard. Verifies in one call that:
 *   - the caller is signed in,
 *   - the caller is a member of `orgSlug`,
 *   - the resource exists,
 *   - and the resource belongs to that same organization.
 *
 * A resource belonging to another tenant is reported as NOT_FOUND rather than
 * FORBIDDEN, so the API does not confirm the existence of other tenants' IDs.
 */
export async function requireResourceAccess(
  kind: ResourceKind,
  resourceId: string,
  orgSlug: string,
): Promise<OrgContext> {
  const ctx = await requireOrgAccess(orgSlug);
  const ownerOrgId = await resolveResourceOrg(kind, resourceId);

  if (ownerOrgId === null || ownerOrgId !== ctx.organizationId) {
    throw new AccessError(`${kind} not found`, "NOT_FOUND");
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
