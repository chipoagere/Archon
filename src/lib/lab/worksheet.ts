/**
 * Assembling a worksheet from the decision tree.
 *
 * This is the module the specification's key requirement rests on: *the
 * workflow page is not hard-coded*. A sample's test entry page is a projection
 * of its sample type's tests, computed here from rows the administrator wrote,
 * so a test added to "Blood" under Settings appears on every blood worksheet
 * on the next render with no deployment and no migration.
 *
 * Pure, and shared by the server page and the client form so that what gets
 * rendered and what gets saved cannot drift apart.
 */

import type {
  LabFieldDefinition,
  LabSampleType,
  LabTest,
  LabTestGroup,
  SampleResult,
} from "@/src/lib/db/schema";

/**
 * Where a sample records which selectable tests were requested for it.
 *
 * Lives inside the existing `sample.metadata` jsonb alongside the lab-defined
 * field values, under a key that cannot collide with them: field values are
 * keyed by a field's UUID, and this is not one.
 */
export const REQUESTED_TESTS_KEY = "__requestedTestIds";

/** The requested test ids on a sample, or an empty list for an older record. */
export function requestedTestIds(metadata: Record<string, unknown> | null): string[] {
  const raw = metadata?.[REQUESTED_TESTS_KEY];
  return Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : [];
}

/** The lab-defined field values on a sample, with the reserved keys removed. */
export function sampleFieldValues(
  metadata: Record<string, unknown> | null,
): Record<string, unknown> {
  if (!metadata) return {};
  const { [REQUESTED_TESTS_KEY]: _requested, ...rest } = metadata;
  return rest;
}

export type WorksheetTest = {
  test: LabTest;
  /** The result already recorded, if any. */
  result: SampleResult | null;
  /** Sub-tests — a sensitivity panel under its culture. */
  children: WorksheetTest[];
  /**
   * True when this test is only asked because the request ticked it, as
   * opposed to being routine for the type. Shown on the worksheet so a
   * technologist can see what was specifically asked for.
   */
  requested: boolean;
};

export type WorksheetSection = {
  /** Null for tests the admin left ungrouped. */
  group: LabTestGroup | null;
  tests: WorksheetTest[];
};

export type Worksheet = {
  sampleType: LabSampleType;
  sections: WorksheetSection[];
  /** The extra intake fields this sample type asks for. */
  fields: LabFieldDefinition[];
  /** Every test on the sheet, flattened — for counting and for formulas. */
  allTests: LabTest[];
  totalTests: number;
  completedTests: number;
};

export type BuildWorksheetInput = {
  sampleType: LabSampleType;
  groups: LabTestGroup[];
  tests: LabTest[];
  fields: LabFieldDefinition[];
  results: SampleResult[];
  /** From `requestedTestIds(sample.metadata)`. */
  requested: string[];
};

/**
 * Which tests belong on this sample's sheet.
 *
 * A routine test is always on it. A selectable one is on it when the request
 * ticked it — or when a result has already been entered for it, which matters:
 * a test deselected after somebody resulted it must not vanish and take the
 * result off the report with it.
 */
function isOnSheet(test: LabTest, requested: Set<string>, resultsByTestId: Map<string, SampleResult>): boolean {
  if (test.isRoutine) return true;
  if (requested.has(test.id)) return true;
  return resultsByTestId.has(test.id);
}

export function buildWorksheet({
  sampleType,
  groups,
  tests,
  fields,
  results,
  requested,
}: BuildWorksheetInput): Worksheet {
  const requestedSet = new Set(requested);
  const resultsByTestId = new Map<string, SampleResult>();
  const resultsByCode = new Map<string, SampleResult>();
  for (const result of results) {
    if (result.testId) resultsByTestId.set(result.testId, result);
    resultsByCode.set(result.testCode, result);
  }

  const resultFor = (test: LabTest): SampleResult | null =>
    resultsByTestId.get(test.id) ?? resultsByCode.get(test.code) ?? null;

  const included = tests.filter((t) => t.active && isOnSheet(t, requestedSet, resultsByTestId));
  const byParent = new Map<string, LabTest[]>();
  const roots: LabTest[] = [];

  for (const test of included) {
    if (test.parentTestId) {
      const siblings = byParent.get(test.parentTestId) ?? [];
      siblings.push(test);
      byParent.set(test.parentTestId, siblings);
    } else {
      roots.push(test);
    }
  }

  const toNode = (test: LabTest): WorksheetTest => ({
    test,
    result: resultFor(test),
    requested: !test.isRoutine,
    children: (byParent.get(test.id) ?? [])
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name))
      .map(toNode),
  });

  const activeGroups = groups
    .filter((g) => g.active)
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));

  const sections: WorksheetSection[] = [];

  for (const group of activeGroups) {
    const groupTests = roots
      .filter((t) => t.groupId === group.id)
      .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
    if (groupTests.length === 0) continue;
    sections.push({ group, tests: groupTests.map(toNode) });
  }

  // Ungrouped tests come last under no heading, rather than under an invented
  // "Other": a laboratory that has not adopted groups should see a plain list,
  // not a list with one spurious heading above it.
  const ungrouped = roots
    .filter((t) => !t.groupId || !activeGroups.some((g) => g.id === t.groupId))
    .sort((a, b) => a.position - b.position || a.name.localeCompare(b.name));
  if (ungrouped.length) {
    sections.push({ group: null, tests: ungrouped.map(toNode) });
  }

  const allTests = flattenTests(sections);
  const completedTests = allTests.filter((t) => hasValue(resultFor(t))).length;

  return {
    sampleType,
    sections,
    fields: fields.filter((f) => f.active),
    allTests,
    totalTests: allTests.length,
    completedTests,
  };
}

export function flattenTests(sections: WorksheetSection[]): LabTest[] {
  const out: LabTest[] = [];
  const walk = (nodes: WorksheetTest[]) => {
    for (const node of nodes) {
      out.push(node.test);
      walk(node.children);
    }
  };
  for (const section of sections) walk(section.tests);
  return out;
}

/** Whether a result row actually carries an answer. */
export function hasValue(result: SampleResult | null): boolean {
  if (!result) return false;
  if (result.valueNumeric !== null) return true;
  if (result.valueText !== null && result.valueText !== "") return true;
  if (result.valueOptions.length > 0) return true;
  return false;
}

/** The stored value of a result, in the shape its type uses. */
export function resultValue(result: SampleResult | null): unknown {
  if (!result) return null;
  switch (result.resultType) {
    case "INTEGER":
    case "DECIMAL":
      return result.valueNumeric;
    case "MULTISELECT":
      return result.valueOptions;
    case "CHECKBOX":
      return result.valueText === "Yes" ? true : result.valueText === "No" ? false : null;
    default:
      return result.valueText;
  }
}

/** How a result reads on screen or on a report, with its unit. */
export function formatResultValue(result: SampleResult): string {
  if (result.valueNumeric !== null) {
    const precision = result.resultType === "INTEGER" ? 0 : undefined;
    return precision === 0 ? String(Math.round(result.valueNumeric)) : String(result.valueNumeric);
  }
  if (result.valueOptions.length) return result.valueOptions.join(", ");
  if (result.valueText) return result.valueText;
  return "—";
}

/**
 * Expand the panels a request ticked into the individual tests they contain.
 *
 * A ward asks for "FBC", not for haemoglobin, white cells and platelets one by
 * one — so the request form offers the panel and this turns it into the set of
 * tests the worksheet will carry.
 */
export function expandPanels(
  tests: LabTest[],
  panelIds: string[],
  testIds: string[],
): string[] {
  const chosen = new Set(testIds);
  const panels = new Set(panelIds);
  for (const test of tests) {
    if (test.groupId && panels.has(test.groupId)) chosen.add(test.id);
  }
  return [...chosen];
}
