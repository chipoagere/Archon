/**
 * Minimal exact-decimal arithmetic for laboratory numeric values.
 *
 * `number` (IEEE 754 double) cannot represent most decimal fractions exactly
 * — 0.1 + 0.2 !== 0.3 — which is a real risk for a control value sitting
 * exactly on a Westgard boundary (e.g. a limit of mean ± 2.00 SD): a float
 * rounding error could misclassify a point that should read as exactly on
 * the line. This module represents a decimal as a `bigint` scaled by a fixed
 * number of places, so addition, subtraction, scaling by a small integer,
 * and comparison are all exact — no floating point involved at any step.
 *
 * Division is deliberately not provided: computing a Westgard z-score via
 * division would reintroduce the exact problem this module exists to avoid.
 * `boundary()` computes `mean ± k*SD` instead, which only needs multiply and
 * add/subtract, and a result is compared directly against that boundary.
 */

const SCALE = 6;
const FACTOR = 10n ** BigInt(SCALE);

/** A decimal value, represented as an integer scaled by 10^SCALE. */
export type Decimal = bigint;

function assertFinite(input: string): void {
  if (!/^-?\d+(\.\d+)?$/.test(input.trim())) {
    throw new Error(`"${input}" is not a plain decimal number.`);
  }
}

/** Parses a decimal string (or a finite JS number) into exact scaled form. */
export function toDecimal(value: string | number): Decimal {
  const str = typeof value === "number" ? value.toString() : value.trim();
  if (typeof value === "number" && !Number.isFinite(value)) {
    throw new Error("Not a finite number.");
  }
  assertFinite(str);

  const neg = str.startsWith("-");
  const abs = neg ? str.slice(1) : str;
  const [intPart, fracPart = ""] = abs.split(".");
  const fracPadded = (fracPart + "0".repeat(SCALE)).slice(0, SCALE);
  const extraDigits = fracPart.slice(SCALE);
  // Truncate rather than round beyond the configured scale — silent rounding
  // of a laboratory value is worse than a slightly short precision; if this
  // ever matters in practice, raise SCALE instead of rounding here.
  void extraDigits;
  const n = BigInt(intPart || "0") * FACTOR + BigInt(fracPadded || "0");
  return neg ? -n : n;
}

/** Renders a scaled decimal back to a plain decimal string. */
export function fromDecimal(d: Decimal): string {
  const neg = d < 0n;
  const abs = neg ? -d : d;
  const intPart = abs / FACTOR;
  const fracPart = abs % FACTOR;
  const frac = fracPart.toString().padStart(SCALE, "0").replace(/0+$/, "");
  return `${neg ? "-" : ""}${intPart.toString()}${frac ? "." + frac : ""}`;
}

export function addD(a: Decimal, b: Decimal): Decimal {
  return a + b;
}

export function subD(a: Decimal, b: Decimal): Decimal {
  return a - b;
}

/** Multiplies a decimal by a small non-negative integer — exact, no rounding. */
export function mulByInt(a: Decimal, k: number): Decimal {
  if (!Number.isInteger(k)) throw new Error("mulByInt requires an integer multiplier.");
  return a * BigInt(k);
}

export function gtD(a: Decimal, b: Decimal): boolean {
  return a > b;
}

export function ltD(a: Decimal, b: Decimal): boolean {
  return a < b;
}

export function eqD(a: Decimal, b: Decimal): boolean {
  return a === b;
}

/** `mean + k*SD` (or `mean - k*SD` for a negative `k`) — exact. */
export function boundary(mean: Decimal, sd: Decimal, k: number): Decimal {
  return addD(mean, mulByInt(sd, k));
}
