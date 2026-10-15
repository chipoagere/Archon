import { describe, expect, it } from "vitest";
import { addD, boundary, eqD, fromDecimal, gtD, ltD, mulByInt, subD, toDecimal } from "@/src/lib/lab/decimal";

describe("decimal", () => {
  it("round-trips a plain decimal string", () => {
    expect(fromDecimal(toDecimal("12.34"))).toBe("12.34");
    expect(fromDecimal(toDecimal("-0.5"))).toBe("-0.5");
    expect(fromDecimal(toDecimal("100"))).toBe("100");
  });

  it("is exact where float arithmetic is not — 0.1 + 0.2", () => {
    expect(0.1 + 0.2 === 0.3).toBe(false); // the float problem this module avoids
    const sum = addD(toDecimal("0.1"), toDecimal("0.2"));
    expect(fromDecimal(sum)).toBe("0.3");
  });

  it("adds and subtracts exactly", () => {
    expect(fromDecimal(addD(toDecimal("1.5"), toDecimal("2.25")))).toBe("3.75");
    expect(fromDecimal(subD(toDecimal("5"), toDecimal("1.1")))).toBe("3.9");
  });

  it("multiplies by a small integer exactly", () => {
    expect(fromDecimal(mulByInt(toDecimal("2.2"), 3))).toBe("6.6");
  });

  it("rejects a non-integer multiplier", () => {
    expect(() => mulByInt(toDecimal("1"), 1.5)).toThrow();
  });

  it("computes mean ± k*SD exactly, including a value that lands exactly on the boundary", () => {
    const mean = toDecimal("100");
    const sd = toDecimal("2");
    expect(fromDecimal(boundary(mean, sd, 2))).toBe("104");
    expect(fromDecimal(boundary(mean, sd, -2))).toBe("96");

    // A value of exactly 104 must compare equal to, not greater than, the
    // +2SD boundary — the whole point of doing this without float division.
    const onBoundary = toDecimal("104");
    expect(eqD(onBoundary, boundary(mean, sd, 2))).toBe(true);
    expect(gtD(onBoundary, boundary(mean, sd, 2))).toBe(false);
  });

  it("strict comparisons distinguish exceeding from merely reaching a boundary", () => {
    const limit = toDecimal("10");
    expect(gtD(toDecimal("10.000001"), limit)).toBe(true);
    expect(gtD(toDecimal("10"), limit)).toBe(false);
    expect(ltD(toDecimal("9.999999"), limit)).toBe(true);
    expect(ltD(toDecimal("10"), limit)).toBe(false);
  });

  it("rejects malformed input rather than silently coercing it", () => {
    expect(() => toDecimal("abc")).toThrow();
    expect(() => toDecimal("1.2.3")).toThrow();
    expect(() => toDecimal(Number.POSITIVE_INFINITY)).toThrow();
  });
});
