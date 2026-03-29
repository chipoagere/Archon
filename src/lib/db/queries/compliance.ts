import { db } from "..";
import { complianceFramework, complianceCheck, complianceItemStatus } from "../schema";
import { eq, or, isNull, and } from "drizzle-orm";

export async function getFrameworksForOrg(organizationId: string) {
  return db.query.complianceFramework.findMany({
    where: or(
      isNull(complianceFramework.organizationId),
      eq(complianceFramework.organizationId, organizationId),
    ),
    orderBy: (t, { asc }) => [asc(t.isBuiltIn), asc(t.name)],
  });
}

export async function getComplianceCheckForOrg(organizationId: string, frameworkId: string) {
  return db.query.complianceCheck.findFirst({
    where: and(
      eq(complianceCheck.organizationId, organizationId),
      eq(complianceCheck.frameworkId, frameworkId),
    ),
    with: { items: true, reviewer: true },
  });
}

export async function getAllComplianceChecksForOrg(organizationId: string) {
  return db.query.complianceCheck.findMany({
    where: eq(complianceCheck.organizationId, organizationId),
    with: { items: true, framework: true },
  });
}

export async function upsertComplianceCheck(data: {
  organizationId: string;
  frameworkId: string;
  notes?: string;
  reviewedBy?: string;
  reviewedAt?: Date;
  nextReviewAt?: Date;
}) {
  const existing = await getComplianceCheckForOrg(data.organizationId, data.frameworkId);
  if (existing) {
    const [updated] = await db
      .update(complianceCheck)
      .set({
        notes: data.notes,
        reviewedBy: data.reviewedBy,
        reviewedAt: data.reviewedAt,
        nextReviewAt: data.nextReviewAt,
      })
      .where(eq(complianceCheck.id, existing.id))
      .returning();
    return updated;
  }
  const [created] = await db
    .insert(complianceCheck)
    .values({ id: crypto.randomUUID(), ...data, overallStatus: "NOT_ASSESSED" })
    .returning();
  return created;
}

export async function upsertItemStatus(data: {
  checkId: string;
  requirementKey: string;
  status: string;
  evidence?: string;
  notes?: string;
  updatedBy: string;
}) {
  const existing = await db.query.complianceItemStatus.findFirst({
    where: and(
      eq(complianceItemStatus.checkId, data.checkId),
      eq(complianceItemStatus.requirementKey, data.requirementKey),
    ),
  });
  if (existing) {
    const [updated] = await db
      .update(complianceItemStatus)
      .set({
        status: data.status,
        evidence: data.evidence,
        notes: data.notes,
        updatedBy: data.updatedBy,
      })
      .where(eq(complianceItemStatus.id, existing.id))
      .returning();
    return updated;
  }
  const [created] = await db
    .insert(complianceItemStatus)
    .values({ id: crypto.randomUUID(), ...data })
    .returning();
  return created;
}

export async function updateCheckOverallStatus(checkId: string, overallStatus: string) {
  const [updated] = await db
    .update(complianceCheck)
    .set({ overallStatus })
    .where(eq(complianceCheck.id, checkId))
    .returning();
  return updated;
}

export async function createCustomFramework(data: {
  organizationId: string;
  name: string;
  code: string;
  description?: string;
  category: string;
  version: string;
  requirements: import("../schema").FrameworkRequirement[];
  createdBy: string;
}) {
  const [created] = await db
    .insert(complianceFramework)
    .values({ id: crypto.randomUUID(), ...data, isBuiltIn: false })
    .returning();
  return created;
}

export async function deleteCustomFramework(id: string) {
  const [deleted] = await db
    .delete(complianceFramework)
    .where(eq(complianceFramework.id, id))
    .returning();
  return deleted;
}

export async function seedBuiltInFrameworks(
  frameworks: import("../../compliance/built-in-frameworks").BuiltInFramework[],
) {
  for (const fw of frameworks) {
    const existing = await db.query.complianceFramework.findFirst({
      where: and(
        eq(complianceFramework.code, fw.code),
        isNull(complianceFramework.organizationId),
      ),
    });
    if (!existing) {
      await db.insert(complianceFramework).values({
        id: crypto.randomUUID(),
        organizationId: null,
        name: fw.name,
        code: fw.code,
        description: fw.description,
        category: fw.category,
        version: fw.version,
        requirements: fw.requirements,
        isBuiltIn: true,
        createdBy: null,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    }
  }
}
