import { notFound, redirect } from "next/navigation";
import {
  AccessError,
  hasEntitlement,
  isResearchScoped,
  requireOrgAccess,
  requireResearchAccess,
  requireResourceAccess,
  type OrgContext,
  type ResearchContext,
  type ResourceKind,
} from "./access";
import type { Feature } from "@/src/lib/licence/types";

/**
 * Server Component wrappers around the access layer.
 *
 * These translate an `AccessError` into the Next.js navigation primitive that
 * matches it, so pages read as a single guard line rather than a cascade of
 * session and membership checks.
 *
 * A resource owned by another tenant produces `notFound()`, never a redirect
 * or a distinct error — an attacker probing ids learns nothing about whether
 * the id exists elsewhere.
 */

function handle(error: unknown): never {
  if (error instanceof AccessError) {
    switch (error.code) {
      case "UNAUTHENTICATED":
        redirect("/login");
      case "NOT_A_MEMBER":
      case "NOT_FOUND":
        notFound();
      case "FORBIDDEN":
        notFound();
      case "PAYMENT_REQUIRED":
        // Reaching here means a page used a throwing guard for a licensed
        // capability. Prefer `guardFeature`, which renders a paywall.
        notFound();
    }
  }
  throw error;
}

/** Require membership of the organization in the route. */
export async function guardOrg(orgSlug: string): Promise<OrgContext> {
  try {
    return await requireOrgAccess(orgSlug);
  } catch (error) {
    handle(error);
  }
}

/** Require membership *and* that the resource belongs to that organization. */
export async function guardResource(
  kind: ResourceKind,
  resourceId: string,
  orgSlug: string,
): Promise<OrgContext> {
  try {
    return await requireResourceAccess(kind, resourceId, orgSlug);
  } catch (error) {
    handle(error);
  }
}

/** Require membership and one of the given roles. */
export async function guardRole(
  orgSlug: string,
  ...roles: Array<"owner" | "admin" | "member" | "collaborator">
): Promise<OrgContext> {
  const ctx = await guardOrg(orgSlug);
  if (!roles.includes(ctx.role)) notFound();
  return ctx;
}

/**
 * Require standing in the laboratory itself, not merely in one of its studies.
 *
 * Every page that shows something belonging to the institution — the stock
 * ledger, the equipment register, the audit trail, the accreditation file, the
 * member list, the settings — guards with this rather than `guardOrg`. A
 * collaborator reaching one is sent to their own research list, not shown a
 * 404: they have not found a broken link, they have wandered somewhere that was
 * never theirs, and the useful thing to do is put them back where their work is.
 */
export async function guardLabWide(orgSlug: string): Promise<OrgContext> {
  const ctx = await guardOrg(orgSlug);
  if (isResearchScoped(ctx)) redirect(`/${orgSlug}/research`);
  return ctx;
}

/**
 * Require membership of one research — the guard for anything filed under a
 * study rather than under the laboratory.
 */
export async function guardResearch(
  orgSlug: string,
  researchId: string,
): Promise<ResearchContext> {
  try {
    return await requireResearchAccess(orgSlug, researchId);
  } catch (error) {
    handle(error);
  }
}

/**
 * Require membership, and report whether the organization's licence covers a
 * capability.
 *
 * Unlike the other guards this does not navigate away when the capability is
 * missing — a paywall should show the customer what they would get, not a 404.
 * The page renders a locked state instead. The underlying data actions are
 * separately gated, so nothing sensitive is loaded for an unlicensed caller.
 *
 * Standing is a different matter from licensing, and is still enforced: every
 * capability gated this way — accreditation, quality, trail integrity — is the
 * laboratory's own record, so a collaborator is sent away rather than shown a
 * paywall for something that would not be theirs even if it were paid for.
 */
export async function guardFeature(
  orgSlug: string,
  feature: Feature,
): Promise<{ ctx: OrgContext; entitled: boolean }> {
  const ctx = await guardLabWide(orgSlug);
  return { ctx, entitled: hasEntitlement(ctx, feature) };
}
