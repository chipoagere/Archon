import { and, asc, desc, eq, gte, sql } from "drizzle-orm";
import { db } from "..";
import {
  equipment,
  instrumentCheck,
  instrumentCheckResult,
  user as userTable,
} from "../schema";

/**
 * The read side of daily instrument checks — ISO/IEC 17025 §6.4.10.
 *
 * Everything here answers one question: at this moment, which instruments have
 * been checked and which have not. That is the whole point of the board — a
 * technician should be able to see in one glance what is outstanding before
 * work starts, and a quality manager should be able to see what was skipped.
 */

export type CheckFrequency = "DAILY" | "WEEKDAYS" | "WEEKLY" | "MONTHLY";
export type CheckOutcome = "PASS" | "MARGINAL" | "FAIL";

/**
 * How far back a result still counts as "this period's check".
 * DAILY and WEEKDAYS are the day itself; the longer frequencies are rolling
 * windows rather than fixed calendar weeks, because a lab that checks every
 * Friday and one that checks every Tuesday are both compliant.
 */
export const FREQUENCY_WINDOW_DAYS: Record<CheckFrequency, number> = {
  DAILY: 1,
  WEEKDAYS: 1,
  WEEKLY: 7,
  MONTHLY: 30,
};

/** How many days of history the board draws as its trend strip. */
export const TREND_DAYS = 14;

export interface CheckResultRow {
  id: string;
  checkId: string;
  checkDate: string;
  performedAt: Date;
  value: number | null;
  deviation: number | null;
  outcome: CheckOutcome;
  observation: string | null;
  correctiveAction: string | null;
  notes: string | null;
  quarantined: boolean;
  nonconformityId: string | null;
  performedByName: string | null;
}

export interface CheckBoardRow {
  id: string;
  name: string;
  kind: "NUMERIC" | "PASS_FAIL";
  frequency: CheckFrequency;
  unit: string | null;
  targetValue: number | null;
  tolerance: number | null;
  referenceStandard: string | null;
  instructions: string | null;
  quarantineOnFail: boolean;
  active: boolean;

  equipmentId: string;
  equipmentName: string;
  equipmentModel: string | null;
  equipmentSerial: string | null;
  equipmentLocation: string | null;
  equipmentStatus: string;

  /** Whether this check is expected on the board's date at all. */
  dueToday: boolean;
  /** The latest result inside the frequency window, if any. */
  current: CheckResultRow | null;
  /** Every result recorded for the board's date, newest first — repeats included. */
  today: CheckResultRow[];
  /** One entry per day for the trend strip, oldest first. */
  trend: { date: string; outcome: CheckOutcome | null }[];
  state: "NOT_DUE" | "OUTSTANDING" | "PASSED" | "MARGINAL" | "FAILED";
}

/** Local calendar day as YYYY-MM-DD — the form `check_date` is stored in. */
export function toDayString(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function shiftDay(day: string, deltaDays: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + deltaDays);
  return toDayString(date);
}

/** Saturday or Sunday, read off the day string rather than a timestamp. */
function isWeekend(day: string): boolean {
  const [y, m, d] = day.split("-").map(Number);
  const dow = new Date(y, m - 1, d).getDay();
  return dow === 0 || dow === 6;
}

/**
 * The board for one day: every active check definition in the organization,
 * with the results that bear on it.
 *
 * Two queries regardless of how many instruments a laboratory has — the
 * definitions, and one window of results grouped in memory. A lab's daily
 * checks number in the tens, not the millions.
 */
export async function getCheckBoard(
  organizationId: string,
  day: string,
  options: { includeInactive?: boolean } = {},
): Promise<CheckBoardRow[]> {
  const definitions = await db
    .select({
      id: instrumentCheck.id,
      name: instrumentCheck.name,
      kind: instrumentCheck.kind,
      frequency: instrumentCheck.frequency,
      unit: instrumentCheck.unit,
      targetValue: instrumentCheck.targetValue,
      tolerance: instrumentCheck.tolerance,
      referenceStandard: instrumentCheck.referenceStandard,
      instructions: instrumentCheck.instructions,
      quarantineOnFail: instrumentCheck.quarantineOnFail,
      active: instrumentCheck.active,
      sortOrder: instrumentCheck.sortOrder,
      equipmentId: equipment.id,
      equipmentName: equipment.name,
      equipmentModel: equipment.model,
      equipmentSerial: equipment.serialNumber,
      equipmentLocation: equipment.location,
      equipmentStatus: equipment.status,
    })
    .from(instrumentCheck)
    .innerJoin(equipment, eq(instrumentCheck.equipmentId, equipment.id))
    .where(
      options.includeInactive
        ? eq(instrumentCheck.organizationId, organizationId)
        : and(
            eq(instrumentCheck.organizationId, organizationId),
            eq(instrumentCheck.active, true),
          ),
    )
    .orderBy(asc(equipment.name), asc(instrumentCheck.sortOrder), asc(instrumentCheck.name));

  if (definitions.length === 0) return [];

  // One window wide enough to serve both the trend strip and the longest
  // frequency window.
  const windowStart = shiftDay(day, -Math.max(TREND_DAYS, FREQUENCY_WINDOW_DAYS.MONTHLY));

  const results = await db
    .select({
      id: instrumentCheckResult.id,
      checkId: instrumentCheckResult.checkId,
      checkDate: instrumentCheckResult.checkDate,
      performedAt: instrumentCheckResult.performedAt,
      value: instrumentCheckResult.value,
      deviation: instrumentCheckResult.deviation,
      outcome: instrumentCheckResult.outcome,
      observation: instrumentCheckResult.observation,
      correctiveAction: instrumentCheckResult.correctiveAction,
      notes: instrumentCheckResult.notes,
      quarantined: instrumentCheckResult.quarantined,
      nonconformityId: instrumentCheckResult.nonconformityId,
      performedByName: userTable.name,
    })
    .from(instrumentCheckResult)
    .leftJoin(userTable, eq(instrumentCheckResult.performedBy, userTable.id))
    .where(
      and(
        eq(instrumentCheckResult.organizationId, organizationId),
        gte(instrumentCheckResult.checkDate, windowStart),
        // Results dated after the board's day belong to a later board.
        sql`${instrumentCheckResult.checkDate} <= ${day}`,
      ),
    )
    .orderBy(desc(instrumentCheckResult.checkDate), desc(instrumentCheckResult.performedAt));

  const byCheck = new Map<string, CheckResultRow[]>();
  for (const r of results) {
    const list = byCheck.get(r.checkId);
    if (list) list.push(r as CheckResultRow);
    else byCheck.set(r.checkId, [r as CheckResultRow]);
  }

  const trendDays = Array.from({ length: TREND_DAYS }, (_, i) =>
    shiftDay(day, -(TREND_DAYS - 1 - i)),
  );

  return definitions.map((def) => {
    const rows = byCheck.get(def.id) ?? [];
    const frequency = def.frequency as CheckFrequency;

    const windowFloor = shiftDay(day, -(FREQUENCY_WINDOW_DAYS[frequency] - 1));
    const inWindow = rows.filter((r) => r.checkDate >= windowFloor);
    const today = rows.filter((r) => r.checkDate === day);

    // Rows arrive newest first, so the head of the window is the current one.
    const current = inWindow[0] ?? null;
    const dueToday = frequency === "WEEKDAYS" ? !isWeekend(day) : true;

    // The strip shows the day's verdict — a repeat after a failure is what the
    // day ended on, but a failure is never erased from the log itself.
    const trend = trendDays.map((d) => {
      const dayRows = rows.filter((r) => r.checkDate === d);
      return { date: d, outcome: (dayRows[0]?.outcome as CheckOutcome | undefined) ?? null };
    });

    const state: CheckBoardRow["state"] = !dueToday
      ? "NOT_DUE"
      : !current
        ? "OUTSTANDING"
        : current.outcome === "FAIL"
          ? "FAILED"
          : current.outcome === "MARGINAL"
            ? "MARGINAL"
            : "PASSED";

    return {
      id: def.id,
      name: def.name,
      kind: def.kind as "NUMERIC" | "PASS_FAIL",
      frequency,
      unit: def.unit,
      targetValue: def.targetValue,
      tolerance: def.tolerance,
      referenceStandard: def.referenceStandard,
      instructions: def.instructions,
      quarantineOnFail: def.quarantineOnFail,
      active: def.active,
      equipmentId: def.equipmentId,
      equipmentName: def.equipmentName,
      equipmentModel: def.equipmentModel,
      equipmentSerial: def.equipmentSerial,
      equipmentLocation: def.equipmentLocation,
      equipmentStatus: def.equipmentStatus,
      dueToday,
      current,
      today,
      trend,
      state,
    };
  });
}

/** Every result recorded against one check definition, newest first. */
export async function getCheckHistory(checkId: string, limit = 200): Promise<CheckResultRow[]> {
  const rows = await db
    .select({
      id: instrumentCheckResult.id,
      checkId: instrumentCheckResult.checkId,
      checkDate: instrumentCheckResult.checkDate,
      performedAt: instrumentCheckResult.performedAt,
      value: instrumentCheckResult.value,
      deviation: instrumentCheckResult.deviation,
      outcome: instrumentCheckResult.outcome,
      observation: instrumentCheckResult.observation,
      correctiveAction: instrumentCheckResult.correctiveAction,
      notes: instrumentCheckResult.notes,
      quarantined: instrumentCheckResult.quarantined,
      nonconformityId: instrumentCheckResult.nonconformityId,
      performedByName: userTable.name,
    })
    .from(instrumentCheckResult)
    .leftJoin(userTable, eq(instrumentCheckResult.performedBy, userTable.id))
    .where(eq(instrumentCheckResult.checkId, checkId))
    .orderBy(desc(instrumentCheckResult.checkDate), desc(instrumentCheckResult.performedAt))
    .limit(limit);

  return rows as CheckResultRow[];
}

/**
 * Adherence over a period: of the checks that were expected, how many were
 * actually performed. This is the number an assessor asks for, and the one a
 * laboratory is least able to produce from a paper logbook.
 */
/**
 * Adherence as a percentage, or `null` when there was nothing to adhere to.
 *
 * `0 of 0 expected` is not 100% adherence — it is a question that does not
 * apply yet, because no check is defined or none has fallen due within the
 * window. Reporting 100% there reads as "fully compliant" on a dashboard an
 * assessor is looking at, when the honest statement is "not yet applicable".
 * Exported so the evidence pack and the daily-checks board compute the same
 * answer from the same rule rather than each rounding this corner separately.
 */
export function computeAdherencePercent(expected: number, performed: number): number | null {
  if (expected === 0) return null;
  return Math.round((performed / expected) * 100);
}

export async function getCheckAdherence(
  organizationId: string,
  days = 30,
): Promise<{ expected: number; performed: number; failures: number; percent: number | null }> {
  const today = toDayString(new Date());
  const from = shiftDay(today, -(days - 1));

  const definitions = await db
    .select({
      id: instrumentCheck.id,
      frequency: instrumentCheck.frequency,
      createdAt: instrumentCheck.createdAt,
    })
    .from(instrumentCheck)
    .where(
      and(eq(instrumentCheck.organizationId, organizationId), eq(instrumentCheck.active, true)),
    );

  if (definitions.length === 0) return { expected: 0, performed: 0, failures: 0, percent: null };

  const rows = await db
    .select({
      checkId: instrumentCheckResult.checkId,
      checkDate: instrumentCheckResult.checkDate,
      outcome: instrumentCheckResult.outcome,
    })
    .from(instrumentCheckResult)
    .where(
      and(
        eq(instrumentCheckResult.organizationId, organizationId),
        gte(instrumentCheckResult.checkDate, from),
      ),
    );

  const performedDays = new Set(rows.map((r) => `${r.checkId}|${r.checkDate}`));
  const failures = rows.filter((r) => r.outcome === "FAIL").length;

  let expected = 0;
  let performed = 0;

  for (const def of definitions) {
    const frequency = def.frequency as CheckFrequency;
    // A check cannot have been missed before it was defined.
    const definedFrom = toDayString(new Date(def.createdAt));

    if (frequency === "DAILY" || frequency === "WEEKDAYS") {
      for (let i = 0; i < days; i++) {
        const day = shiftDay(today, -i);
        if (day < definedFrom) continue;
        if (frequency === "WEEKDAYS" && isWeekend(day)) continue;
        expected++;
        if (performedDays.has(`${def.id}|${day}`)) performed++;
      }
    } else {
      const windowDays = FREQUENCY_WINDOW_DAYS[frequency];
      for (let start = 0; start < days; start += windowDays) {
        const periodEnd = shiftDay(today, -start);
        const periodStart = shiftDay(today, -Math.min(start + windowDays - 1, days - 1));
        if (periodEnd < definedFrom) continue;
        expected++;
        const hit = rows.some(
          (r) => r.checkId === def.id && r.checkDate >= periodStart && r.checkDate <= periodEnd,
        );
        if (hit) performed++;
      }
    }
  }

  return {
    expected,
    performed,
    failures,
    percent: computeAdherencePercent(expected, performed),
  };
}
