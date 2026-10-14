/**
 * Read-only access to a laboratory's LIMS configuration.
 *
 * Nothing here authorizes anything — every caller has already passed through
 * `src/lib/auth/access.ts` and hands in an organization id it established for
 * itself. The queries are kept together because almost every page that needs
 * one needs several: a worksheet needs the sample type, its groups, its tests
 * and its extra intake fields in one go, and fetching them separately per
 * render is how a page ends up issuing thirty queries.
 */

import { and, asc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  labFieldDefinition,
  labIdTemplate,
  labSampleType,
  labTest,
  labTestGroup,
  sample as sampleTable,
  type LabFieldDefinition,
  type LabFieldScope,
  type LabIdTemplate,
  type LabSampleType,
  type LabTest,
  type LabTestGroup,
} from "@/src/lib/db/schema";

// ── Dynamic fields ────────────────────────────────────────────────────────────

/**
 * Every field definition for one scope.
 *
 * `activeOnly` is the difference between a form and an archive: a registration
 * form asks only what is currently asked, while a detail panel showing a record
 * from last year has to be able to label values collected under a field that
 * has since been retired.
 */
export async function getLabFields(
  organizationId: string,
  scope: LabFieldScope,
  options: { activeOnly?: boolean; sampleTypeId?: string | null } = {},
): Promise<LabFieldDefinition[]> {
  const { activeOnly = true, sampleTypeId } = options;

  const filters = [eq(labFieldDefinition.organizationId, organizationId), eq(labFieldDefinition.scope, scope)];
  if (activeOnly) filters.push(eq(labFieldDefinition.active, true));

  // A SAMPLE-scoped read for one type wants that type's fields *and* the
  // untargeted ones that apply to every specimen.
  if (scope === "SAMPLE" && sampleTypeId !== undefined) {
    filters.push(
      sampleTypeId === null
        ? isNull(labFieldDefinition.sampleTypeId)
        : or(
            isNull(labFieldDefinition.sampleTypeId),
            eq(labFieldDefinition.sampleTypeId, sampleTypeId),
          )!,
    );
  }

  return db
    .select()
    .from(labFieldDefinition)
    .where(and(...filters))
    .orderBy(asc(labFieldDefinition.position), asc(labFieldDefinition.createdAt));
}

/** Every field in the laboratory, for the admin registry. */
export async function getAllLabFields(organizationId: string): Promise<LabFieldDefinition[]> {
  return db
    .select()
    .from(labFieldDefinition)
    .where(eq(labFieldDefinition.organizationId, organizationId))
    .orderBy(
      asc(labFieldDefinition.scope),
      asc(labFieldDefinition.position),
      asc(labFieldDefinition.createdAt),
    );
}

export async function getLabField(id: string): Promise<LabFieldDefinition | undefined> {
  return db.query.labFieldDefinition.findFirst({ where: eq(labFieldDefinition.id, id) });
}

// ── Lab ID templates ──────────────────────────────────────────────────────────

export async function getLabIdTemplates(organizationId: string): Promise<LabIdTemplate[]> {
  return db
    .select()
    .from(labIdTemplate)
    .where(eq(labIdTemplate.organizationId, organizationId))
    .orderBy(asc(labIdTemplate.createdAt));
}

/** The template new samples are numbered with. Null until the admin sets one. */
export async function getActiveLabIdTemplate(
  organizationId: string,
): Promise<LabIdTemplate | undefined> {
  return db.query.labIdTemplate.findFirst({
    where: and(eq(labIdTemplate.organizationId, organizationId), eq(labIdTemplate.active, true)),
  });
}

export async function getLabIdTemplateById(id: string): Promise<LabIdTemplate | undefined> {
  return db.query.labIdTemplate.findFirst({ where: eq(labIdTemplate.id, id) });
}

// ── The decision tree ─────────────────────────────────────────────────────────

export async function getSampleTypes(
  organizationId: string,
  options: { activeOnly?: boolean } = {},
): Promise<LabSampleType[]> {
  const filters = [eq(labSampleType.organizationId, organizationId)];
  if (options.activeOnly) filters.push(eq(labSampleType.active, true));

  return db
    .select()
    .from(labSampleType)
    .where(and(...filters))
    .orderBy(asc(labSampleType.position), asc(labSampleType.name));
}

export async function getSampleType(id: string): Promise<LabSampleType | undefined> {
  return db.query.labSampleType.findFirst({ where: eq(labSampleType.id, id) });
}

export async function getTestGroups(
  sampleTypeIds: string[],
  options: { activeOnly?: boolean } = {},
): Promise<LabTestGroup[]> {
  if (sampleTypeIds.length === 0) return [];
  const filters = [inArray(labTestGroup.sampleTypeId, sampleTypeIds)];
  if (options.activeOnly) filters.push(eq(labTestGroup.active, true));

  return db
    .select()
    .from(labTestGroup)
    .where(and(...filters))
    .orderBy(asc(labTestGroup.position), asc(labTestGroup.name));
}

export async function getTests(
  sampleTypeIds: string[],
  options: { activeOnly?: boolean } = {},
): Promise<LabTest[]> {
  if (sampleTypeIds.length === 0) return [];
  const filters = [inArray(labTest.sampleTypeId, sampleTypeIds)];
  if (options.activeOnly) filters.push(eq(labTest.active, true));

  return db
    .select()
    .from(labTest)
    .where(and(...filters))
    .orderBy(asc(labTest.position), asc(labTest.name));
}

export async function getTest(id: string): Promise<LabTest | undefined> {
  return db.query.labTest.findFirst({ where: eq(labTest.id, id) });
}

/**
 * One sample type with its groups, its tests and its extra intake fields —
 * everything a worksheet is assembled from, in three queries rather than one
 * per node of the tree.
 */
export type SampleTypeTree = {
  sampleType: LabSampleType;
  groups: LabTestGroup[];
  tests: LabTest[];
  fields: LabFieldDefinition[];
};

export async function getSampleTypeTree(
  sampleTypeId: string,
  options: { activeOnly?: boolean } = {},
): Promise<SampleTypeTree | null> {
  const sampleType = await getSampleType(sampleTypeId);
  if (!sampleType) return null;

  const [groups, tests, fields] = await Promise.all([
    getTestGroups([sampleTypeId], options),
    getTests([sampleTypeId], options),
    getLabFields(sampleType.organizationId, "SAMPLE", {
      activeOnly: options.activeOnly ?? true,
      sampleTypeId,
    }),
  ]);

  return { sampleType, groups, tests, fields };
}

/** The whole tree, for the admin page. Includes inactive nodes by design. */
export async function getFullSampleTypeTree(organizationId: string): Promise<SampleTypeTree[]> {
  const sampleTypes = await getSampleTypes(organizationId);
  if (sampleTypes.length === 0) return [];

  const ids = sampleTypes.map((t) => t.id);
  const [groups, tests, fields] = await Promise.all([
    getTestGroups(ids),
    getTests(ids),
    getAllLabFields(organizationId),
  ]);

  return sampleTypes.map((sampleType) => ({
    sampleType,
    groups: groups.filter((g) => g.sampleTypeId === sampleType.id),
    tests: tests.filter((t) => t.sampleTypeId === sampleType.id),
    fields: fields.filter((f) => f.sampleTypeId === sampleType.id),
  }));
}

/**
 * How many samples exist per sample type, and how many of those are unfinished.
 *
 * The admin page needs both before it will let somebody deactivate a type: the
 * honest answer to "what happens to pending samples" is to show the
 * administrator how many there are and promise they stay workable.
 */
export async function getSampleTypeUsage(
  organizationId: string,
): Promise<Record<string, { total: number; pending: number }>> {
  const rows = await db
    .select({
      sampleTypeId: sampleTable.sampleTypeId,
      total: sql<number>`count(*)::int`,
      pending: sql<number>`count(*) filter (where ${sampleTable.status} = 'IN_PROGRESS')::int`,
    })
    .from(sampleTable)
    .innerJoin(labSampleType, eq(sampleTable.sampleTypeId, labSampleType.id))
    .where(eq(labSampleType.organizationId, organizationId))
    .groupBy(sampleTable.sampleTypeId);

  const out: Record<string, { total: number; pending: number }> = {};
  for (const row of rows) {
    if (row.sampleTypeId) out[row.sampleTypeId] = { total: row.total, pending: row.pending };
  }
  return out;
}

/** Whether this laboratory has configured anything at all yet. */
export async function hasLabConfiguration(organizationId: string): Promise<boolean> {
  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(labSampleType)
    .where(eq(labSampleType.organizationId, organizationId));
  return (row?.count ?? 0) > 0;
}
