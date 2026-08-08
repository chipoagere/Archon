/**
 * Authority across the whole deployment.
 *
 * Everything else in this codebase is built on one rule: a query is scoped to
 * an organization, and possession of a resource id is never authorization.
 * `access.ts` is the chokepoint that enforces it, and it has no idea that
 * anything above a laboratory exists — which is exactly right, because the day
 * it learns is the day cross-tenant leakage becomes a one-line mistake.
 *
 * A deployment run by a ministry or a university for many laboratories does
 * need somebody who can see across them. That person is a *platform* admin,
 * and this file is the only place in the application where their authority
 * exists. It is a deliberate, narrow break-glass, and it is built to be
 * defensible when an assessor asks the obvious question — "so who can read our
 * data?"
 *
 * Four properties make it defensible:
 *
 *   **Separate from `access.ts`.** `requireOrgAccess` still refuses a
 *   non-member, super admin or not. Nothing here loosens it. A page that wants
 *   cross-lab data asks for it here, explicitly, and reads differently as a
 *   result — the reviewer can see which pages those are.
 *
 *   **Read-only.** There is no platform-level mutation. An operator who needs
 *   to change something inside a laboratory must be made a member of it, which
 *   is a visible act with an audit entry, rather than reaching in from above.
 *
 *   **Audited into the laboratory's own chain.** When a platform admin looks at
 *   a laboratory, the entry is written to *that laboratory's* audit trail, not
 *   to some separate operator log they control. The people whose data it is can
 *   see who looked, which is the only version of this that a data-sovereignty
 *   product can honestly ship.
 *
 *   **Rare by construction.** The role lives in a single column on `user`, set
 *   deliberately, never granted by an invitation flow.
 */

import { cache } from "react";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { user } from "@/src/lib/db/schema";
import { getSession } from "./get-session";
import { AccessError } from "./access";

export interface PlatformContext {
  userId: string;
  userName: string;
  userEmail: string;
}

/**
 * Resolve the caller as a platform administrator, or null.
 *
 * Cached per request so a layout and a page can both ask without two queries.
 */
export const getPlatformContext = cache(async function getPlatformContext(): Promise<PlatformContext | null> {
  const session = await getSession();
  if (!session) return null;

  const row = await db.query.user.findFirst({
    where: eq(user.id, session.user.id),
    columns: { id: true, name: true, email: true, platformRole: true },
  });

  if (!row || row.platformRole !== "super_admin") return null;

  return { userId: row.id, userName: row.name, userEmail: row.email };
});

/** Throwing variant, for pages and actions that exist only for this role. */
export async function requirePlatformAdmin(): Promise<PlatformContext> {
  const ctx = await getPlatformContext();
  if (!ctx) {
    const session = await getSession();
    throw new AccessError(
      session
        ? "This area is limited to administrators of this Archon deployment."
        : "Not signed in",
      session ? "FORBIDDEN" : "UNAUTHENTICATED",
    );
  }
  return ctx;
}

/** Non-throwing variant, for server actions that return `{ error }`. */
export async function tryPlatformAdmin(): Promise<
  { ok: true; ctx: PlatformContext } | { ok: false; error: string }
> {
  const ctx = await getPlatformContext();
  if (!ctx) return { ok: false, error: "Deployment administrator access is required." };
  return { ok: true, ctx };
}

export async function isPlatformAdmin(): Promise<boolean> {
  return (await getPlatformContext()) !== null;
}
