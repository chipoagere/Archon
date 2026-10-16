"use server";

import { revalidatePath } from "next/cache";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { calibrationRecord, equipment, user as userTable } from "@/src/lib/db/schema";
import { checkEntitlement, tryOrgAccess, tryResourceAccess, tryResourceWrite } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";
import { logAuditEvent } from "./audit";

/**
 * Equipment calibration — ISO/IEC 17025 §6.4, GLP §4.
 *
 * Calibration is not maintenance. Maintenance keeps an instrument working;
 * calibration establishes, by comparison against a reference standard, that its
 * measurements are traceable and within stated uncertainty. An assessor will
 * ask for the certificate, the reference standard, and the uncertainty — so all
 * three are recorded fields, not free text buried in a note.
 *
 * A FAIL result quarantines the instrument automatically. Results produced on a
 * known out-of-calibration instrument are the kind of thing that ends an
 * accreditation, so the system takes the instrument out of service rather than
 * relying on someone remembering to.
 */

export type CalibrationResult = "PASS" | "PASS_WITH_ADJUSTMENT" | "FAIL" | "LIMITED_USE";

export interface RecordCalibrationInput {
  orgSlug: string;
  equipmentId: string;
  performedAt: string;
  result: CalibrationResult;
  /** Either an internal user or a named external body must be given. */
  performedByUserId?: string;
  performedByExternal?: string;
  certificateNumber?: string;
  certificateUrl?: string;
  traceableTo?: string;
  measurementUncertainty?: string;
  toleranceSpec?: string;
  asFoundCondition?: string;
  asLeftCondition?: string;
  notes?: string;
  /** Overrides the instrument's configured interval for this cycle. */
  nextDueAt?: string;
}

export async function recordCalibrationAction(input: RecordCalibrationInput) {
  const access = await tryResourceWrite("equipment", input.equipmentId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  if (!input.performedByUserId && !input.performedByExternal?.trim()) {
    return { error: "Record who performed the calibration — an internal user or an external body." };
  }

  const [instrument] = await db
    .select()
    .from(equipment)
    .where(eq(equipment.id, input.equipmentId))
    .limit(1);

  if (!instrument) return { error: "Instrument not found." };

  const performedAt = new Date(input.performedAt);
  if (Number.isNaN(performedAt.getTime())) return { error: "Invalid calibration date." };
  if (performedAt.getTime() > Date.now() + 24 * 60 * 60 * 1000) {
    return { error: "A calibration cannot be dated in the future." };
  }

  // Next due date: explicit value, else derived from the instrument's interval.
  let nextDueAt: Date | null = null;
  if (input.nextDueAt) {
    nextDueAt = new Date(input.nextDueAt);
  } else if (instrument.calibrationIntervalMonths) {
    nextDueAt = new Date(performedAt);
    nextDueAt.setMonth(nextDueAt.getMonth() + instrument.calibrationIntervalMonths);
  }

  const passed = input.result === "PASS" || input.result === "PASS_WITH_ADJUSTMENT";

  const [created] = await db
    .insert(calibrationRecord)
    .values({
      id: crypto.randomUUID(),
      equipmentId: input.equipmentId,
      organizationId: ctx.organizationId,
      performedAt,
      nextDueAt,
      result: input.result,
      performedByUserId: input.performedByUserId || null,
      performedByExternal: input.performedByExternal?.trim() || null,
      certificateNumber: input.certificateNumber?.trim() || null,
      certificateUrl: input.certificateUrl?.trim() || null,
      traceableTo: input.traceableTo?.trim() || null,
      measurementUncertainty: input.measurementUncertainty?.trim() || null,
      toleranceSpec: input.toleranceSpec?.trim() || null,
      asFoundCondition: input.asFoundCondition?.trim() || null,
      asLeftCondition: input.asLeftCondition?.trim() || null,
      notes: input.notes?.trim() || null,
      createdBy: ctx.userId,
    })
    .returning();

  // Reflect the outcome on the instrument itself. A failed calibration takes it
  // out of service; passing returns it to service if it was quarantined for
  // exactly that reason.
  await db
    .update(equipment)
    .set({
      lastCalibrationDate: performedAt,
      nextCalibrationDate: nextDueAt,
      requiresCalibration: true,
      status: passed
        ? instrument.status === "OUT_OF_SERVICE"
          ? "OPERATIONAL"
          : instrument.status
        : "OUT_OF_SERVICE",
      updatedAt: new Date(),
    })
    .where(eq(equipment.id, input.equipmentId));

  await logAuditEvent({
    action: "LOG_CALIBRATION",
    resourceType: "CALIBRATION",
    resourceId: created.id,
    organizationId: ctx.organizationId,
    metadata: {
      equipmentId: input.equipmentId,
      equipmentName: instrument.name,
      result: input.result,
      certificateNumber: created.certificateNumber,
      traceableTo: created.traceableTo,
      nextDueAt: nextDueAt?.toISOString() ?? null,
      instrumentQuarantined: !passed,
    },
  });

  revalidatePath(`/${input.orgSlug}/inventory/equipment`);
  revalidatePath(`/${input.orgSlug}/quality/calibration`);

  return {
    success: true,
    calibration: created,
    quarantined: !passed,
  };
}

/** Configure whether and how often an instrument must be calibrated. */
export async function setCalibrationScheduleAction(input: {
  orgSlug: string;
  equipmentId: string;
  requiresCalibration: boolean;
  calibrationIntervalMonths?: number | null;
  nextCalibrationDate?: string | null;
}) {
  const access = await tryResourceWrite("equipment", input.equipmentId, input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may change a calibration schedule." };
  }

  if (
    input.requiresCalibration &&
    input.calibrationIntervalMonths != null &&
    (input.calibrationIntervalMonths < 1 || input.calibrationIntervalMonths > 120)
  ) {
    return { error: "Calibration interval must be between 1 and 120 months." };
  }

  const [instrument] = await db
    .select({ name: equipment.name })
    .from(equipment)
    .where(eq(equipment.id, input.equipmentId))
    .limit(1);

  if (!instrument) return { error: "Instrument not found." };

  await db
    .update(equipment)
    .set({
      requiresCalibration: input.requiresCalibration,
      calibrationIntervalMonths: input.requiresCalibration
        ? (input.calibrationIntervalMonths ?? null)
        : null,
      nextCalibrationDate: input.requiresCalibration
        ? input.nextCalibrationDate
          ? new Date(input.nextCalibrationDate)
          : undefined
        : null,
      updatedAt: new Date(),
    })
    .where(eq(equipment.id, input.equipmentId));

  await logAuditEvent({
    action: "UPDATE_CALIBRATION_SCHEDULE",
    resourceType: "EQUIPMENT",
    resourceId: input.equipmentId,
    organizationId: ctx.organizationId,
    metadata: {
      equipmentName: instrument.name,
      requiresCalibration: input.requiresCalibration,
      intervalMonths: input.calibrationIntervalMonths ?? null,
    },
  });

  revalidatePath(`/${input.orgSlug}/inventory/equipment`);
  revalidatePath(`/${input.orgSlug}/quality/calibration`);
  return { success: true };
}

/**
 * The calibration schedule: every instrument requiring calibration, ordered so
 * that whatever is overdue appears first.
 */
export async function getCalibrationScheduleAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const instruments = await db
    .select({
      id: equipment.id,
      name: equipment.name,
      model: equipment.model,
      serialNumber: equipment.serialNumber,
      location: equipment.location,
      status: equipment.status,
      requiresCalibration: equipment.requiresCalibration,
      calibrationIntervalMonths: equipment.calibrationIntervalMonths,
      lastCalibrationDate: equipment.lastCalibrationDate,
      nextCalibrationDate: equipment.nextCalibrationDate,
    })
    .from(equipment)
    .where(eq(equipment.organizationId, access.ctx.organizationId))
    .orderBy(asc(equipment.nextCalibrationDate), asc(equipment.name));

  const now = Date.now();
  const soonMs = 30 * 24 * 60 * 60 * 1000;

  const annotated = instruments.map((i) => {
    const due = i.nextCalibrationDate ? new Date(i.nextCalibrationDate).getTime() : null;
    return {
      ...i,
      calibrationState: !i.requiresCalibration
        ? ("NOT_REQUIRED" as const)
        : due === null
          ? ("UNSCHEDULED" as const)
          : due < now
            ? ("OVERDUE" as const)
            : due - now < soonMs
              ? ("DUE_SOON" as const)
              : ("IN_CALIBRATION" as const),
      daysUntilDue: due === null ? null : Math.ceil((due - now) / (24 * 60 * 60 * 1000)),
    };
  });

  return { success: true, instruments: annotated };
}

/** Full calibration history for one instrument. */
export async function getCalibrationHistoryAction(orgSlug: string, equipmentId: string) {
  const access = await tryResourceAccess("equipment", equipmentId, orgSlug);
  if (!access.ok) return { error: access.error };

  const history = await db
    .select({
      id: calibrationRecord.id,
      performedAt: calibrationRecord.performedAt,
      nextDueAt: calibrationRecord.nextDueAt,
      result: calibrationRecord.result,
      performedByExternal: calibrationRecord.performedByExternal,
      performedByName: userTable.name,
      certificateNumber: calibrationRecord.certificateNumber,
      certificateUrl: calibrationRecord.certificateUrl,
      traceableTo: calibrationRecord.traceableTo,
      measurementUncertainty: calibrationRecord.measurementUncertainty,
      toleranceSpec: calibrationRecord.toleranceSpec,
      asFoundCondition: calibrationRecord.asFoundCondition,
      asLeftCondition: calibrationRecord.asLeftCondition,
      notes: calibrationRecord.notes,
    })
    .from(calibrationRecord)
    .leftJoin(userTable, eq(calibrationRecord.performedByUserId, userTable.id))
    .where(eq(calibrationRecord.equipmentId, equipmentId))
    .orderBy(desc(calibrationRecord.performedAt));

  return { success: true, history };
}

/** Headline numbers for the accreditation dashboard. */
export async function getCalibrationStatsAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const [stats] = await db
    .select({
      total: sql<number>`COUNT(*)::int`,
      requiring: sql<number>`COUNT(*) FILTER (WHERE ${equipment.requiresCalibration})::int`,
      inCalibration: sql<number>`COUNT(*) FILTER (WHERE ${equipment.requiresCalibration} AND ${equipment.nextCalibrationDate} >= NOW())::int`,
      overdue: sql<number>`COUNT(*) FILTER (WHERE ${equipment.requiresCalibration} AND ${equipment.nextCalibrationDate} < NOW())::int`,
      unscheduled: sql<number>`COUNT(*) FILTER (WHERE ${equipment.requiresCalibration} AND ${equipment.nextCalibrationDate} IS NULL)::int`,
      dueSoon: sql<number>`COUNT(*) FILTER (WHERE ${equipment.requiresCalibration} AND ${equipment.nextCalibrationDate} BETWEEN NOW() AND NOW() + INTERVAL '30 days')::int`,
      quarantined: sql<number>`COUNT(*) FILTER (WHERE ${equipment.status} = 'OUT_OF_SERVICE')::int`,
    })
    .from(equipment)
    .where(eq(equipment.organizationId, access.ctx.organizationId));

  return { success: true, stats };
}

