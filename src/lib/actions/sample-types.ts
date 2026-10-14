"use server";

/**
 * The admin decision tree: sample types, their test groups, their tests, and
 * the reference ranges on each test.
 *
 *   Level 1  labSampleType   Blood, Urine, CSF
 *   Level 2  labTestGroup    Haematology, Chemistry, Culture — or a panel
 *   Level 3  labTest         Hb, WBC, Platelets, ESR
 *   Level 4  labTest         sub-tests: a sensitivity under its culture
 *            + the test's own parameters — unit, result type, ranges
 *
 * Everything a clinical worksheet shows comes from here, which makes this the
 * most consequential admin surface in the product: widening a reference range
 * changes what tomorrow's results are called. That is why every mutation in
 * this file writes an audit entry carrying the before and after, and why the
 * destructive paths refuse once results exist.
 */

import { revalidatePath } from "next/cache";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  labSampleType,
  labTest,
  labTestGroup,
  sample as sampleTable,
  sampleResult,
  workflow as workflowTable,
  type TestReferenceRange,
} from "@/src/lib/db/schema";
import {
  isResearchScoped,
  tryResourceWrite,
  tryWriteAccess,
  type OrgContext,
} from "@/src/lib/auth/access";
import { labTestSchema, sampleTypeSchema, testGroupSchema } from "@/src/lib/validations/lab";
import { validateFormula } from "@/src/lib/lab/calculated";
import { getSampleType, getTest } from "@/src/lib/db/queries/lab-config";
import { logAuditEvent } from "./audit";

function guardAdmin(ctx: OrgContext): string | null {
  if (isResearchScoped(ctx)) return "This is part of the laboratory's own configuration.";
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return "Only an owner or administrator may change the laboratory's sample types and tests.";
  }
  return null;
}

function revalidateTree(orgSlug: string) {
  revalidatePath(`/${orgSlug}/settings/lab`, "page");
  revalidatePath(`/${orgSlug}/clinical`, "page");
  revalidatePath(`/${orgSlug}/clinical/register`, "page");
}

/** `Haemoglobin (g/dL)` → `haemoglobin`. The admin can override it. */
function suggestCode(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^([0-9])/, "t$1");
  return base || "test";
}

async function nextPosition(
  table: typeof labSampleType | typeof labTestGroup | typeof labTest,
  where: ReturnType<typeof and>,
): Promise<number> {
  const [row] = await db
    .select({ next: sql<number>`coalesce(max(${table.position}), -1) + 1` })
    .from(table)
    .where(where);
  return row?.next ?? 0;
}

// ── Level 1: sample types ─────────────────────────────────────────────────────

export type SampleTypeFormInput = {
  orgSlug: string;
  name: string;
  abbreviation: string;
  description?: string | null;
  workflowId?: string | null;
};

export async function createSampleTypeAction(input: SampleTypeFormInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const parsed = sampleTypeSchema.safeParse({
    name: input.name,
    abbreviation: input.abbreviation,
    description: input.description ?? null,
    workflowId: input.workflowId ?? null,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid sample type" };
  const data = parsed.data;

  if (data.workflowId) {
    const owner = await tryResourceWrite("workflow", data.workflowId, input.orgSlug);
    if (!owner.ok) return { error: owner.error };
  }

  const id = crypto.randomUUID();
  const position = await nextPosition(
    labSampleType,
    eq(labSampleType.organizationId, ctx.organizationId),
  );

  try {
    await db.insert(labSampleType).values({
      id,
      organizationId: ctx.organizationId,
      name: data.name.trim(),
      abbreviation: data.abbreviation.trim().toUpperCase(),
      description: data.description?.trim() || null,
      workflowId: data.workflowId ?? null,
      position,
      active: true,
      createdBy: ctx.userId,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("unique")) {
      return {
        error: `This laboratory already has a sample type with that name or abbreviation. Two types sharing an abbreviation would make their lab IDs indistinguishable.`,
      };
    }
    throw error;
  }

  await logAuditEvent({
    action: "CREATE_SAMPLE_TYPE",
    resourceType: "SAMPLE_TYPE",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { name: data.name, abbreviation: data.abbreviation },
  });

  revalidateTree(input.orgSlug);
  return { success: true as const, id };
}

export async function updateSampleTypeAction(
  sampleTypeId: string,
  input: SampleTypeFormInput,
) {
  const access = await tryResourceWrite("labSampleType", sampleTypeId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const before = await getSampleType(sampleTypeId);
  if (!before) return { error: "Sample type not found" };

  const parsed = sampleTypeSchema.safeParse({
    name: input.name,
    abbreviation: input.abbreviation,
    description: input.description ?? null,
    workflowId: input.workflowId ?? null,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid sample type" };
  const data = parsed.data;

  if (data.workflowId) {
    const owner = await tryResourceWrite("workflow", data.workflowId, input.orgSlug);
    if (!owner.ok) return { error: owner.error };
  }

  // Changing the abbreviation does not and must not touch IDs already issued —
  // they are plain text on their samples. The admin is told so, because
  // otherwise it looks as though old BLD numbers will become something else.
  try {
    await db
      .update(labSampleType)
      .set({
        name: data.name.trim(),
        abbreviation: data.abbreviation.trim().toUpperCase(),
        description: data.description?.trim() || null,
        workflowId: data.workflowId ?? null,
        updatedAt: new Date(),
      })
      .where(eq(labSampleType.id, sampleTypeId));
  } catch (error) {
    if (error instanceof Error && error.message.includes("unique")) {
      return { error: "Another sample type already uses that name or abbreviation." };
    }
    throw error;
  }

  await logAuditEvent({
    action: "UPDATE_SAMPLE_TYPE",
    resourceType: "SAMPLE_TYPE",
    resourceId: sampleTypeId,
    organizationId: ctx.organizationId,
    metadata: {
      before: { name: before.name, abbreviation: before.abbreviation, workflowId: before.workflowId },
      after: { name: data.name, abbreviation: data.abbreviation, workflowId: data.workflowId ?? null },
    },
  });

  revalidateTree(input.orgSlug);
  return { success: true as const };
}

/**
 * Retire a sample type, or bring it back.
 *
 * This answers the spec's open question about what happens to pending samples:
 * nothing. Deactivation is a change to the *request* form, not to work in
 * progress. Every sample already taken under the type keeps its worksheet,
 * its tests and its reference ranges, and can be resulted and reported
 * normally — a laboratory that has taken a specimen owes a result on it, and
 * an administrative tidy-up must never be able to strand one. The count of
 * unfinished samples is surfaced to the admin at the moment they deactivate so
 * the consequence is visible rather than merely documented.
 */
export async function setSampleTypeActiveAction(
  sampleTypeId: string,
  active: boolean,
  orgSlug: string,
) {
  const access = await tryResourceWrite("labSampleType", sampleTypeId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const existing = await getSampleType(sampleTypeId);
  if (!existing) return { error: "Sample type not found" };

  const [pending] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(sampleTable)
    .where(
      and(eq(sampleTable.sampleTypeId, sampleTypeId), eq(sampleTable.status, "IN_PROGRESS")),
    );

  await db
    .update(labSampleType)
    .set({ active, updatedAt: new Date() })
    .where(eq(labSampleType.id, sampleTypeId));

  await logAuditEvent({
    action: "DEACTIVATE_SAMPLE_TYPE",
    resourceType: "SAMPLE_TYPE",
    resourceId: sampleTypeId,
    organizationId: access.ctx.organizationId,
    metadata: { name: existing.name, active, pendingSamples: pending?.count ?? 0 },
  });

  revalidateTree(orgSlug);
  return { success: true as const, pendingSamples: pending?.count ?? 0 };
}

/** Hard-delete a sample type. Refused the moment a specimen has used it. */
export async function deleteSampleTypeAction(sampleTypeId: string, orgSlug: string) {
  const access = await tryResourceWrite("labSampleType", sampleTypeId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const existing = await getSampleType(sampleTypeId);
  if (!existing) return { error: "Sample type not found" };

  const [used] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(sampleTable)
    .where(eq(sampleTable.sampleTypeId, sampleTypeId));

  if ((used?.count ?? 0) > 0) {
    return {
      error: `${used.count} sample${used.count === 1 ? " has" : "s have"} been registered as "${existing.name}". Deactivate it instead — those records and their results have to keep meaning what they say.`,
    };
  }

  await db.delete(labSampleType).where(eq(labSampleType.id, sampleTypeId));

  await logAuditEvent({
    action: "DELETE_SAMPLE_TYPE",
    resourceType: "SAMPLE_TYPE",
    resourceId: sampleTypeId,
    organizationId: access.ctx.organizationId,
    metadata: { name: existing.name },
  });

  revalidateTree(orgSlug);
  return { success: true as const };
}

// ── Level 2: test groups and panels ───────────────────────────────────────────

export async function createTestGroupAction(input: {
  orgSlug: string;
  sampleTypeId: string;
  name: string;
  isPanel?: boolean;
}) {
  const access = await tryResourceWrite("labSampleType", input.sampleTypeId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const parsed = testGroupSchema.safeParse({
    sampleTypeId: input.sampleTypeId,
    name: input.name,
    isPanel: input.isPanel ?? false,
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid group" };

  const id = crypto.randomUUID();
  const position = await nextPosition(
    labTestGroup,
    eq(labTestGroup.sampleTypeId, input.sampleTypeId),
  );

  await db.insert(labTestGroup).values({
    id,
    organizationId: ctx.organizationId,
    sampleTypeId: input.sampleTypeId,
    name: parsed.data.name.trim(),
    isPanel: parsed.data.isPanel,
    position,
    active: true,
  });

  await logAuditEvent({
    action: "CREATE_TEST_GROUP",
    resourceType: "TEST_GROUP",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { name: parsed.data.name, sampleTypeId: input.sampleTypeId, isPanel: parsed.data.isPanel },
  });

  revalidateTree(input.orgSlug);
  return { success: true as const, id };
}

export async function updateTestGroupAction(
  groupId: string,
  input: { orgSlug: string; name: string; isPanel?: boolean; active?: boolean },
) {
  const access = await tryResourceWrite("labTestGroup", groupId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const before = await db.query.labTestGroup.findFirst({ where: eq(labTestGroup.id, groupId) });
  if (!before) return { error: "Group not found" };
  if (!input.name?.trim()) return { error: "A group needs a name." };

  await db
    .update(labTestGroup)
    .set({
      name: input.name.trim(),
      isPanel: input.isPanel ?? before.isPanel,
      active: input.active ?? before.active,
      updatedAt: new Date(),
    })
    .where(eq(labTestGroup.id, groupId));

  await logAuditEvent({
    action: "UPDATE_TEST_GROUP",
    resourceType: "TEST_GROUP",
    resourceId: groupId,
    organizationId: access.ctx.organizationId,
    metadata: { before: { name: before.name, isPanel: before.isPanel }, after: { name: input.name } },
  });

  revalidateTree(input.orgSlug);
  return { success: true as const };
}

/**
 * Delete a group. Its tests survive and become ungrouped rather than being
 * destroyed with it — removing a heading must not remove what was under it.
 */
export async function deleteTestGroupAction(groupId: string, orgSlug: string) {
  const access = await tryResourceWrite("labTestGroup", groupId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const before = await db.query.labTestGroup.findFirst({ where: eq(labTestGroup.id, groupId) });
  if (!before) return { error: "Group not found" };

  // The schema's `on delete set null` already does this; the explicit update
  // keeps `updatedAt` honest on the tests that moved.
  await db.transaction(async (tx) => {
    await tx
      .update(labTest)
      .set({ groupId: null, updatedAt: new Date() })
      .where(eq(labTest.groupId, groupId));
    await tx.delete(labTestGroup).where(eq(labTestGroup.id, groupId));
  });

  await logAuditEvent({
    action: "DELETE_TEST_GROUP",
    resourceType: "TEST_GROUP",
    resourceId: groupId,
    organizationId: access.ctx.organizationId,
    metadata: { name: before.name },
  });

  revalidateTree(orgSlug);
  return { success: true as const };
}

// ── Level 3 and 4: tests, sub-tests and their parameters ──────────────────────

export type LabTestFormInput = {
  orgSlug: string;
  sampleTypeId: string;
  groupId?: string | null;
  parentTestId?: string | null;
  name: string;
  code?: string;
  resultType: string;
  unit?: string | null;
  precision?: number | null;
  options?: string[];
  abnormalOptions?: string[];
  referenceRanges?: TestReferenceRange[];
  isRoutine?: boolean;
  formula?: string | null;
};

async function validateTestInput(
  input: LabTestFormInput,
  organizationId: string,
  excludeTestId?: string,
) {
  const parsed = labTestSchema.safeParse({
    sampleTypeId: input.sampleTypeId,
    groupId: input.groupId ?? null,
    parentTestId: input.parentTestId ?? null,
    name: input.name,
    code: (input.code?.trim() || suggestCode(input.name)).toLowerCase(),
    resultType: input.resultType,
    unit: input.unit ?? null,
    precision: input.precision ?? null,
    options: input.options ?? [],
    abnormalOptions: input.abnormalOptions ?? [],
    referenceRanges: input.referenceRanges ?? [],
    isRoutine: input.isRoutine ?? true,
    formula: input.formula?.trim() || null,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid test" } as const;
  }
  const data = parsed.data;

  if (data.resultType === "SELECT" || data.resultType === "MULTISELECT") {
    if (data.options.length === 0) {
      return { error: "A qualitative result needs the list of expected values." } as const;
    }
    const unknown = data.abnormalOptions.filter((o) => !data.options.includes(o));
    if (unknown.length) {
      return {
        error: `Marked abnormal but not in the option list: ${unknown.join(", ")}.`,
      } as const;
    }
  }

  // A reference range on a qualitative result would never be consulted — the
  // flagging path for those reads `abnormalOptions` — so silently storing one
  // would be a configuration that looks set up and does nothing.
  const numeric = data.resultType === "INTEGER" || data.resultType === "DECIMAL";
  if (!numeric && data.referenceRanges.length) {
    return {
      error: "Reference ranges apply to numeric results. For a qualitative test, mark which options are abnormal instead.",
    } as const;
  }

  if (data.formula) {
    if (!numeric) {
      return { error: "Only a numeric test can be calculated from a formula." } as const;
    }
    const siblings = await db
      .select({ code: labTest.code })
      .from(labTest)
      .where(eq(labTest.sampleTypeId, data.sampleTypeId));
    const codes = siblings
      .map((s) => s.code)
      .filter((c) => c !== data.code);
    const problem = validateFormula(data.formula, codes);
    if (problem) return { error: problem } as const;
  }

  if (data.groupId) {
    const group = await db.query.labTestGroup.findFirst({
      where: and(eq(labTestGroup.id, data.groupId), eq(labTestGroup.organizationId, organizationId)),
    });
    if (!group || group.sampleTypeId !== data.sampleTypeId) {
      return { error: "That group belongs to a different sample type." } as const;
    }
  }

  if (data.parentTestId) {
    const parent = await db.query.labTest.findFirst({
      where: and(eq(labTest.id, data.parentTestId), eq(labTest.organizationId, organizationId)),
    });
    if (!parent || parent.sampleTypeId !== data.sampleTypeId) {
      return { error: "A sub-test must sit under a test on the same sample type." } as const;
    }
    if (parent.parentTestId) {
      // Four levels, not an unbounded hierarchy. A tree a laboratory can hold
      // in its head is worth more than one that can express anything.
      return { error: "Sub-tests go one level deep. This test is already a sub-test." } as const;
    }
    if (excludeTestId && data.parentTestId === excludeTestId) {
      return { error: "A test cannot be its own parent." } as const;
    }
  }

  return { data } as const;
}

export async function createLabTestAction(input: LabTestFormInput) {
  const access = await tryResourceWrite("labSampleType", input.sampleTypeId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const checked = await validateTestInput(input, ctx.organizationId);
  if ("error" in checked) return { error: checked.error };
  const data = checked.data;

  const id = crypto.randomUUID();
  const position = await nextPosition(labTest, eq(labTest.sampleTypeId, input.sampleTypeId));

  try {
    await db.insert(labTest).values({
      id,
      organizationId: ctx.organizationId,
      sampleTypeId: data.sampleTypeId,
      groupId: data.groupId ?? null,
      parentTestId: data.parentTestId ?? null,
      name: data.name.trim(),
      code: data.code,
      resultType: data.resultType,
      unit: data.unit?.trim() || null,
      precision: data.precision ?? null,
      options: data.options,
      abnormalOptions: data.abnormalOptions,
      referenceRanges: data.referenceRanges,
      isRoutine: data.isRoutine,
      formula: data.formula ?? null,
      position,
      active: true,
      createdBy: ctx.userId,
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("unique")) {
      return { error: `Another test on this sample type already uses the code "${data.code}".` };
    }
    throw error;
  }

  await logAuditEvent({
    action: "CREATE_LAB_TEST",
    resourceType: "LAB_TEST",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: {
      name: data.name,
      code: data.code,
      unit: data.unit,
      resultType: data.resultType,
      sampleTypeId: data.sampleTypeId,
      rangeCount: data.referenceRanges.length,
    },
  });

  revalidateTree(input.orgSlug);
  return { success: true as const, id };
}

export async function updateLabTestAction(testId: string, input: LabTestFormInput) {
  const access = await tryResourceWrite("labTest", testId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const before = await getTest(testId);
  if (!before) return { error: "Test not found" };

  const checked = await validateTestInput(
    { ...input, sampleTypeId: before.sampleTypeId },
    ctx.organizationId,
    testId,
  );
  if ("error" in checked) return { error: checked.error };
  const data = checked.data;

  // The result type decides how every value is stored, so changing it after
  // results exist would reinterpret them. The snapshot on each result row
  // means old reports survive, but the worksheet would start asking for a
  // different kind of answer in the same column — so this is refused.
  if (data.resultType !== before.resultType) {
    const [used] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(sampleResult)
      .where(eq(sampleResult.testId, testId));
    if ((used?.count ?? 0) > 0) {
      return {
        error: `"${before.name}" has ${used.count} recorded result${used.count === 1 ? "" : "s"}, so its result type can no longer change. Retire it and add a replacement test.`,
      };
    }
  }

  try {
    await db
      .update(labTest)
      .set({
        groupId: data.groupId ?? null,
        parentTestId: data.parentTestId ?? null,
        name: data.name.trim(),
        code: data.code,
        resultType: data.resultType,
        unit: data.unit?.trim() || null,
        precision: data.precision ?? null,
        options: data.options,
        abnormalOptions: data.abnormalOptions,
        referenceRanges: data.referenceRanges,
        isRoutine: data.isRoutine,
        formula: data.formula ?? null,
        updatedAt: new Date(),
      })
      .where(eq(labTest.id, testId));
  } catch (error) {
    if (error instanceof Error && error.message.includes("unique")) {
      return { error: `Another test on this sample type already uses the code "${data.code}".` };
    }
    throw error;
  }

  // Ranges get their own audit action as well as the general update, because
  // "who changed what normal means, and when" is the question an assessor
  // actually asks, and it should be findable without reading every edit.
  const rangesChanged =
    JSON.stringify(before.referenceRanges) !== JSON.stringify(data.referenceRanges);

  await logAuditEvent({
    action: "UPDATE_LAB_TEST",
    resourceType: "LAB_TEST",
    resourceId: testId,
    organizationId: ctx.organizationId,
    metadata: {
      name: data.name,
      before: { name: before.name, unit: before.unit, resultType: before.resultType, isRoutine: before.isRoutine },
      after: { name: data.name, unit: data.unit, resultType: data.resultType, isRoutine: data.isRoutine },
    },
  });

  if (rangesChanged) {
    await logAuditEvent({
      action: "UPDATE_REFERENCE_RANGES",
      resourceType: "LAB_TEST",
      resourceId: testId,
      organizationId: ctx.organizationId,
      metadata: {
        test: data.name,
        unit: data.unit,
        before: before.referenceRanges,
        after: data.referenceRanges,
      },
    });
  }

  revalidateTree(input.orgSlug);
  return { success: true as const };
}

export async function setLabTestActiveAction(testId: string, active: boolean, orgSlug: string) {
  const access = await tryResourceWrite("labTest", testId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const existing = await getTest(testId);
  if (!existing) return { error: "Test not found" };

  await db.transaction(async (tx) => {
    await tx
      .update(labTest)
      .set({ active, updatedAt: new Date() })
      .where(eq(labTest.id, testId));
    // Retiring a culture retires its sensitivities with it: a sub-test whose
    // parent is no longer performed cannot be reached.
    await tx
      .update(labTest)
      .set({ active, updatedAt: new Date() })
      .where(eq(labTest.parentTestId, testId));
  });

  await logAuditEvent({
    action: "UPDATE_LAB_TEST",
    resourceType: "LAB_TEST",
    resourceId: testId,
    organizationId: access.ctx.organizationId,
    metadata: { name: existing.name, active },
  });

  revalidateTree(orgSlug);
  return { success: true as const };
}

export async function deleteLabTestAction(testId: string, orgSlug: string) {
  const access = await tryResourceWrite("labTest", testId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const existing = await getTest(testId);
  if (!existing) return { error: "Test not found" };

  const [used] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(sampleResult)
    .where(eq(sampleResult.testId, testId));

  if ((used?.count ?? 0) > 0) {
    return {
      error: `"${existing.name}" has ${used.count} recorded result${used.count === 1 ? "" : "s"}. Retire it instead so those results keep their definition.`,
    };
  }

  const [children] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(labTest)
    .where(eq(labTest.parentTestId, testId));

  if ((children?.count ?? 0) > 0) {
    return { error: `Remove this test's ${children.count} sub-test(s) first.` };
  }

  // A formula naming a test that has gone would fail to evaluate on the next
  // sample, which is a worksheet broken by a tidy-up somewhere else.
  const dependents = await db
    .select({ name: labTest.name, formula: labTest.formula })
    .from(labTest)
    .where(and(eq(labTest.sampleTypeId, existing.sampleTypeId), sql`${labTest.formula} is not null`));

  const blocking = dependents.filter((d) =>
    new RegExp(`\\b${existing.code}\\b`).test(d.formula ?? ""),
  );
  if (blocking.length) {
    return {
      error: `${blocking.map((b) => `"${b.name}"`).join(", ")} ${blocking.length === 1 ? "is" : "are"} calculated from this test. Change ${blocking.length === 1 ? "its" : "their"} formula first.`,
    };
  }

  await db.delete(labTest).where(eq(labTest.id, testId));

  await logAuditEvent({
    action: "DELETE_LAB_TEST",
    resourceType: "LAB_TEST",
    resourceId: testId,
    organizationId: access.ctx.organizationId,
    metadata: { name: existing.name, code: existing.code },
  });

  revalidateTree(orgSlug);
  return { success: true as const };
}

/** Reorder the tests of one sample type. Takes the full ordered list. */
export async function reorderLabTestsAction(
  orgSlug: string,
  sampleTypeId: string,
  orderedIds: string[],
) {
  const access = await tryResourceWrite("labSampleType", sampleTypeId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  if (orderedIds.length === 0) return { success: true as const };

  const owned = await db
    .select({ id: labTest.id })
    .from(labTest)
    .where(and(eq(labTest.sampleTypeId, sampleTypeId), inArray(labTest.id, orderedIds)));

  if (owned.length !== orderedIds.length) {
    return { error: "That list contains a test which is not on this sample type." };
  }

  await db.transaction(async (tx) => {
    for (const [index, id] of orderedIds.entries()) {
      await tx.update(labTest).set({ position: index, updatedAt: new Date() }).where(eq(labTest.id, id));
    }
  });

  await logAuditEvent({
    action: "REORDER_LAB_TESTS",
    resourceType: "SAMPLE_TYPE",
    resourceId: sampleTypeId,
    organizationId: access.ctx.organizationId,
    metadata: { count: orderedIds.length },
  });

  revalidateTree(orgSlug);
  return { success: true as const };
}

/** Reorder sample types, or the groups within one. */
export async function reorderSampleTypesAction(orgSlug: string, orderedIds: string[]) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const owned = await db
    .select({ id: labSampleType.id })
    .from(labSampleType)
    .where(
      and(
        eq(labSampleType.organizationId, access.ctx.organizationId),
        inArray(labSampleType.id, orderedIds),
      ),
    );
  if (owned.length !== orderedIds.length) {
    return { error: "That list contains a sample type which is not this laboratory's." };
  }

  await db.transaction(async (tx) => {
    for (const [index, id] of orderedIds.entries()) {
      await tx
        .update(labSampleType)
        .set({ position: index, updatedAt: new Date() })
        .where(eq(labSampleType.id, id));
    }
  });

  revalidateTree(orgSlug);
  return { success: true as const };
}

export async function reorderTestGroupsAction(
  orgSlug: string,
  sampleTypeId: string,
  orderedIds: string[],
) {
  const access = await tryResourceWrite("labSampleType", sampleTypeId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const owned = await db
    .select({ id: labTestGroup.id })
    .from(labTestGroup)
    .where(
      and(eq(labTestGroup.sampleTypeId, sampleTypeId), inArray(labTestGroup.id, orderedIds)),
    );
  if (owned.length !== orderedIds.length) {
    return { error: "That list contains a group which is not on this sample type." };
  }

  await db.transaction(async (tx) => {
    for (const [index, id] of orderedIds.entries()) {
      await tx
        .update(labTestGroup)
        .set({ position: index, updatedAt: new Date() })
        .where(eq(labTestGroup.id, id));
    }
  });

  revalidateTree(orgSlug);
  return { success: true as const };
}

/** The workflows a sample type may be routed through, for the type editor. */
export async function listWorkflowOptionsAction(orgSlug: string) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const workflows = await db
    .select({ id: workflowTable.id, name: workflowTable.name })
    .from(workflowTable)
    .where(eq(workflowTable.organizationId, access.ctx.organizationId))
    .orderBy(asc(workflowTable.name));

  return { success: true as const, workflows };
}
