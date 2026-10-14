/**
 * Reference-range selection and result flagging.
 *
 * Two separate jobs, deliberately separated:
 *
 *   `selectReferenceRange` — *which* range applies to this patient, chosen from
 *      the test's stratified list using the patient's sex and age at collection
 *   `flagResult`           — what the value is, judged against that range
 *
 * The split matters because the chosen range is stored on the result row (see
 * `sampleResult`), so a report reprinted in five years reproduces the range
 * that was actually applied rather than whatever the admin has since retuned
 * the test to.
 *
 * Pure: no database, no session. Everything the judgement depends on is an
 * argument, which is what makes the same code usable in the browser for a live
 * badge and on the server for the value that gets stored.
 */

import type { LabTest, PatientSex, ResultFlag, TestReferenceRange } from "@/src/lib/db/schema";

/** Age in whole days. `null` when the date of birth is unknown. */
export function ageInDays(dateOfBirth: string | Date | null | undefined, at: Date = new Date()): number | null {
  if (!dateOfBirth) return null;
  const dob = typeof dateOfBirth === "string" ? new Date(dateOfBirth) : dateOfBirth;
  if (Number.isNaN(dob.getTime())) return null;
  const ms = at.getTime() - dob.getTime();
  if (ms < 0) return null;
  return Math.floor(ms / 86_400_000);
}

/** Age in whole years, for display. */
export function ageInYears(dateOfBirth: string | Date | null | undefined, at: Date = new Date()): number | null {
  const days = ageInDays(dateOfBirth, at);
  return days === null ? null : Math.floor(days / 365.25);
}

/** "4 d", "7 mo", "34 y" — how a laboratory writes an age on a worksheet. */
export function formatAge(dateOfBirth: string | Date | null | undefined, at: Date = new Date()): string {
  const days = ageInDays(dateOfBirth, at);
  if (days === null) return "Age unknown";
  if (days < 31) return `${days} d`;
  if (days < 365) return `${Math.floor(days / 30.44)} mo`;
  return `${Math.floor(days / 365.25)} y`;
}

/**
 * The standard age bands of a clinical laboratory, offered in the range editor
 * so an administrator does not have to work out that "29 days to 1 year" is
 * 29–365 days every time they add a test.
 */
export const AGE_BANDS: { label: string; ageMinDays: number; ageMaxDays?: number }[] = [
  { label: "0 – 28 days", ageMinDays: 0, ageMaxDays: 28 },
  { label: "29 days – 1 year", ageMinDays: 29, ageMaxDays: 365 },
  { label: "1 – 5 years", ageMinDays: 366, ageMaxDays: 1826 },
  { label: "5 – 12 years", ageMinDays: 1827, ageMaxDays: 4383 },
  { label: "12 – 18 years", ageMinDays: 4384, ageMaxDays: 6574 },
  { label: "18 years and over", ageMinDays: 6575 },
  { label: "Any age", ageMinDays: 0 },
];

export type PatientForRange = {
  sex: PatientSex;
  dateOfBirth: string | Date | null;
};

/**
 * Pick the range that applies, most specific first.
 *
 * Specificity is scored rather than ordered by position, because an
 * administrator adding "adult male" after "any" should not have to remember to
 * move it above the fallback — a sex-specific, age-bounded range always beats a
 * general one. A range naming a sex the patient is not is never used; a range
 * naming an age band the patient is outside of is never used. If nothing
 * matches, the result carries no range and is flagged NOT_EVALUATED, which is
 * honest: this laboratory has not said what normal means for this patient.
 */
export function selectReferenceRange(
  ranges: TestReferenceRange[],
  patient: PatientForRange | null,
  at: Date = new Date(),
): TestReferenceRange | null {
  if (!ranges || ranges.length === 0) return null;

  const sex = patient?.sex ?? "UNKNOWN";
  const days = ageInDays(patient?.dateOfBirth ?? null, at);

  let best: TestReferenceRange | null = null;
  let bestScore = -1;

  for (const range of ranges) {
    let score = 0;

    if (range.sex !== "ANY") {
      // A sexed range cannot be applied to a patient of unknown sex: guessing
      // would silently pick one of two different normals.
      if (sex === "UNKNOWN" || range.sex !== sex) continue;
      score += 2;
    }

    const hasAgeBound = range.ageMinDays !== undefined || range.ageMaxDays !== undefined;
    if (hasAgeBound) {
      if (days === null) continue;
      if (range.ageMinDays !== undefined && days < range.ageMinDays) continue;
      if (range.ageMaxDays !== undefined && days > range.ageMaxDays) continue;
      score += 1;
    }

    if (score > bestScore) {
      best = range;
      bestScore = score;
    }
  }

  return best;
}

/** The parts of a test this module judges against. */
export type TestForFlagging = Pick<
  LabTest,
  "resultType" | "abnormalOptions" | "referenceRanges" | "unit" | "precision"
>;

export type FlagOutcome = {
  flag: ResultFlag;
  /** The range applied, copied onto the result row. Null when none applied. */
  range: TestReferenceRange | null;
  /** How the range reads beside the result — "13.5–17.5 g/dL". */
  rangeLabel: string | null;
};

const NOT_EVALUATED: FlagOutcome = { flag: "NOT_EVALUATED", range: null, rangeLabel: null };

/**
 * Judge one result.
 *
 * Numeric: below low is L, above high is H, and outside a critical bound
 * supersedes both as CRITICAL_LOW / CRITICAL_HIGH — a panic value must not be
 * reported as a merely low one.
 *
 * Qualitative: flagging applies only where the administrator marked specific
 * options abnormal. "No growth" is not normal because Archon recognised the
 * phrase; it is normal because this laboratory did not list it as abnormal.
 */
export function flagResult(
  test: TestForFlagging,
  value: unknown,
  patient: PatientForRange | null,
  at: Date = new Date(),
): FlagOutcome {
  if (value === null || value === undefined || value === "") return NOT_EVALUATED;

  if (test.resultType === "SELECT" || test.resultType === "MULTISELECT" || test.resultType === "TEXT" || test.resultType === "TEXTAREA") {
    const abnormal = test.abnormalOptions ?? [];
    if (abnormal.length === 0) return NOT_EVALUATED;
    const chosen = Array.isArray(value) ? value.map(String) : [String(value)];
    const hit = chosen.some((c) => abnormal.includes(c));
    return { flag: hit ? "ABNORMAL" : "NORMAL", range: null, rangeLabel: null };
  }

  if (test.resultType === "CHECKBOX") {
    const abnormal = test.abnormalOptions ?? [];
    if (abnormal.length === 0) return NOT_EVALUATED;
    const asLabel = value ? "Yes" : "No";
    return {
      flag: abnormal.includes(asLabel) ? "ABNORMAL" : "NORMAL",
      range: null,
      rangeLabel: null,
    };
  }

  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return NOT_EVALUATED;

  const range = selectReferenceRange(test.referenceRanges ?? [], patient, at);
  if (!range) return NOT_EVALUATED;

  const label = formatRange(range, test.unit);

  if (range.criticalLow !== undefined && numeric < range.criticalLow) {
    return { flag: "CRITICAL_LOW", range, rangeLabel: label };
  }
  if (range.criticalHigh !== undefined && numeric > range.criticalHigh) {
    return { flag: "CRITICAL_HIGH", range, rangeLabel: label };
  }
  if (range.low !== undefined && numeric < range.low) {
    return { flag: "LOW", range, rangeLabel: label };
  }
  if (range.high !== undefined && numeric > range.high) {
    return { flag: "HIGH", range, rangeLabel: label };
  }
  if (range.low === undefined && range.high === undefined) {
    // Criticals only: inside them is as much as this range can say.
    return { flag: "NORMAL", range, rangeLabel: label };
  }
  return { flag: "NORMAL", range, rangeLabel: label };
}

/** "13.5–17.5 g/dL", "≤ 40 U/L", "≥ 0". */
export function formatRange(range: TestReferenceRange, unit?: string | null): string {
  const u = unit ? ` ${unit}` : "";
  if (range.low !== undefined && range.high !== undefined) return `${range.low}–${range.high}${u}`;
  if (range.low !== undefined) return `≥ ${range.low}${u}`;
  if (range.high !== undefined) return `≤ ${range.high}${u}`;
  if (range.criticalLow !== undefined && range.criticalHigh !== undefined) {
    return `critical outside ${range.criticalLow}–${range.criticalHigh}${u}`;
  }
  return "—";
}

/** Who a range is for — "Adult male", "0 – 28 days". For the admin list. */
export function describeRangePopulation(range: TestReferenceRange): string {
  const parts: string[] = [];
  if (range.sex === "MALE") parts.push("Male");
  else if (range.sex === "FEMALE") parts.push("Female");

  const band = AGE_BANDS.find(
    (b) => b.ageMinDays === range.ageMinDays && b.ageMaxDays === range.ageMaxDays,
  );
  if (band && band.label !== "Any age") parts.push(band.label);
  else if (range.ageMinDays !== undefined || range.ageMaxDays !== undefined) {
    const from = range.ageMinDays ?? 0;
    const to = range.ageMaxDays;
    parts.push(to === undefined ? `${from} days and over` : `${from}–${to} days`);
  }

  return parts.length ? parts.join(", ") : "Everyone";
}

export const FLAG_LABELS: Record<ResultFlag, string> = {
  NORMAL: "Normal",
  LOW: "Low",
  HIGH: "High",
  CRITICAL_LOW: "Critical low",
  CRITICAL_HIGH: "Critical high",
  ABNORMAL: "Abnormal",
  NOT_EVALUATED: "Not evaluated",
};

/** The one-letter mark a laboratory prints beside a result. */
export const FLAG_MARKS: Record<ResultFlag, string> = {
  NORMAL: "N",
  LOW: "L",
  HIGH: "H",
  CRITICAL_LOW: "LL",
  CRITICAL_HIGH: "HH",
  ABNORMAL: "A",
  NOT_EVALUATED: "",
};

export function isCritical(flag: ResultFlag): boolean {
  return flag === "CRITICAL_LOW" || flag === "CRITICAL_HIGH";
}

export function isOutOfRange(flag: ResultFlag): boolean {
  return flag !== "NORMAL" && flag !== "NOT_EVALUATED";
}
