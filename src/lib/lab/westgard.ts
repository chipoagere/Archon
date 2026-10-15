/**
 * Westgard multirule evaluation for internal quality control — ISO 15189
 * §7.3.7.2.
 *
 * Deterministic and SD-exact: every "exceeds mean ± kSD" test is a strict
 * decimal comparison against `boundary(mean, sd, k)` (see decimal.ts), never
 * a float division into a z-score, so a control sitting exactly on a limit
 * reads as exactly on it, not nudged one side or the other by binary
 * rounding.
 *
 * Lot changes reset history for every rule — a new lot's controls are not
 * compared against the old lot's run of points, since a lot change is
 * itself usually the explanation for a shift. Each rule below filters its
 * own history to the current point's lot before looking for a run.
 */

import { boundary, gtD, ltD, subD, toDecimal, type Decimal } from "./decimal";

export type WestgardRule = "1-2s" | "1-3s" | "2-2s" | "R-4s" | "4-1s" | "10x";
export type RuleSeverity = "warning" | "reject";
export type Side = "above" | "below" | "on";

export interface QcPoint {
  id: string;
  level: string;
  lot: string;
  /** Points sharing a `runId` were measured together — cross-level rules look within one run. */
  runId: string;
  value: string;
  mean: string;
  /** "0", null, or omitted — not evaluable; see `evaluable` on the result. */
  sd?: string | null;
  timestamp: Date;
}

export interface RuleViolation {
  rule: WestgardRule;
  severity: RuleSeverity;
  /** Every point (by id) this particular violation is about, current point included. */
  pointIds: string[];
}

export interface PointEvaluation {
  pointId: string;
  /** False when SD is zero or missing — no SD-based rule can be evaluated; only `10x` still can. */
  evaluable: boolean;
  side: Side;
  /** Highest SD multiple strictly exceeded (0, 1, 2 or 3); null when not evaluable. */
  tier: 0 | 1 | 2 | 3 | null;
  violations: RuleViolation[];
  /** "reject" if any reject-severity rule fired, else "warning" if any warning rule fired, else "none". */
  severity: RuleSeverity | "none";
}

interface Parsed {
  point: QcPoint;
  value: Decimal;
  mean: Decimal;
  sd: Decimal | null;
  side: Side;
  tier: 0 | 1 | 2 | 3 | null;
}

function sideOf(value: Decimal, mean: Decimal): Side {
  if (gtD(value, mean)) return "above";
  if (ltD(value, mean)) return "below";
  return "on";
}

function tierOf(value: Decimal, mean: Decimal, sd: Decimal | null, side: Side): 0 | 1 | 2 | 3 | null {
  if (sd === null || sd <= 0n) return null;
  if (side === "on") return 0;
  for (const k of [3, 2, 1] as const) {
    const limit = side === "above" ? boundary(mean, sd, k) : boundary(mean, sd, -k);
    const exceeds = side === "above" ? gtD(value, limit) : ltD(value, limit);
    if (exceeds) return k;
  }
  return 0;
}

function parse(point: QcPoint): Parsed {
  const value = toDecimal(point.value);
  const mean = toDecimal(point.mean);
  const sdRaw = point.sd;
  const sd = sdRaw === null || sdRaw === undefined || sdRaw === "" ? null : toDecimal(sdRaw);
  const side = sideOf(value, mean);
  const tier = tierOf(value, mean, sd, side);
  return { point, value, mean, sd, side, tier };
}

/** Same-lot history for one level, filtered to the point's lot, oldest first, most recent last. */
function sameLevelLotHistory(history: Parsed[], level: string, lot: string): Parsed[] {
  return history
    .filter((p) => p.point.level === level && p.point.lot === lot)
    .sort((a, b) => a.point.timestamp.getTime() - b.point.timestamp.getTime());
}

/**
 * Evaluates one run (one or more levels measured together) against prior
 * history for the same analyte and instrument — the caller is responsible
 * for having already scoped both lists to one analyte+instrument; this
 * module has no notion of either.
 */
export function evaluateRun(runPoints: QcPoint[], priorHistory: QcPoint[]): PointEvaluation[] {
  const run = runPoints.map(parse);
  const history = priorHistory.map(parse);

  const results = new Map<string, PointEvaluation>();
  for (const p of run) {
    results.set(p.point.id, {
      pointId: p.point.id,
      evaluable: p.tier !== null,
      side: p.side,
      tier: p.tier,
      violations: [],
      severity: "none",
    });
  }

  function addViolation(rule: WestgardRule, severity: RuleSeverity, pointIds: string[]): void {
    for (const id of pointIds) {
      const r = results.get(id);
      if (!r) continue;
      r.violations.push({ rule, severity, pointIds });
      if (severity === "reject") r.severity = "reject";
      else if (r.severity === "none") r.severity = "warning";
    }
  }

  // 1-2s (warning) / 1-3s (reject) — single point against its own limits.
  for (const p of run) {
    if (p.tier === null) continue;
    if (p.tier >= 3) addViolation("1-3s", "reject", [p.point.id]);
    else if (p.tier >= 2) addViolation("1-2s", "warning", [p.point.id]);
  }

  // R-4s (reject) — within this run, one level exceeds +2SD and another exceeds -2SD.
  const above2 = run.filter((p) => p.tier !== null && p.tier >= 2 && p.side === "above");
  const below2 = run.filter((p) => p.tier !== null && p.tier >= 2 && p.side === "below");
  for (const a of above2) {
    for (const b of below2) {
      if (a.point.level !== b.point.level) {
        addViolation("R-4s", "reject", [a.point.id, b.point.id]);
      }
    }
  }

  // 2-2s (reject) — two different levels in this run both exceed the same
  // +2SD or -2SD side.
  for (const side of ["above", "below"] as const) {
    const sameSide = run.filter((p) => p.tier !== null && p.tier >= 2 && p.side === side);
    for (let i = 0; i < sameSide.length; i++) {
      for (let j = i + 1; j < sameSide.length; j++) {
        if (sameSide[i].point.level !== sameSide[j].point.level) {
          addViolation("2-2s", "reject", [sameSide[i].point.id, sameSide[j].point.id]);
        }
      }
    }
  }

  // 2-2s (reject) — the same level, same lot, two runs in a row on the same
  // +2SD or -2SD side (the current run's point and the immediately
  // preceding same-level/lot point in history).
  for (const p of run) {
    if (p.tier === null || p.tier < 2) continue;
    const priorSameLevel = sameLevelLotHistory(history, p.point.level, p.point.lot);
    const previous = priorSameLevel[priorSameLevel.length - 1];
    if (previous && previous.tier !== null && previous.tier >= 2 && previous.side === p.side) {
      addViolation("2-2s", "reject", [previous.point.id, p.point.id]);
    }
  }

  // 4-1s (reject) — four consecutive same-level, same-lot points (history +
  // this run's point) all exceed the same +1SD or -1SD side.
  for (const p of run) {
    if (p.tier === null) continue;
    const priorSameLevel = sameLevelLotHistory(history, p.point.level, p.point.lot);
    const lastThree = priorSameLevel.slice(-3);
    const four = [...lastThree, p];
    if (four.length === 4 && four.every((q) => q.tier !== null && q.tier >= 1 && q.side === p.side)) {
      addViolation(
        "4-1s",
        "reject",
        four.map((q) => q.point.id),
      );
    }
  }

  // 10x (reject) — ten consecutive same-level, same-lot points fall on the
  // same side of the mean, regardless of magnitude. Needs only `side`, so
  // it still applies to a point with no SD configured.
  for (const p of run) {
    if (p.side === "on") continue;
    const priorSameLevel = sameLevelLotHistory(history, p.point.level, p.point.lot);
    const lastNine = priorSameLevel.slice(-9);
    const ten = [...lastNine, p];
    if (ten.length === 10 && ten.every((q) => q.side === p.side)) {
      addViolation(
        "10x",
        "reject",
        ten.map((q) => q.point.id),
      );
    }
  }

  return [...results.values()];
}

/** True if any point in the run has a reject-severity violation. */
export function runRejected(evaluations: PointEvaluation[]): boolean {
  return evaluations.some((e) => e.severity === "reject");
}

/** The coefficient of variation, as a percentage string, or null if the mean is zero. */
export function coefficientOfVariation(values: string[]): string | null {
  if (values.length === 0) return null;
  const decimals = values.map(toDecimal);
  const n = decimals.length;
  const sum = decimals.reduce((a, b) => a + b, 0n);
  const meanScaled = sum / BigInt(n); // integer division is acceptable for a display-only CV
  if (meanScaled === 0n) return null;
  const varianceNumerator = decimals.reduce((acc, d) => {
    const diff = subD(d, meanScaled);
    return acc + diff * diff;
  }, 0n);
  // All of the above stays in the module's fixed-point scale throughout;
  // the final ratio for display only is where we drop to a float.
  const variance = Number(varianceNumerator) / n / 10 ** 12; // undo the double scaling from squaring
  const sd = Math.sqrt(Math.max(variance, 0));
  const meanNum = Number(meanScaled) / 10 ** 6;
  if (meanNum === 0) return null;
  return ((sd / Math.abs(meanNum)) * 100).toFixed(2);
}
