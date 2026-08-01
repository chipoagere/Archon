import { notFound, redirect } from "next/navigation";
import {
  AccessError,
  hasEntitlement,
  requireOrgAccess,
  requireResourceAccess,
  type OrgContext,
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
  ...roles: Array<"owner" | "admin" | "member">
): Promise<OrgContext> {
  const ctx = await guardOrg(orgSlug);
  if (!roles.includes(ctx.role)) notFound();
  return ctx;
}

/**
 * Require membership, and report whether the organization's licence covers a
 * capability.
 *
 * Unlike the other guards this does not navigate away when the capability is
 * missing — a paywall should show the customer what they would get, not a 404.
 * The page renders a locked state instead. The underlying data actions are
 * separately gated, so nothing sensitive is loaded for an unlicensed caller.
 */
export async function guardFeature(
  orgSlug: string,
  feature: Feature,
): Promise<{ ctx: OrgContext; entitled: boolean }> {
  const ctx = await guardOrg(orgSlug);
  return { ctx, entitled: hasEntitlement(ctx, feature) };
}
