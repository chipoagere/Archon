"use server";

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { equipment, instrumentCheck, instrumentCheckResult } from "@/src/lib/db/schema";
import {
  checkEntitlement,
  isResearchScoped,
  tryOrgAccess,
  tryResourceWrite,
  tryWriteAccess,
  type OrgContext,
} from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";
import {
  getCheckBoard,
  getCheckHistory,
  toDayString,
  shiftDay,
  type CheckOutcome,
} from "@/src/lib/db/queries/instrument-checks";
import { logAuditEvent } from "./audit";
import { createNonconformityAction } from "./quality";

/**
 * Daily instrument checks — ISO/IEC 17025 §6.4.10.
 *
 * A yearly calibration certificate proves the balance was true last March. It
 * proves nothing about this morning. The intermediate check closes that gap:
 * a known artefact is measured at the start of the working day and the reading
 * is compared against the tolerance recorded on the definition.
 *
 * Two rules hold the value of the whole module:
 *
 *   1. **The system decides the verdict, not the operator.** A numeric reading
 *      is judged against the stored tolerance server-side. An operator can
 *      enter an inconvenient number but cannot enter a convenient verdict.
 *   2. **A failure withdraws the instrument from service.** Results produced on
 *      an instrument that failed its morning check are challengeable, so the
 *      instrument comes out of service at the moment of the failure rather
 *      than when somebody gets round to it. Returning it is a separate,
 *      deliberate, audited act.
 */

/**
 * Where inside the tolerance band a reading stops being comfortable. At 75% of
 * tolerance the instrument is still passing, but it is drifting, and drift is
 * visible weeks before a failure — which is the entire reason for keeping the
 * daily record rather than just the pass.
 */
const MARGINAL_BAND = 0.75;

/** How far back a result may be dated. Late entry is real; rewriting is not. */
const MAX_BACKDATE_DAYS = 7;

export type CheckKind = "NUMERIC" | "PASS_FAIL";
export type CheckFrequency = "DAILY" | "WEEKDAYS" | "WEEKLY" | "MONTHLY";

function isManager(role: string) {
  return role === "owner" || role === "admin";
}

/**
 * The daily check register is part of the laboratory's own record, not any one
 * study's. A collaborator invited onto a research has no standing in it.
 */
const LAB_WIDE_ONLY = "This is part of the laboratory's own record.";

function labWide(ctx: OrgContext): string | null {
  return isResearchScoped(ctx) ? LAB_WIDE_ONLY : null;
}

// ─── Definitions ────────────────────────────────────────────────────────────

export interface CreateInstrumentCheckInput {
  orgSlug: string;
  equipmentId: string;
  name: string;
  kind: CheckKind;
  frequency: CheckFrequency;
  unit?: string;
  targetValue?: number | null;
  tolerance?: number | null;
  referenceStandard?: string;
  instructions?: string;
  quarantineOnFail?: boolean;
  sortOrder?: number;
}

export async function createInstrumentCheckAction(input: CreateInstrumentCheckInput) {
  const access = await tryResourceWrite("equipment", input.equipmentId, input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  const scoped = labWide(ctx);
  if (scoped) return { error: scoped };
  if (!isManager(ctx.role)) {
    return { error: "Only an owner or administrator may define an instrument check." };
  }
  if (!input.name?.trim()) return { error: "Give the check a name." };

  // A numeric check without a tolerance cannot be judged, only recorded — and
  // a record nobody can fail is not a check.
  if (input.kind === "NUMERIC") {
    if (input.targetValue == null || Number.isNaN(input.targetValue)) {
      return { error: "A numeric check needs a target value." };
    }
    if (input.tolerance == null || !(input.tolerance > 0)) {
      return { error: "A numeric check needs a tolerance greater than zero." };
    }
  }

  const [instrument] = await db
    .select({ name: equipment.name })
    .from(equipment)
    .where(eq(equipment.id, input.equipmentId))
    .limit(1);
  if (!instrument) return { error: "Instrument not found." };

  const [created] = await db
    .insert(instrumentCheck)
    .values({
      id: crypto.randomUUID(),
      equipmentId: input.equipmentId,
      organizationId: ctx.organizationId,
      name: input.name.trim(),
      kind: input.kind,
      frequency: input.frequency,
      unit: input.unit?.trim() || null,
      targetValue: input.kind === "NUMERIC" ? input.targetValue : null,
      tolerance: input.kind === "NUMERIC" ? input.tolerance : null,
      referenceStandard: input.referenceStandard?.trim() || null,
      instructions: input.instructions?.trim() || null,
      quarantineOnFail: input.quarantineOnFail ?? true,
      sortOrder: input.sortOrder ?? 0,
      createdBy: ctx.userId,
    })
    .returning();

  await logAuditEvent({
    action: "CREATE_INSTRUMENT_CHECK",
    resourceType: "INSTRUMENT_CHECK",
    resourceId: created.id,
    organizationId: ctx.organizationId,
    metadata: {
      equipmentId: input.equipmentId,
      equipmentName: instrument.name,
      name: created.name,
      kind: created.kind,
      frequency: created.frequency,
      tolerance: created.tolerance,
      unit: created.unit,
    },
  });

  revalidatePath(`/${input.orgSlug}/quality/daily-checks`);
  return { success: true, check: created };
}

export interface UpdateInstrumentCheckInput {
  orgSlug: string;
  id: string;
  name?: string;
  frequency?: CheckFrequency;
  unit?: string | null;
  targetValue?: number | null;
  tolerance?: number | null;
  referenceStandard?: string | null;
  instructions?: string | null;
  quarantineOnFail?: boolean;
  active?: boolean;
  sortOrder?: number;
}

export async function updateInstrumentCheckAction(input: UpdateInstrumentCheckInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  const scoped = labWide(ctx);
  if (scoped) return { error: scoped };
  if (!isManager(ctx.role)) {
    return { error: "Only an owner or administrator may change an instrument check." };
  }

  // Possession of an id is not authorization: the definition must belong to
  // the organization in the route.
  const [existing] = await db
    .select()
    .from(instrumentCheck)
    .where(
      and(eq(instrumentCheck.id, input.id), eq(instrumentCheck.organizationId, ctx.organizationId)),
    )
    .limit(1);
  if (!existing) return { error: "Check not found." };

  const targetValue = input.targetValue === undefined ? existing.targetValue : input.targetValue;
  const tolerance = input.tolerance === undefined ? existing.tolerance : input.tolerance;

  if (existing.kind === "NUMERIC") {
    if (targetValue == null || Number.isNaN(targetValue)) {
      return { error: "A numeric check needs a target value." };
    }
    if (tolerance == null || !(tolerance > 0)) {
      return { error: "A numeric check needs a tolerance greater than zero." };
    }
  }

  await db
    .update(instrumentCheck)
    .set({
      name: input.name?.trim() || existing.name,
      frequency: input.frequency ?? existing.frequency,
      unit: input.unit === undefined ? existing.unit : input.unit?.trim() || null,
      targetValue: existing.kind === "NUMERIC" ? targetValue : null,
      tolerance: existing.kind === "NUMERIC" ? tolerance : null,
      referenceStandard:
        input.referenceStandard === undefined
          ? existing.referenceStandard
          : input.referenceStandard?.trim() || null,
      instructions:
        input.instructions === undefined
          ? existing.instructions
          : input.instructions?.trim() || null,
      quarantineOnFail: input.quarantineOnFail ?? existing.quarantineOnFail,
      active: input.active ?? existing.active,
      sortOrder: input.sortOrder ?? existing.sortOrder,
      updatedAt: new Date(),
    })
    .where(eq(instrumentCheck.id, input.id));

  await logAuditEvent({
    action: "UPDATE_INSTRUMENT_CHECK",
    resourceType: "INSTRUMENT_CHECK",
    resourceId: input.id,
    organizationId: ctx.organizationId,
    metadata: {
      name: input.name?.trim() ?? existing.name,
      // Retuning a tolerance changes what counts as a pass, so the old and new
      // values both belong in the trail.
      previousTolerance: existing.tolerance,
      tolerance,
      previousTarget: existing.targetValue,
      targetValue,
      active: input.active ?? existing.active,
    },
  });

  revalidatePath(`/${input.orgSlug}/quality/daily-checks`);
  return { success: true };
}

// ─── Recording a check ──────────────────────────────────────────────────────

export interface RecordCheckResultInput {
  orgSlug: string;
  checkId: string;
  /** YYYY-MM-DD. Defaults to today; may be backdated within a week. */
  checkDate?: string;
  /** Required for a NUMERIC check. */
  value?: number;
  /** Required for a PASS_FAIL check — the operator's own verdict. */
  observedOutcome?: "PASS" | "FAIL";
  observation?: string;
  correctiveAction?: string;
  notes?: string;
  /** Raise a nonconformity alongside a failure. */
  raiseNonconformity?: boolean;
}

export async function recordCheckResultAction(input: RecordCheckResultInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  const scoped = labWide(ctx);
  if (scoped) return { error: scoped };

  const [check] = await db
    .select()
    .from(instrumentCheck)
    .where(
      and(
        eq(instrumentCheck.id, input.checkId),
        eq(instrumentCheck.organizationId, ctx.organizationId),
      ),
    )
    .limit(1);
  if (!check) return { error: "Check not found." };
  if (!check.active) return { error: "This check has been retired and cannot be recorded against." };

  const today = toDayString(new Date());
  const checkDate = input.checkDate?.trim() || today;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(checkDate)) return { error: "Invalid check date." };
  if (checkDate > today) return { error: "A check cannot be dated in the future." };
  if (checkDate < shiftDay(today, -MAX_BACKDATE_DAYS)) {
    return {
      error: `A check may be entered up to ${MAX_BACKDATE_DAYS} days late. Record the omission as a nonconformity instead.`,
    };
  }

  // Decide the verdict here, from the stored tolerance — never from the client.
  let outcome: CheckOutcome;
  let deviation: number | null = null;
  let value: number | null = null;

  if (check.kind === "NUMERIC") {
    if (input.value == null || Number.isNaN(input.value)) {
      return { error: "Enter the reading." };
    }
    if (check.targetValue == null || check.tolerance == null || check.tolerance <= 0) {
      return { error: "This check has no acceptance criteria set. Edit the check before recording." };
    }
    value = input.value;
    deviation = value - check.targetValue;
    const magnitude = Math.abs(deviation);
    outcome =
      magnitude > check.tolerance
        ? "FAIL"
        : magnitude >= check.tolerance * MARGINAL_BAND
          ? "MARGINAL"
          : "PASS";
  } else {
    if (input.observedOutcome !== "PASS" && input.observedOutcome !== "FAIL") {
      return { error: "Record whether the check passed or failed." };
    }
    outcome = input.observedOutcome;
  }

  if (outcome === "FAIL" && !input.correctiveAction?.trim()) {
    return { error: "A failed check needs the corrective action taken. Record what was done." };
  }

  const [instrument] = await db
    .select({ id: equipment.id, name: equipment.name, status: equipment.status })
    .from(equipment)
    .where(eq(equipment.id, check.equipmentId))
    .limit(1);
  if (!instrument) return { error: "Instrument not found." };

  const quarantine =
    outcome === "FAIL" && check.quarantineOnFail && instrument.status !== "RETIRED";

  // Raise the nonconformity first, so the result can point at it. If the
  // register refuses the entry the check is still recorded — losing the reading
  // would be worse than losing the cross-reference.
  let nonconformityId: string | null = null;
  if (outcome === "FAIL" && input.raiseNonconformity) {
    const nc = await createNonconformityAction({
      orgSlug: input.orgSlug,
      title: `Failed instrument check — ${instrument.name}: ${check.name}`,
      description:
        check.kind === "NUMERIC"
          ? `The ${check.frequency.toLowerCase()} check "${check.name}" read ${value} ${check.unit ?? ""}`.trim() +
            ` against a target of ${check.targetValue} ± ${check.tolerance}${check.unit ? ` ${check.unit}` : ""}` +
            ` (deviation ${deviation?.toFixed(4)}).` +
            (check.referenceStandard ? ` Reference standard: ${check.referenceStandard}.` : "") +
            (input.observation?.trim() ? ` ${input.observation.trim()}` : "")
          : `The ${check.frequency.toLowerCase()} check "${check.name}" failed.` +
            (input.observation?.trim() ? ` ${input.observation.trim()}` : ""),
      severity: "MAJOR",
      source: "EQUIPMENT_FAILURE",
      immediateAction:
        (input.correctiveAction?.trim() ?? "") +
        (quarantine ? " The instrument was withdrawn from service automatically." : ""),
      relatedResourceType: "EQUIPMENT",
      relatedResourceId: instrument.id,
      detectedAt: new Date().toISOString(),
    });
    if ("nonconformity" in nc && nc.nonconformity) nonconformityId = nc.nonconformity.id;
  }

  const [created] = await db
    .insert(instrumentCheckResult)
    .values({
      id: crypto.randomUUID(),
      checkId: check.id,
      equipmentId: check.equipmentId,
      organizationId: ctx.organizationId,
      checkDate,
      performedAt: new Date(),
      value,
      deviation,
      outcome,
      observation: input.observation?.trim() || null,
      correctiveAction: input.correctiveAction?.trim() || null,
      notes: input.notes?.trim() || null,
      quarantined: quarantine,
      nonconformityId,
      performedBy: ctx.userId,
    })
    .returning();

  if (quarantine) {
    await db
      .update(equipment)
      .set({ status: "OUT_OF_SERVICE", updatedAt: new Date() })
      .where(eq(equipment.id, check.equipmentId));
  }

  await logAuditEvent({
    action: "RECORD_INSTRUMENT_CHECK",
    resourceType: "INSTRUMENT_CHECK",
    resourceId: check.id,
    organizationId: ctx.organizationId,
    metadata: {
      resultId: created.id,
      equipmentId: check.equipmentId,
      equipmentName: instrument.name,
      checkName: check.name,
      checkDate,
      value,
      deviation,
      target: check.targetValue,
      tolerance: check.tolerance,
      unit: check.unit,
      outcome,
      instrumentQuarantined: quarantine,
      nonconformityId,
    },
  });

  revalidatePath(`/${input.orgSlug}/quality/daily-checks`);
  revalidatePath(`/${input.orgSlug}/inventory/equipment`);

  return { success: true, result: created, outcome, quarantined: quarantine, nonconformityId };
}

/**
 * Return a quarantined instrument to service.
 *
 * Deliberately not automatic. A passing check after a failure shows the
 * instrument reads true again; it does not show that the work done on it in
 * between was sound. That judgement belongs to a person, and is recorded as
 * one — with a stated reason, in the trail, under their name.
 */
export async function returnInstrumentToServiceAction(input: {
  orgSlug: string;
  equipmentId: string;
  reason: string;
}) {
  const access = await tryResourceWrite("equipment", input.equipmentId, input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };
  const { ctx } = access;

  const scoped = labWide(ctx);
  if (scoped) return { error: scoped };
  if (!isManager(ctx.role)) {
    return { error: "Only an owner or administrator may return an instrument to service." };
  }
  if (!input.reason?.trim()) {
    return { error: "State why the instrument may be returned to service." };
  }

  const [instrument] = await db
    .select({ name: equipment.name, status: equipment.status })
    .from(equipment)
    .where(eq(equipment.id, input.equipmentId))
    .limit(1);
  if (!instrument) return { error: "Instrument not found." };
  if (instrument.status !== "OUT_OF_SERVICE") {
    return { error: "This instrument is not out of service." };
  }

  await db
    .update(equipment)
    .set({ status: "OPERATIONAL", updatedAt: new Date() })
    .where(eq(equipment.id, input.equipmentId));

  await logAuditEvent({
    action: "RETURN_EQUIPMENT_TO_SERVICE",
    resourceType: "EQUIPMENT",
    resourceId: input.equipmentId,
    organizationId: ctx.organizationId,
    metadata: { equipmentName: instrument.name, reason: input.reason.trim() },
  });

  revalidatePath(`/${input.orgSlug}/quality/daily-checks`);
  revalidatePath(`/${input.orgSlug}/inventory/equipment`);
  return { success: true };
}

// ─── Reads ──────────────────────────────────────────────────────────────────

/** The board for a given day. Defaults to today. */
export async function getCheckBoardAction(orgSlug: string, day?: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const scoped = labWide(access.ctx);
  if (scoped) return { error: scoped };

  const board = await getCheckBoard(access.ctx.organizationId, day || toDayString(new Date()), {
    includeInactive: isManager(access.ctx.role),
  });
  return { success: true, board };
}

/** Full history for one check definition. */
export async function getCheckHistoryAction(orgSlug: string, checkId: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.QUALITY);
  if (!gate.ok) return { error: gate.error, upgradeTo: gate.upgradeTo };

  const scoped = labWide(access.ctx);
  if (scoped) return { error: scoped };

  // Scope the definition to the caller's organization before reading its log.
  const [check] = await db
    .select({ id: instrumentCheck.id })
    .from(instrumentCheck)
    .where(
      and(
        eq(instrumentCheck.id, checkId),
        eq(instrumentCheck.organizationId, access.ctx.organizationId),
      ),
    )
    .limit(1);
  if (!check) return { error: "Check not found." };

  const history = await getCheckHistory(checkId);
  return { success: true, history };
}

/** Instruments this organization can hang a check on. */
export async function getCheckableInstrumentsAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const scoped = labWide(access.ctx);
  if (scoped) return { error: scoped };

  const instruments = await db
    .select({
      id: equipment.id,
      name: equipment.name,
      model: equipment.model,
      serialNumber: equipment.serialNumber,
      location: equipment.location,
      status: equipment.status,
    })
    .from(equipment)
    .where(eq(equipment.organizationId, access.ctx.organizationId))
    .orderBy(equipment.name);

  return { success: true, instruments };
}
