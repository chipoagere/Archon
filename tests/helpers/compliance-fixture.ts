/**
 * Test fixture for the compliance readiness engine and the evidence pack.
 *
 * Mirrors `audit-fixture.ts`'s shape (prefix every row so cleanup can find
 * them all, delete in dependency order) but adds what readiness and the pack
 * additionally need: adopted frameworks, and a manual attestation recorded
 * against a specific requirement key.
 */

import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  auditLog,
  complianceCheck,
  complianceFramework,
  complianceItemStatus,
  member,
  organization,
  organizationFramework,
  user as userTable,
} from "@/src/lib/db/schema";

export interface TestOrg {
  orgId: string;
  userId: string;
  slug: string;
}

const TEST_PREFIX = "compliancetest";

export async function createComplianceTestOrg(label: string): Promise<TestOrg> {
  const suffix = randomUUID().slice(0, 8);
  const orgId = `${TEST_PREFIX}-org-${label}-${suffix}`;
  const userId = `${TEST_PREFIX}-user-${label}-${suffix}`;
  const slug = `${TEST_PREFIX}-${label}-${suffix}`;

  await db.insert(userTable).values({
    id: userId,
    name: `Compliance Test ${label}`,
    email: `${slug}@compliancetest.invalid`,
    emailVerified: true,
  });

  await db.insert(organization).values({
    id: orgId,
    name: `Compliance Test Org ${label}`,
    slug,
    createdAt: new Date(),
  });

  await db.insert(member).values({
    id: `${TEST_PREFIX}-member-${label}-${suffix}`,
    organizationId: orgId,
    userId,
    role: "owner",
    createdAt: new Date(),
  });

  return { orgId, userId, slug };
}

/** Adopt a built-in framework by its code — e.g. "ISO-15189", "ISO-17025". */
export async function adoptFramework(org: TestOrg, frameworkCode: string): Promise<void> {
  await db.insert(organizationFramework).values({
    id: randomUUID(),
    organizationId: org.orgId,
    frameworkCode,
    adoptedBy: org.userId,
  });
}

/**
 * Record a manual attestation against one requirement key, as the real admin
 * UI would via `complianceItemStatus`. Creates the `complianceFramework` /
 * `complianceCheck` rows it depends on if they do not already exist for this
 * framework code in this organization.
 */
export async function attestCompliant(
  org: TestOrg,
  frameworkCode: string,
  requirementKey: string,
  evidence?: string,
): Promise<void> {
  let [frameworkRow] = await db
    .select({ id: complianceFramework.id })
    .from(complianceFramework)
    .where(eq(complianceFramework.code, frameworkCode))
    .limit(1);

  if (!frameworkRow) {
    const id = randomUUID();
    await db.insert(complianceFramework).values({
      id,
      organizationId: org.orgId,
      name: frameworkCode,
      code: frameworkCode,
      category: "custom",
      isBuiltIn: false,
      requirements: [],
    });
    frameworkRow = { id };
  }

  let [checkRow] = await db
    .select({ id: complianceCheck.id })
    .from(complianceCheck)
    .where(eq(complianceCheck.organizationId, org.orgId))
    .limit(1);

  if (!checkRow) {
    const id = randomUUID();
    await db.insert(complianceCheck).values({
      id,
      organizationId: org.orgId,
      frameworkId: frameworkRow.id,
    });
    checkRow = { id };
  }

  await db.insert(complianceItemStatus).values({
    id: randomUUID(),
    checkId: checkRow.id,
    requirementKey,
    status: "COMPLIANT",
    evidence: evidence ?? null,
    updatedBy: org.userId,
  });
}

export async function cleanupComplianceOrg(org: TestOrg): Promise<void> {
  // `audit_log.organization_id` is `ON DELETE RESTRICT` — deliberately, in the
  // real schema, so that an organization can never be dropped out from under
  // its own trail by accident. A test that appended entries (the anchor
  // tests do) must clear them before the organization can go. Everything else
  // here cascades from `organization` except the user row, which has no
  // cascading FK onto it (deleting a user must never silently delete
  // organizations elsewhere in the app), so it is removed explicitly.
  await db.delete(auditLog).where(eq(auditLog.organizationId, org.orgId));
  await db.delete(organization).where(eq(organization.id, org.orgId));
  await db.delete(userTable).where(eq(userTable.id, org.userId));
}

/** Sweeps anything a crashed run left behind. */
export async function cleanupAllComplianceTestData(): Promise<void> {
  await db.execute(sql`DELETE FROM audit_log WHERE organization_id LIKE ${TEST_PREFIX + "-org-%"}`);
  await db.execute(sql`DELETE FROM organization WHERE id LIKE ${TEST_PREFIX + "-org-%"}`);
  await db.execute(sql`DELETE FROM "user" WHERE id LIKE ${TEST_PREFIX + "-user-%"}`);
}
