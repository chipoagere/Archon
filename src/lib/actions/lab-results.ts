"use server";

/**
 * Result entry against the sample type's tests, with units, reference ranges
 * and automated flagging.
 *
 * Two rules decide what this module is worth:
 *
 *   1. **The system decides the flag, never the operator.** Nothing in the
 *      payload can set a flag. The value is judged server-side against the
 *      range that applies to *this* patient, chosen from the test's stratified
 *      list using their sex and age. An analyst can enter an inconvenient
 *      number; they cannot enter a convenient interpretation of it.
 *   2. **The unit and the range are snapshotted onto the result.** A
 *      laboratory that retunes a range next year must not change what last
 *      year's report said. The live definition governs new entries; the
 *      snapshot is what was reported.
 */

import { revalidatePath } from "next/cache";
import { and, eq, inArray, or, isNull } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  labTest,
  labTestGroup,
  organization,
  sample as sampleTable,
  sampleResult,
  sampleCorrectionRequest,
  type LabTest,
  type ResultFlag,
} from "@/src/lib/db/schema";
import { isResearchScoped, tryResourceWrite, type OrgContext } from "@/src/lib/auth/access";
import { saveResultsSchema } from "@/src/lib/validations/lab";
import { coerceFieldValue } from "@/src/lib/lab/field-types";
import { flagResult, ageInDays, ageInYears, isCritical } from "@/src/lib/lab/reference-range";
import { buildFormulaScope, evaluateFormula } from "@/src/lib/lab/calculated";
import { getPatientForSample } from "@/src/lib/db/queries/patients";
import { getSampleResults } from "@/src/lib/db/queries/lab-results";
import { logAuditEvent } from "./audit";
import { fireWebhookEvent } from "@/src/lib/webhooks/dispatch";
import { snapshotInstrument, type InstrumentSnapshot } from "@/src/lib/lab/instrument-attribution";
import { checkIqcGateForResult } from "./iqc";

function guardClinical(ctx: OrgContext): string | null {
  return isResearchScoped(ctx)
    ? "Patient results are part of the laboratory's own record."
    : null;
}

/** Split a coerced value into the three value columns its type uses. */
function toValueColumns(test: LabTest, value: unknown) {
  if (value === null || value === undefined || value === "") {
    return { valueNumeric: null, valueText: null, valueOptions: [] as string[] };
  }
  switch (test.resultType) {
    case "INTEGER":
    case "DECIMAL":
      return { valueNumeric: Number(value), valueText: null, valueOptions: [] as string[] };
    case "MULTISELECT":
      return {
        valueNumeric: null,
        valueText: null,
        valueOptions: Array.isArray(value) ? value.map(String) : [String(value)],
      };
    case "CHECKBOX":
      return { valueNumeric: null, valueText: value ? "Yes" : "No", valueOptions: [] as string[] };
    default:
      return { valueNumeric: null, valueText: String(value), valueOptions: [] as string[] };
  }
}

export type ResultEntryInput = {
  testId: string;
  value: unknown;
  comment?: string | null;
  /** The instrument that produced this value — see `labTest.requiresInstrument`. */
  instrumentId?: string | null;
};

/**
 * Record a batch of results for one sample.
 *
 * Batched rather than per-field because a worksheet is filled in as a sheet and
 * because calculated tests depend on their siblings: eGFR cannot be computed
 * until creatinine has landed, so the formulas are evaluated once at the end of
 * the batch over the sample's complete set of values rather than against a
 * half-saved state.
 */
export async function saveResultsAction(input: {
  orgSlug: string;
  sampleId: string;
  entries: ResultEntryInput[];
}) {
  const access = await tryResourceWrite("sample", input.sampleId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const parsed = saveResultsSchema.safeParse({
    sampleId: input.sampleId,
    entries: input.entries.map((e) => ({
      testId: e.testId,
      value: e.value,
      comment: e.comment ?? null,
      instrumentId: e.instrumentId ?? null,
    })),
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid results" };
  }

  const sample = await db.query.sample.findFirst({ where: eq(sampleTable.id, input.sampleId) });
  if (!sample) return { error: "Sample not found" };

  if (sample.status === "REJECTED") {
    return {
      error: "This sample was rejected at the quality gate. Results cannot be entered against it.",
    };
  }
  if (!sample.sampleTypeId) {
    return {
      error: "This sample has no sample type, so it has no test list. Results are entered on its workflow stages instead.",
    };
  }

  const testIds = [...new Set(parsed.data.entries.map((e) => e.testId))];
  const tests = testIds.length
    ? await db
        .select()
        .from(labTest)
        .where(and(eq(labTest.sampleTypeId, sample.sampleTypeId), inArray(labTest.id, testIds)))
    : [];

  if (tests.length !== testIds.length) {
    return { error: "One of those tests does not belong to this sample's sample type." };
  }

  const calculatedSubmitted = tests.filter((t) => t.formula);
  if (calculatedSubmitted.length) {
    return {
      error: `${calculatedSubmitted.map((t) => t.name).join(", ")} ${calculatedSubmitted.length === 1 ? "is" : "are"} calculated and cannot be entered by hand.`,
    };
  }

  const testById = new Map(tests.map((t) => [t.id, t]));
  const groups = await db
    .select({ id: labTestGroup.id, name: labTestGroup.name })
    .from(labTestGroup)
    .where(eq(labTestGroup.sampleTypeId, sample.sampleTypeId));
  const groupNameById = new Map(groups.map((g) => [g.id, g.name]));

  const patient = await getPatientForSample(input.sampleId);
  const patientForRange = patient ? { sex: patient.sex, dateOfBirth: patient.dateOfBirth } : null;
  // Age at collection, not age today — a neonatal range must be chosen by how
  // old the patient was when the specimen was taken.
  const judgedAt = sample.collectedAt ?? sample.createdAt;

  const written: {
    testCode: string;
    testName: string;
    flag: ResultFlag;
    unit: string | null;
    value: unknown;
    instrumentWarning?: string;
  }[] = [];

  // Fetched once per batch, only if at least one entry actually names an
  // instrument — most result batches touch no instrument-attributed test.
  const needsOrgSetting = parsed.data.entries.some((e) => e.instrumentId);
  const orgRow = needsOrgSetting
    ? (
        await db
          .select({ blockOnInstrumentIssue: organization.blockOnInstrumentIssue })
          .from(organization)
          .where(eq(organization.id, ctx.organizationId))
          .limit(1)
      )[0]
    : undefined;

  for (const entry of parsed.data.entries) {
    const test = testById.get(entry.testId)!;

    let instrument: InstrumentSnapshot | null = null;
    let instrumentWarning: string | undefined;
    if (entry.instrumentId) {
      instrument = await snapshotInstrument(ctx.organizationId, entry.instrumentId);
      if (!instrument) {
        return { error: "The selected instrument was not found in this laboratory's equipment register." };
      }
      if (instrument.calibrationOverdue || instrument.checkOverdue) {
        const issue = [
          instrument.calibrationOverdue ? "calibration is overdue" : null,
          instrument.checkOverdue ? "its daily check is overdue" : null,
        ]
          .filter(Boolean)
          .join(" and ");
        if (orgRow?.blockOnInstrumentIssue) {
          return {
            error: `${test.name}: ${instrument.instrumentName}'s ${issue}. Results cannot be entered against it while this laboratory blocks on instrument issues.`,
          };
        }
        instrumentWarning = `${instrument.instrumentName}'s ${issue} at the time this result was recorded.`;
      }

      // The IQC release gate only applies where a result names both an
      // analyte (this test) and an instrument — a result with no instrument
      // has nothing for the gate to look up, so it is silently skipped
      // rather than blocking/warning on an analyte+instrument combination
      // that was never named. See docs/WHAT_ARCHON_COVERS.md.
      const gateCheck = await checkIqcGateForResult(ctx.organizationId, test.id, entry.instrumentId);
      if (!gateCheck.ok) {
        return { error: `${test.name}: ${gateCheck.message}` };
      }
      if (gateCheck.message) {
        instrumentWarning = instrumentWarning ? `${instrumentWarning} ${gateCheck.message}` : gateCheck.message;
      }
    }

    const coerced = coerceFieldValue(
      {
        id: test.id,
        label: test.name,
        fieldType: test.resultType,
        config: {
          options: test.options,
          precision: test.precision ?? undefined,
        },
        required: false,
      },
      entry.value,
    );

    if (
      (test.resultType === "SELECT" || test.resultType === "MULTISELECT") &&
      coerced !== null
    ) {
      const chosen = Array.isArray(coerced) ? coerced.map(String) : [String(coerced)];
      const unknown = chosen.filter((c) => !test.options.includes(c));
      if (unknown.length) {
        return { error: `${test.name}: "${unknown[0]}" is not one of the expected values.` };
      }
    }

    const outcome = flagResult(test, coerced, patientForRange, judgedAt);
    const columns = toValueColumns(test, coerced);

    await upsertResult({
      organizationId: ctx.organizationId,
      sampleId: input.sampleId,
      test,
      groupName: test.groupId ? groupNameById.get(test.groupId) ?? null : null,
      columns,
      outcome,
      comment: entry.comment ?? null,
      calculated: false,
      userId: ctx.userId,
      instrument,
    });

    written.push({
      testCode: test.code,
      testName: test.name,
      flag: outcome.flag,
      unit: test.unit,
      value: coerced,
      instrumentWarning,
    });
  }

  // Recompute every calculated test on the sample now that the batch has
  // landed. Done after rather than during, because a formula over creatinine
  // and age must see the creatinine that was just entered.
  const recalculated = await recomputeCalculatedResults({
    organizationId: ctx.organizationId,
    sampleId: input.sampleId,
    sampleTypeId: sample.sampleTypeId,
    groupNameById,
    patient: patientForRange,
    patientAge: patient
      ? {
          sex: patient.sex,
          ageYears: ageInYears(patient.dateOfBirth, judgedAt),
          ageDays: ageInDays(patient.dateOfBirth, judgedAt),
        }
      : null,
    judgedAt,
    userId: ctx.userId,
  });

  await logAuditEvent({
    action: "ENTER_RESULTS",
    resourceType: "SAMPLE",
    resourceId: input.sampleId,
    organizationId: ctx.organizationId,
    metadata: {
      externalId: sample.externalId,
      results: written.map((w) => ({ test: w.testName, flag: w.flag, unit: w.unit })),
      calculated: recalculated.map((r) => ({ test: r.testName, flag: r.flag })),
    },
  });

  // A panic value is its own event in the trail, because "when was the ward
  // told" is asked about critical results and about nothing else.
  const criticals = [...written, ...recalculated].filter((w) => isCritical(w.flag));
  for (const critical of criticals) {
    await logAuditEvent({
      action: "CRITICAL_RESULT",
      resourceType: "SAMPLE",
      resourceId: input.sampleId,
      organizationId: ctx.organizationId,
      metadata: {
        externalId: sample.externalId,
        test: critical.testName,
        flag: critical.flag,
        unit: critical.unit,
      },
    });
    await fireWebhookEvent(ctx.organizationId, "sample.updated", {
      sampleId: input.sampleId,
      externalId: sample.externalId,
      criticalResult: { test: critical.testName, flag: critical.flag },
    });
  }

  // A verifier's "request correction" is closed by the ordinary act of
  // resaving the result — not a separate "resubmit" button the enterer has
  // to go find. A request against the whole report (testCode null) or
  // against one of the tests just written resolves; a request against a
  // test this batch did not touch is left pending.
  const writtenCodes = written.map((w) => w.testCode);
  const pending = await db
    .select()
    .from(sampleCorrectionRequest)
    .where(
      and(
        eq(sampleCorrectionRequest.sampleId, input.sampleId),
        eq(sampleCorrectionRequest.status, "PENDING"),
        or(isNull(sampleCorrectionRequest.testCode), inArray(sampleCorrectionRequest.testCode, writtenCodes)),
      ),
    );

  for (const request of pending) {
    await db
      .update(sampleCorrectionRequest)
      .set({ status: "RESOLVED", resolvedBy: ctx.userId, resolvedAt: new Date() })
      .where(eq(sampleCorrectionRequest.id, request.id));

    await logAuditEvent({
      action: "RESOLVE_RESULT_CORRECTION",
      resourceType: "SAMPLE",
      resourceId: input.sampleId,
      organizationId: ctx.organizationId,
      metadata: { externalId: sample.externalId, testCode: request.testCode, note: request.note },
    });
  }

  revalidatePath(`/${input.orgSlug}/clinical/samples/${input.sampleId}`, "page");
  revalidatePath(`/${input.orgSlug}/clinical`, "page");

  return {
    success: true as const,
    saved: written.length,
    calculated: recalculated.length,
    criticals: criticals.map((c) => ({ test: c.testName, flag: c.flag })),
    resolvedCorrections: pending.length,
  };
}

/**
 * "Correct and escalate" — the verifier noticed an error while reviewing and
 * fixes it themselves, rather than sending it back. Writes through the same
 * `saveResultsAction` every other result edit uses (one upsert path, one
 * flagging rule), then layers on the audit trail entry and mandatory reason
 * this path needs that a routine entry does not.
 *
 * This does not need to separately enforce "a different person must
 * verify": once this call lands, `enteredBy` on the corrected row names this
 * user, which is exactly what `testPerformerIds` in `sample-reports.ts`
 * checks — so this corrector is excluded from verifying their own fix the
 * same way any other performer is. See the module comment there.
 */
export async function correctAndEscalateResultAction(input: {
  orgSlug: string;
  sampleId: string;
  testId: string;
  value: unknown;
  reason: string;
  instrumentId?: string | null;
}) {
  const reason = input.reason.trim();
  if (!reason) {
    return { error: "Explain what was wrong and what you changed — this is what the second verifier will read." };
  }

  const result = await saveResultsAction({
    orgSlug: input.orgSlug,
    sampleId: input.sampleId,
    entries: [{ testId: input.testId, value: input.value, comment: reason, instrumentId: input.instrumentId }],
  });
  if (!("success" in result) || !result.success) return result;

  const access = await tryResourceWrite("sample", input.sampleId, input.orgSlug);
  if (access.ok) {
    const test = await db.query.labTest.findFirst({ where: eq(labTest.id, input.testId) });
    await logAuditEvent({
      action: "CORRECT_AND_ESCALATE_RESULT",
      resourceType: "SAMPLE",
      resourceId: input.sampleId,
      organizationId: access.ctx.organizationId,
      metadata: { testName: test?.name, reason },
    });
  }

  return result;
}

type UpsertResultArgs = {
  organizationId: string;
  sampleId: string;
  test: LabTest;
  groupName: string | null;
  columns: { valueNumeric: number | null; valueText: string | null; valueOptions: string[] };
  outcome: ReturnType<typeof flagResult>;
  comment: string | null;
  calculated: boolean;
  userId: string;
  /** Null for a calculated result, or a measured one with no instrument named. */
  instrument?: InstrumentSnapshot | null;
};

/**
 * Write one result, replacing any earlier value for the same test.
 *
 * Keyed on `(sampleId, testCode)` rather than `(sampleId, testId)`: the code is
 * what the snapshot carries and what survives a definition being replaced, so
 * it is the identity a result actually has.
 */
async function upsertResult(args: UpsertResultArgs) {
  const { test, outcome, columns } = args;

  await db
    .insert(sampleResult)
    .values({
      id: crypto.randomUUID(),
      organizationId: args.organizationId,
      sampleId: args.sampleId,
      testId: test.id,
      testCode: test.code,
      testName: test.name,
      groupName: args.groupName,
      unit: test.unit,
      resultType: test.resultType,
      valueNumeric: columns.valueNumeric,
      valueText: columns.valueText,
      valueOptions: columns.valueOptions,
      flag: outcome.flag,
      rangeLow: outcome.range?.low ?? null,
      rangeHigh: outcome.range?.high ?? null,
      rangeCriticalLow: outcome.range?.criticalLow ?? null,
      rangeCriticalHigh: outcome.range?.criticalHigh ?? null,
      rangeLabel: outcome.rangeLabel,
      calculated: args.calculated,
      comment: args.comment,
      enteredBy: args.userId,
      enteredAt: new Date(),
      updatedAt: new Date(),
      instrumentId: args.instrument?.instrumentId ?? null,
      instrumentName: args.instrument?.instrumentName ?? null,
      instrumentSerialNumber: args.instrument?.instrumentSerialNumber ?? null,
      instrumentCalibrationOverdue: args.instrument?.calibrationOverdue ?? null,
      instrumentCheckOverdue: args.instrument?.checkOverdue ?? null,
    })
    .onConflictDoUpdate({
      target: [sampleResult.sampleId, sampleResult.testCode],
      set: {
        testId: test.id,
        testName: test.name,
        groupName: args.groupName,
        unit: test.unit,
        resultType: test.resultType,
        valueNumeric: columns.valueNumeric,
        valueText: columns.valueText,
        valueOptions: columns.valueOptions,
        flag: outcome.flag,
        rangeLow: outcome.range?.low ?? null,
        rangeHigh: outcome.range?.high ?? null,
        rangeCriticalLow: outcome.range?.criticalLow ?? null,
        rangeCriticalHigh: outcome.range?.criticalHigh ?? null,
        rangeLabel: outcome.rangeLabel,
        calculated: args.calculated,
        comment: args.comment,
        enteredBy: args.userId,
        updatedAt: new Date(),
        instrumentId: args.instrument?.instrumentId ?? null,
        instrumentName: args.instrument?.instrumentName ?? null,
        instrumentSerialNumber: args.instrument?.instrumentSerialNumber ?? null,
        instrumentCalibrationOverdue: args.instrument?.calibrationOverdue ?? null,
        instrumentCheckOverdue: args.instrument?.checkOverdue ?? null,
      },
    });
}

/**
 * Evaluate every calculated test on a sample against its current results.
 *
 * A formula whose inputs are not all present yet is skipped rather than stored
 * as an error: the eGFR simply is not there until the creatinine is, which is
 * the honest state and also what a technologist expects to see.
 */
async function recomputeCalculatedResults(args: {
  organizationId: string;
  sampleId: string;
  sampleTypeId: string;
  groupNameById: Map<string, string>;
  patient: { sex: string; dateOfBirth: string | Date | null } | null;
  patientAge: { sex: string; ageYears: number | null; ageDays: number | null } | null;
  judgedAt: Date;
  userId: string;
}): Promise<{ testName: string; flag: ResultFlag; unit: string | null }[]> {
  const calculated = await db
    .select()
    .from(labTest)
    .where(and(eq(labTest.sampleTypeId, args.sampleTypeId), eq(labTest.active, true)));

  const withFormula = calculated.filter((t) => t.formula);
  if (withFormula.length === 0) return [];

  const current = await getSampleResults(args.sampleId);
  const scope = buildFormulaScope(
    current.map((r) => ({ testCode: r.testCode, valueNumeric: r.valueNumeric })),
    args.patientAge
      ? {
          sex: args.patientAge.sex,
          ageYears: args.patientAge.ageYears,
          ageDays: args.patientAge.ageDays,
        }
      : null,
  );

  const written: { testName: string; flag: ResultFlag; unit: string | null }[] = [];

  for (const test of withFormula) {
    const evaluated = evaluateFormula(test.formula!, scope);
    if (!evaluated.ok) continue;

    const value =
      test.precision === null || test.precision === undefined
        ? evaluated.value
        : Number(evaluated.value.toFixed(test.precision));

    const outcome = flagResult(
      test,
      value,
      args.patient ? { sex: args.patient.sex as never, dateOfBirth: args.patient.dateOfBirth } : null,
      args.judgedAt,
    );

    await upsertResult({
      organizationId: args.organizationId,
      sampleId: args.sampleId,
      test,
      groupName: test.groupId ? args.groupNameById.get(test.groupId) ?? null : null,
      columns: { valueNumeric: value, valueText: null, valueOptions: [] },
      outcome,
      comment: null,
      calculated: true,
      userId: args.userId,
    });

    written.push({ testName: test.name, flag: outcome.flag, unit: test.unit });
    // Later formulas may read this one, so it joins the scope immediately.
    scope[test.code] = value;
  }

  return written;
}

/**
 * Clear one result.
 *
 * Deletes the row rather than blanking it, because a result row with no value
 * and a flag of NOT_EVALUATED is indistinguishable on a report from a test
 * nobody has got to yet — and the two are different facts. The deletion is
 * audited.
 */
export async function clearResultAction(input: {
  orgSlug: string;
  sampleId: string;
  testId: string;
}) {
  const access = await tryResourceWrite("sample", input.sampleId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };

  const existing = await db.query.sampleResult.findFirst({
    where: and(
      eq(sampleResult.sampleId, input.sampleId),
      eq(sampleResult.testId, input.testId),
    ),
  });
  if (!existing) return { success: true as const };

  await db.delete(sampleResult).where(eq(sampleResult.id, existing.id));

  await logAuditEvent({
    action: "ENTER_RESULTS",
    resourceType: "SAMPLE_RESULT",
    resourceId: existing.id,
    organizationId: access.ctx.organizationId,
    metadata: { test: existing.testName, cleared: true, previousFlag: existing.flag },
  });

  revalidatePath(`/${input.orgSlug}/clinical/samples/${input.sampleId}`, "page");
  return { success: true as const };
}

/**
 * Re-judge every result on a sample against the current definitions.
 *
 * Deliberately a separate, explicit act rather than something that happens
 * when a range is edited. Re-flagging historical results silently would change
 * what reports say without anybody deciding to; doing it on request, audited,
 * is how a laboratory that has corrected a wrongly entered range puts the
 * affected samples right on purpose.
 */
export async function reevaluateSampleFlagsAction(input: {
  orgSlug: string;
  sampleId: string;
}) {
  const access = await tryResourceWrite("sample", input.sampleId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const sample = await db.query.sample.findFirst({ where: eq(sampleTable.id, input.sampleId) });
  if (!sample?.sampleTypeId) return { error: "This sample has no test list to re-judge against." };

  const [tests, results, patient] = await Promise.all([
    db.select().from(labTest).where(eq(labTest.sampleTypeId, sample.sampleTypeId)),
    getSampleResults(input.sampleId),
    getPatientForSample(input.sampleId),
  ]);

  const groups = await db
    .select({ id: labTestGroup.id, name: labTestGroup.name })
    .from(labTestGroup)
    .where(eq(labTestGroup.sampleTypeId, sample.sampleTypeId));
  const groupNameById = new Map(groups.map((g) => [g.id, g.name]));

  const patientForRange = patient ? { sex: patient.sex, dateOfBirth: patient.dateOfBirth } : null;
  const judgedAt = sample.collectedAt ?? sample.createdAt;
  const testByCode = new Map(tests.map((t) => [t.code, t]));

  let changed = 0;

  for (const result of results) {
    const test = testByCode.get(result.testCode);
    if (!test) continue;

    const stored =
      result.valueNumeric !== null
        ? result.valueNumeric
        : result.valueOptions.length
          ? result.valueOptions
          : result.valueText;

    const outcome = flagResult(test, stored, patientForRange, judgedAt);
    if (outcome.flag === result.flag && outcome.rangeLabel === result.rangeLabel) continue;

    await db
      .update(sampleResult)
      .set({
        unit: test.unit,
        groupName: test.groupId ? groupNameById.get(test.groupId) ?? null : null,
        flag: outcome.flag,
        rangeLow: outcome.range?.low ?? null,
        rangeHigh: outcome.range?.high ?? null,
        rangeCriticalLow: outcome.range?.criticalLow ?? null,
        rangeCriticalHigh: outcome.range?.criticalHigh ?? null,
        rangeLabel: outcome.rangeLabel,
        updatedAt: new Date(),
      })
      .where(eq(sampleResult.id, result.id));

    changed++;
  }

  await logAuditEvent({
    action: "ENTER_RESULTS",
    resourceType: "SAMPLE",
    resourceId: input.sampleId,
    organizationId: ctx.organizationId,
    metadata: { externalId: sample.externalId, reevaluated: true, changed },
  });

  revalidatePath(`/${input.orgSlug}/clinical/samples/${input.sampleId}`, "page");
  return { success: true as const, changed };
}
