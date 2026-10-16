"use server";

/**
 * Choosing which standards this laboratory is held to.
 *
 * Adoption is deliberately a decision rather than a default. An assessor's
 * first question about scope is which standards you claim to work to, and the
 * honest answer is a short list — usually one accreditation standard plus
 * whatever a funder contractually requires. Scoring a laboratory against
 * everything Archon happens to know about produces a number that means nothing
 * and a screen nobody reads.
 */

import { revalidatePath } from "next/cache";
import { eq, and, inArray } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  complianceCheck,
  complianceFramework,
  organizationFramework,
} from "@/src/lib/db/schema";
import { requireRole, tryOrgAccess, tryWriteAccess, type OrgContext } from "@/src/lib/auth/access";
import { BUILT_IN_FRAMEWORKS } from "@/src/lib/compliance/built-in-frameworks";
import { adoptFramework, dropFramework } from "@/src/lib/db/queries/compliance";
import { logAuditEvent } from "./audit";

async function requireAdmin(
  orgSlug: string,
): Promise<{ ok: true; ctx: OrgContext } | { ok: false; error: string }> {
  const auth = await tryOrgAccess(orgSlug);
  if (!auth.ok) return auth;
  try {
    requireRole(auth.ctx, "owner", "admin");
  } catch {
    return { ok: false, error: "Changing which standards apply requires the owner or admin role." };
  }
  return auth;
}

/**
 * `requireAdmin`, for a mutation.
 *
 * Recording work is licensed, so every write in this module needs a current
 * licence as well as the admin role. Resolving the context twice costs nothing
 * — `getOrgContext` is request-cached — and keeping the two checks in separate
 * wrappers means the read actions below are not accidentally paywalled with
 * them.
 */
async function requireAdminWrite(orgSlug: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return auth;
  const licensed = await tryWriteAccess(orgSlug);
  if (!licensed.ok) return { ok: false as const, error: licensed.error };
  return auth;
}

export interface LibraryEntry {
  code: string;
  name: string;
  description: string;
  category: string;
  version: string;
  requirementCount: number;
  /** Section headings, so the card can say what ground it covers. */
  sections: string[];
  isBuiltIn: boolean;
  adopted: boolean;
  adoptedAt: Date | null;
  adoptedByName: string | null;
  rationale: string | null;
}

/**
 * The library: every framework available to this organization, built-in and
 * custom, each marked with whether it has been adopted.
 */
export async function getFrameworkLibraryAction(orgSlug: string): Promise<LibraryEntry[]> {
  const auth = await tryOrgAccess(orgSlug);
  if (!auth.ok) return [];
  const { ctx } = auth;

  const [adoptions, custom] = await Promise.all([
    db.query.organizationFramework.findMany({
      where: eq(organizationFramework.organizationId, ctx.organizationId),
      with: { adopter: { columns: { name: true } } },
    }),
    db.query.complianceFramework.findMany({
      where: eq(complianceFramework.organizationId, ctx.organizationId),
    }),
  ]);

  const adoptionByCode = new Map(adoptions.map((a) => [a.frameworkCode, a]));

  const sectionsOf = (requirements: { section?: string }[]): string[] => [
    ...new Set(requirements.map((r) => r.section).filter((s): s is string => !!s)),
  ];

  const builtIn: LibraryEntry[] = BUILT_IN_FRAMEWORKS.map((f) => {
    const adoption = adoptionByCode.get(f.code);
    return {
      code: f.code,
      name: f.name,
      description: f.description,
      category: f.category,
      version: f.version,
      requirementCount: f.requirements.length,
      sections: sectionsOf(f.requirements),
      isBuiltIn: true,
      adopted: !!adoption,
      adoptedAt: adoption?.adoptedAt ?? null,
      adoptedByName: adoption?.adopter?.name ?? null,
      rationale: adoption?.rationale ?? null,
    };
  });

  const builtInCodes = new Set(BUILT_IN_FRAMEWORKS.map((f) => f.code));

  const customEntries: LibraryEntry[] = custom
    .filter((f) => !builtInCodes.has(f.code))
    .map((f) => {
      const adoption = adoptionByCode.get(f.code);
      const requirements = (f.requirements as { section?: string }[]) ?? [];
      return {
        code: f.code,
        name: f.name,
        description: f.description ?? "",
        category: f.category,
        version: f.version,
        requirementCount: requirements.length,
        sections: sectionsOf(requirements),
        isBuiltIn: false,
        adopted: !!adoption,
        adoptedAt: adoption?.adoptedAt ?? null,
        adoptedByName: adoption?.adopter?.name ?? null,
        rationale: adoption?.rationale ?? null,
      };
    });

  return [...builtIn, ...customEntries];
}

/** Hold this laboratory to a standard. */
export async function adoptFrameworkAction(
  orgSlug: string,
  frameworkCode: string,
  rationale?: string,
) {
  const auth = await requireAdminWrite(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  const builtIn = BUILT_IN_FRAMEWORKS.find((f) => f.code === frameworkCode);
  const custom = builtIn
    ? null
    : await db.query.complianceFramework.findFirst({
        where: and(
          eq(complianceFramework.code, frameworkCode),
          eq(complianceFramework.organizationId, ctx.organizationId),
        ),
      });

  if (!builtIn && !custom) {
    return { success: false as const, error: "That framework is not in the library." };
  }

  // A built-in framework is only materialised as a row once somebody adopts it,
  // so an organization's compliance tables stay empty until it has actually
  // chosen something.
  if (builtIn) {
    const existing = await db.query.complianceFramework.findFirst({
      where: eq(complianceFramework.code, builtIn.code),
    });
    if (!existing) {
      await db.insert(complianceFramework).values({
        id: crypto.randomUUID(),
        organizationId: null,
        name: builtIn.name,
        code: builtIn.code,
        description: builtIn.description,
        category: builtIn.category,
        version: builtIn.version,
        requirements: builtIn.requirements,
        isBuiltIn: true,
        createdBy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }

  await adoptFramework({
    organizationId: ctx.organizationId,
    frameworkCode,
    rationale: rationale?.trim() || null,
    adoptedBy: ctx.userId,
  });

  await logAuditEvent({
    action: "ADOPT_FRAMEWORK",
    resourceType: "COMPLIANCE_FRAMEWORK",
    resourceId: frameworkCode,
    organizationId: ctx.organizationId,
    metadata: {
      framework: builtIn?.name ?? custom?.name ?? frameworkCode,
      rationale: rationale?.trim() || null,
    },
  });

  revalidatePath(`/${orgSlug}/compliance`);
  revalidatePath(`/${orgSlug}/compliance/library`);

  return { success: true as const };
}

/**
 * Stop being held to a standard.
 *
 * The recorded assessments are removed with it. Keeping stale item statuses for
 * a framework the laboratory no longer claims would leave an evidence pack
 * asserting a position on a standard it has explicitly stepped away from.
 */
export async function dropFrameworkAction(orgSlug: string, frameworkCode: string) {
  const auth = await requireAdminWrite(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  const dropped = await dropFramework(ctx.organizationId, frameworkCode);
  if (!dropped) {
    return { success: false as const, error: "That framework was not adopted." };
  }

  const frameworkRows = await db
    .select({ id: complianceFramework.id })
    .from(complianceFramework)
    .where(eq(complianceFramework.code, frameworkCode));

  if (frameworkRows.length > 0) {
    await db
      .delete(complianceCheck)
      .where(
        and(
          eq(complianceCheck.organizationId, ctx.organizationId),
          inArray(
            complianceCheck.frameworkId,
            frameworkRows.map((f) => f.id),
          ),
        ),
      );
  }

  await logAuditEvent({
    action: "DROP_FRAMEWORK",
    resourceType: "COMPLIANCE_FRAMEWORK",
    resourceId: frameworkCode,
    organizationId: ctx.organizationId,
    metadata: { framework: frameworkCode },
  });

  revalidatePath(`/${orgSlug}/compliance`);
  revalidatePath(`/${orgSlug}/compliance/library`);

  return { success: true as const };
}
