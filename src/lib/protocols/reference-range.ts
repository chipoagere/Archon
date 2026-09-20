import type { ProtocolFieldReferenceRange, ProtocolStepField } from "@/src/lib/db/schema";

/**
 * Flag a result against its field's reference range.
 *
 * "normal" / "abnormal" covers both senses labs use interchangeably —
 * in-range vs out-of-range for a number, negative vs positive for a
 * categorical result. `null` means the field carries no range (most fields:
 * instrument settings, free text) or the value can't be evaluated yet
 * (empty, or non-numeric where a number is expected) — callers should render
 * nothing rather than a false "normal".
 */
export function evaluateReferenceRange(
  field: ProtocolStepField,
  value: unknown,
): "normal" | "abnormal" | null {
  const range = field.referenceRange;
  if (!range) return null;
  if (value === undefined || value === null || value === "") return null;

  if (field.type === "select") {
    if (!range.normalValues || range.normalValues.length === 0) return null;
    return range.normalValues.includes(String(value)) ? "normal" : "abnormal";
  }

  const numeric = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(numeric)) return null;
  if (range.min === undefined && range.max === undefined) return null;

  const aboveMin = range.min === undefined || numeric >= range.min;
  const belowMax = range.max === undefined || numeric <= range.max;
  return aboveMin && belowMax ? "normal" : "abnormal";
}

/** Human-readable range, for display next to a result — "4.5–8" or "≥ 0". */
export function formatReferenceRange(range: ProtocolFieldReferenceRange, unit?: string): string {
  const u = unit ? ` ${unit}` : "";
  if (range.normalValues?.length) return range.normalValues.join(" / ");
  if (range.min !== undefined && range.max !== undefined) return `${range.min}–${range.max}${u}`;
  if (range.min !== undefined) return `≥ ${range.min}${u}`;
  if (range.max !== undefined) return `≤ ${range.max}${u}`;
  return "—";
}
