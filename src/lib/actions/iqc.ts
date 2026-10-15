"use server";

/**
 * Internal quality control — ISO 15189 §7.3.7.2.
 *
 * Control material run alongside patient samples, evaluated by Westgard
 * multirule against limits set for one analyte (a `labTest`), instrument
 * and lot. Role model follows the rest of the app: owner/admin ("quality
 * manager") set up control materials, limits and the release gate; any
 * member with write access ("analyst") records a run. Limits are versioned,
 * never edited; excluding a value needs a recorded reason, the same
 * amend-with-reason shape signatures use.
 */

import { revalidatePath } from "next/cache";
import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  controlMaterial,
  iqcAnalyteLimit,
  iqcRun,
  labTest,
  equipment,
  organization,
  type IqcRun,
} from "@/src/lib/db/schema";
import { checkEntitlement, tryWriteAccess } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";
import { logAuditEvent } from "./audit";
import { createNonconformityAction } from "./quality";
import { evaluateRun, runRejected, type QcPoint } from "@/src/lib/lab/westgard";

function isManager(role: string) {
  return role === "owner" || role === "admin";
}

// ──────────────────────────────────────────────────────────────────────────────
// Control materials
// ──────────────────────────────────────────────────────────────────────────────

export interface CreateControlMaterialInput {
  orgSlug: string;
  name: string;
  manufacturer?: string;
  lot: string;
  expiry?: string;
  level: string;
}

export async function createControlMaterialAction(input: CreateControlMaterialInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (!isManager(ctx.role)) {
    return { error: "Only an owner or administrator may register control material." };
  }
  if (!input.name?.trim()) return { error: "A name is required." };
  if (!input.lot?.trim()) return { error: "A lot number is required." };
  if (!input.level?.trim()) return { error: "A level is required." };

  const [row] = await db
    .insert(controlMaterial)
    .values({
      id: crypto.randomUUID(),
      organizationId: ctx.organizationId,
      name: input.name.trim(),
      manufacturer: input.manufacturer?.trim() || null,
      lot: input.lot.trim(),
      expiry: input.expiry ? new Date(input.expiry) : null,
      level: input.level.trim(),
      createdBy: ctx.userId,
    })
    .returning();

  await logAuditEvent({
    action: "CREATE_CONTROL_MATERIAL",
    resourceType: "CONTROL_MATERIAL",
    resourceId: row.id,
    organizationId: ctx.organizationId,
    metadata: { name: row.name, lot: row.lot, level: row.level },
  });

  revalidatePath(`/${input.orgSlug}/quality/iqc`);
  return { success: true as const, controlMaterial: row };
}

// ──────────────────────────────────────────────────────────────────────────────
// Limits — versioned, never edited.
// ──────────────────────────────────────────────────────────────────────────────

export interface SetIqcLimitsInput {
  orgSlug: string;
  testId: string;
  instrumentId: string;
  controlMaterialId: string;
  level: string;
  lot: string;
  /** Exact decimal strings — "12.5", never a float. */
  mean: string;
  sd: string;
  source: "MANUFACTURER_INSERT" | "IN_LAB";
  effectiveDate?: string;
  expectedFrequency?: "DAILY" | "WEEKDAYS" | "WEEKLY" | "MONTHLY";
}

/**
 * Sets a new version of the limits for one analyte/instrument/level/lot.
 * Never updates a prior row — supersedes it instead, so a run evaluated
 * against the old limit stays evaluated against the limit that was actually
 * in force when it was recorded.
 */
export async function setIqcLimitsAction(input: SetIqcLimitsInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (!isManager(ctx.role)) {
    return { error: "Only an owner or administrator may set internal QC limits." };
  }

  const [test] = await db
    .select({ id: labTest.id })
    .from(labTest)
    .where(and(eq(labTest.id, input.testId), eq(labTest.organizationId, ctx.organizationId)))
    .limit(1);
  if (!test) return { error: "Test not found." };

  const [instrument] = await db
    .select({ id: equipment.id })
    .from(equipment)
    .where(and(eq(equipment.id, input.instrumentId), eq(equipment.organizationId, ctx.organizationId)))
    .limit(1);
  if (!instrument) return { error: "Instrument not found." };

  try {
    const row = await db.transaction(async (tx) => {
      const [previous] = await tx
        .select()
        .from(iqcAnalyteLimit)
        .where(
          and(
            eq(iqcAnalyteLimit.testId, input.testId),
            eq(iqcAnalyteLimit.instrumentId, input.instrumentId),
            eq(iqcAnalyteLimit.level, input.level),
            eq(iqcAnalyteLimit.lot, input.lot),
            isNull(iqcAnalyteLimit.supersededAt),
          ),
        )
        .limit(1);

      if (previous) {
        await tx
          .update(iqcAnalyteLimit)
          .set({ supersededAt: new Date() })
          .where(eq(iqcAnalyteLimit.id, previous.id));
      }

      const [created] = await tx
        .insert(iqcAnalyteLimit)
        .values({
          id: crypto.randomUUID(),
          organizationId: ctx.organizationId,
          testId: input.testId,
          instrumentId: input.instrumentId,
          controlMaterialId: input.controlMaterialId,
          level: input.level,
          lot: input.lot,
          mean: input.mean,
          sd: input.sd,
          source: input.source,
          effectiveDate: input.effectiveDate ? new Date(input.effectiveDate) : new Date(),
          version: (previous?.version ?? 0) + 1,
          expectedFrequency: input.expectedFrequency ?? null,
          createdBy: ctx.userId,
        })
        .returning();

      return created;
    });

    await logAuditEvent({
      action: "SET_IQC_LIMITS",
      resourceType: "IQC_ANALYTE_LIMIT",
      resourceId: row.id,
      organizationId: ctx.organizationId,
      metadata: { testId: row.testId, instrumentId: row.instrumentId, level: row.level, lot: row.lot, version: row.version, mean: row.mean, sd: row.sd },
    });

    revalidatePath(`/${input.orgSlug}/quality/iqc`);
    return { success: true as const, limit: row };
  } catch (error) {
    console.error("setIqcLimitsAction failed:", error);
    return { error: "Could not set internal QC limits." };
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Recording a run
// ──────────────────────────────────────────────────────────────────────────────

export interface RecordIqcRunInput {
  orgSlug: string;
  testId: string;
  instrumentId: string;
  /** One or more levels measured together — the same run. */
  points: { controlMaterialId: string; level: string; lot: string; value: string }[];
  performedAt?: string;
}

/** The current (non-superseded) limit for one analyte/instrument/level/lot. */
async function currentLimit(organizationId: string, testId: string, instrumentId: string, level: string, lot: string) {
  const [row] = await db
    .select()
    .from(iqcAnalyteLimit)
    .where(
      and(
        eq(iqcAnalyteLimit.organizationId, organizationId),
        eq(iqcAnalyteLimit.testId, testId),
        eq(iqcAnalyteLimit.instrumentId, instrumentId),
        eq(iqcAnalyteLimit.level, level),
        eq(iqcAnalyteLimit.lot, lot),
        isNull(iqcAnalyteLimit.supersededAt),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function recordIqcRunAction(input: RecordIqcRunInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (!input.points.length) return { error: "At least one control level is required." };

  const runGroupId = crypto.randomUUID();
  const performedAt = input.performedAt ? new Date(input.performedAt) : new Date();

  const created: IqcRun[] = [];
  const qcPoints: QcPoint[] = [];
  const history: QcPoint[] = [];

  for (const p of input.points) {
    const limit = await currentLimit(ctx.organizationId, input.testId, input.instrumentId, p.level, p.lot);
    if (!limit) {
      return { error: `No internal QC limits are configured for level "${p.level}", lot "${p.lot}". Set limits before recording a run.` };
    }

    const id = crypto.randomUUID();
    const [row] = await db
      .insert(iqcRun)
      .values({
        id,
        organizationId: ctx.organizationId,
        testId: input.testId,
        instrumentId: input.instrumentId,
        controlMaterialId: p.controlMaterialId,
        limitId: limit.id,
        level: p.level,
        lot: p.lot,
        runGroupId,
        value: p.value,
        performedAt,
        operatorId: ctx.userId,
      })
      .returning();

    created.push(row);
    qcPoints.push({
      id: row.id,
      level: p.level,
      lot: p.lot,
      runId: runGroupId,
      value: p.value,
      mean: limit.mean,
      sd: limit.sd,
      timestamp: performedAt,
    });

    const priorRows = await db
      .select()
      .from(iqcRun)
      .where(
        and(
          eq(iqcRun.organizationId, ctx.organizationId),
          eq(iqcRun.testId, input.testId),
          eq(iqcRun.instrumentId, input.instrumentId),
          eq(iqcRun.level, p.level),
          eq(iqcRun.lot, p.lot),
          isNull(iqcRun.excludedAt),
          sql`${iqcRun.runGroupId} <> ${runGroupId}`,
        ),
      )
      .orderBy(desc(iqcRun.performedAt))
      .limit(20);

    for (const h of priorRows) {
      history.push({
        id: h.id,
        level: h.level,
        lot: h.lot,
        runId: h.runGroupId,
        value: h.value,
        mean: limit.mean, // history compared against the SAME current limit, by design — a retuned limit applies going forward, not retroactively to how history reads today's run.
        sd: limit.sd,
        timestamp: h.performedAt,
      });
    }
  }

  const evaluations = evaluateRun(qcPoints, history);
  const evalById = new Map(evaluations.map((e) => [e.pointId, e]));

  for (const row of created) {
    const ev = evalById.get(row.id)!;
    await db
      .update(iqcRun)
      .set({ severity: ev.severity, violations: ev.violations })
      .where(eq(iqcRun.id, row.id));
  }

  let nonconformityReference: string | null = null;
  if (runRejected(evaluations)) {
    const violated = evaluations
      .filter((e) => e.severity === "reject")
      .flatMap((e) => e.violations.filter((v) => v.severity === "reject").map((v) => v.rule));
    const rules = [...new Set(violated)].join(", ");

    const nc = await createNonconformityAction({
      orgSlug: input.orgSlug,
      title: `Internal QC rejection — ${rules}`,
      description: `Westgard rule(s) ${rules} violated on an internal QC run (analyte ${input.testId}, instrument ${input.instrumentId}, run ${runGroupId}).`,
      severity: "MAJOR",
      source: "IQC_REJECTION",
      relatedResourceType: "IQC_RUN",
      relatedResourceId: runGroupId,
    });

    if ("success" in nc && nc.nonconformity) {
      nonconformityReference = nc.nonconformity.reference;
      await db.update(iqcRun).set({ nonconformityId: nc.nonconformity.id }).where(eq(iqcRun.runGroupId, runGroupId));
    }
  }

  await logAuditEvent({
    action: "RECORD_IQC_RUN",
    resourceType: "IQC_RUN",
    resourceId: runGroupId,
    organizationId: ctx.organizationId,
    metadata: {
      testId: input.testId,
      instrumentId: input.instrumentId,
      levels: input.points.map((p) => p.level),
      rejected: runRejected(evaluations),
      nonconformityReference,
    },
  });

  revalidatePath(`/${input.orgSlug}/quality/iqc`);
  return {
    success: true as const,
    runGroupId,
    evaluations,
    rejected: runRejected(evaluations),
    nonconformityReference,
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Exclusion — amend pattern. The value is never removed.
// ──────────────────────────────────────────────────────────────────────────────

export async function excludeIqcRunAction(orgSlug: string, runId: string, reason: string) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  if (!isManager(ctx.role)) {
    return { error: "Only an owner or administrator may exclude an internal QC value." };
  }
  if (!reason?.trim()) return { error: "A reason is required to exclude a value." };

  const [existing] = await db
    .select()
    .from(iqcRun)
    .where(and(eq(iqcRun.id, runId), eq(iqcRun.organizationId, ctx.organizationId)))
    .limit(1);
  if (!existing) return { error: "Run not found." };
  if (existing.excludedAt) return { error: "This value has already been excluded." };

  await db
    .update(iqcRun)
    .set({ excludedAt: new Date(), excludedBy: ctx.userId, exclusionReason: reason.trim() })
    .where(eq(iqcRun.id, runId));

  await logAuditEvent({
    action: "EXCLUDE_IQC_RUN",
    resourceType: "IQC_RUN",
    resourceId: runId,
    organizationId: ctx.organizationId,
    metadata: { reason: reason.trim() },
  });

  revalidatePath(`/${orgSlug}/quality/iqc`);
  return { success: true as const };
}

// ──────────────────────────────────────────────────────────────────────────────
// Result-release gate — only consulted where the entry names both an
// analyte (labTest) and an instrument; see `saveResultsAction`.
// ──────────────────────────────────────────────────────────────────────────────

export interface IqcGateCheck {
  ok: boolean;
  blocked: boolean;
  message?: string;
}

export async function checkIqcGateForResult(
  organizationId: string,
  testId: string,
  instrumentId: string,
): Promise<IqcGateCheck> {
  const [org] = await db
    .select({ iqcReleaseGate: organization.iqcReleaseGate })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1);
  const mode = org?.iqcReleaseGate ?? "warn";
  if (mode === "none") return { ok: true, blocked: false };

  const [latest] = await db
    .select({ severity: iqcRun.severity, performedAt: iqcRun.performedAt })
    .from(iqcRun)
    .where(
      and(
        eq(iqcRun.organizationId, organizationId),
        eq(iqcRun.testId, testId),
        eq(iqcRun.instrumentId, instrumentId),
        isNull(iqcRun.excludedAt),
      ),
    )
    .orderBy(desc(iqcRun.performedAt))
    .limit(1);

  if (!latest) {
    const message = "No internal QC run has been recorded for this analyte and instrument.";
    return mode === "block" ? { ok: false, blocked: true, message } : { ok: true, blocked: false, message };
  }
  if (latest.severity === "reject") {
    const message = "The latest internal QC run for this analyte and instrument was rejected.";
    return mode === "block" ? { ok: false, blocked: true, message } : { ok: true, blocked: false, message };
  }
  return { ok: true, blocked: false };
}
