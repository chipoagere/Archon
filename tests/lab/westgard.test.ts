import { describe, expect, it } from "vitest";
import { evaluateRun, runRejected, type QcPoint } from "@/src/lib/lab/westgard";

const MEAN = "100";
const SD = "2"; // so ±1SD=98/102, ±2SD=96/104, ±3SD=94/106

function point(id: string, value: string, overrides: Partial<QcPoint> = {}): QcPoint {
  return {
    id,
    level: "1",
    lot: "LOT-A",
    runId: "RUN-1",
    value,
    mean: MEAN,
    sd: SD,
    timestamp: new Date("2026-01-01T00:00:00Z"),
    ...overrides,
  };
}

describe("Westgard — boundary exactness", () => {
  it("a value exactly on the +2SD boundary is tier 1 (not 2) — it must strictly exceed, not merely reach", () => {
    const [r] = evaluateRun([point("p1", "104")], []);
    expect(r.tier).toBe(1);
    expect(r.violations.some((v) => v.rule === "1-2s")).toBe(false);
  });

  it("a value one unit short of +2SD is tier 1, not tier 2", () => {
    const [r] = evaluateRun([point("p1", "103.999999")], []);
    expect(r.tier).toBe(1);
  });

  it("a value exactly one SCALE unit over +2SD is tier 2 and triggers 1-2s", () => {
    const [r] = evaluateRun([point("p1", "104.000001")], []);
    expect(r.tier).toBe(2);
    expect(r.violations.some((v) => v.rule === "1-2s")).toBe(true);
    expect(r.severity).toBe("warning");
  });
});

describe("1-2s / 1-3s — single point", () => {
  it("within ±1SD is tier 0 and clean", () => {
    const [r] = evaluateRun([point("p1", "101")], []);
    expect(r.tier).toBe(0);
    expect(r.severity).toBe("none");
  });

  it("exceeding +2SD but not +3SD is a 1-2s warning", () => {
    const [r] = evaluateRun([point("p1", "105")], []);
    expect(r.violations).toEqual([{ rule: "1-2s", severity: "warning", pointIds: ["p1"] }]);
    expect(r.severity).toBe("warning");
  });

  it("exceeding -3SD is a 1-3s reject", () => {
    const [r] = evaluateRun([point("p1", "93")], []);
    expect(r.violations.some((v) => v.rule === "1-3s" && v.severity === "reject")).toBe(true);
    expect(r.severity).toBe("reject");
  });

  it("exceeding -3SD does NOT also separately report 1-2s on the same point", () => {
    const [r] = evaluateRun([point("p1", "93")], []);
    expect(r.violations.some((v) => v.rule === "1-2s")).toBe(false);
  });
});

describe("R-4s — range across levels within one run", () => {
  it("one level above +2SD and another below -2SD in the same run rejects both", () => {
    const run = [
      point("L1", "105", { level: "1" }),
      point("L2", "95", { level: "2" }),
    ];
    const [a, b] = evaluateRun(run, []);
    expect(a.violations.some((v) => v.rule === "R-4s")).toBe(true);
    expect(b.violations.some((v) => v.rule === "R-4s")).toBe(true);
    expect(a.severity).toBe("reject");
    expect(b.severity).toBe("reject");
  });

  it("does not fire for a single level alone, even with a wide swing recorded as one point", () => {
    const [r] = evaluateRun([point("L1", "105", { level: "1" })], []);
    expect(r.violations.some((v) => v.rule === "R-4s")).toBe(false);
  });

  it("does not fire when both levels are on the same side", () => {
    const run = [point("L1", "105", { level: "1" }), point("L2", "106", { level: "2" })];
    const [a, b] = evaluateRun(run, []);
    expect(a.violations.some((v) => v.rule === "R-4s")).toBe(false);
    expect(b.violations.some((v) => v.rule === "R-4s")).toBe(false);
  });
});

describe("2-2s — cross-level within a run, and same-level across runs", () => {
  it("two different levels in the same run both exceeding +2SD rejects both", () => {
    const run = [point("L1", "105", { level: "1" }), point("L2", "106", { level: "2" })];
    const [a, b] = evaluateRun(run, []);
    expect(a.violations.some((v) => v.rule === "2-2s")).toBe(true);
    expect(b.violations.some((v) => v.rule === "2-2s")).toBe(true);
  });

  it("the same level exceeding the same +2SD side two runs in a row rejects both points", () => {
    const history = [point("prev", "105", { timestamp: new Date("2025-12-31T00:00:00Z") })];
    const [current] = evaluateRun([point("now", "106")], history);
    expect(current.violations.some((v) => v.rule === "2-2s" && v.pointIds.includes("prev"))).toBe(true);
  });

  it("does not fire same-level-across-runs when the sides differ", () => {
    const history = [point("prev", "105", { timestamp: new Date("2025-12-31T00:00:00Z") })]; // above
    const [current] = evaluateRun([point("now", "95")], history); // below
    expect(current.violations.some((v) => v.rule === "2-2s")).toBe(false);
  });

  it("does not fire same-level-across-runs across a lot change", () => {
    const history = [point("prev", "105", { lot: "LOT-OLD", timestamp: new Date("2025-12-31T00:00:00Z") })];
    const [current] = evaluateRun([point("now", "106", { lot: "LOT-NEW" })], history);
    expect(current.violations.some((v) => v.rule === "2-2s")).toBe(false);
  });
});

describe("4-1s — four consecutive same-level, same-lot points on the same +1SD/-1SD side", () => {
  const base = new Date("2026-01-01T00:00:00Z");
  function at(i: number) {
    return new Date(base.getTime() + i * 1000);
  }

  it("rejects when the current point completes a run of four above +1SD", () => {
    const history = [
      point("h0", "99", { timestamp: at(0) }), // older than the last 3 — must not matter
      point("h1", "103", { timestamp: at(1) }), // >102
      point("h2", "103", { timestamp: at(2) }),
      point("h3", "103", { timestamp: at(3) }),
    ];
    const [current] = evaluateRun([point("now", "103", { timestamp: at(4) })], history);
    expect(current.violations.some((v) => v.rule === "4-1s")).toBe(true);
    expect(current.violations.find((v) => v.rule === "4-1s")!.pointIds).toEqual(["h1", "h2", "h3", "now"]);
  });

  it("does not reject with only three consecutive points over +1SD", () => {
    const history = [point("h3", "103", { timestamp: at(2) }), point("h4", "103", { timestamp: at(3) })];
    const [current] = evaluateRun([point("now", "103", { timestamp: at(4) })], history);
    expect(current.violations.some((v) => v.rule === "4-1s")).toBe(false);
  });

  it("does not reject when the four points are not all on the same side", () => {
    const history = [
      point("h1", "103", { timestamp: at(0) }),
      point("h2", "103", { timestamp: at(1) }),
      point("h3", "97", { timestamp: at(2) }), // below -1SD, breaks the run
    ];
    const [current] = evaluateRun([point("now", "103", { timestamp: at(3) })], history);
    expect(current.violations.some((v) => v.rule === "4-1s")).toBe(false);
  });

  it("resets across a lot change", () => {
    const history = [
      point("h1", "103", { lot: "OLD", timestamp: at(0) }),
      point("h2", "103", { lot: "OLD", timestamp: at(1) }),
      point("h3", "103", { lot: "OLD", timestamp: at(2) }),
    ];
    const [current] = evaluateRun([point("now", "103", { lot: "NEW", timestamp: at(3) })], history);
    expect(current.violations.some((v) => v.rule === "4-1s")).toBe(false);
  });
});

describe("10x — ten consecutive same-level, same-lot points on the same side of the mean", () => {
  const base = new Date("2026-01-01T00:00:00Z");
  function nine() {
    return Array.from({ length: 9 }, (_, i) =>
      point(`h${i}`, "100.5", { timestamp: new Date(base.getTime() + i * 1000) }),
    );
  }

  it("rejects on the tenth consecutive point above the mean, even with no SD at all", () => {
    const history = nine().map((p) => ({ ...p, sd: null }));
    const [current] = evaluateRun(
      [point("now", "100.1", { sd: null, timestamp: new Date(base.getTime() + 9000) })],
      history,
    );
    expect(current.violations.some((v) => v.rule === "10x")).toBe(true);
    expect(current.violations.find((v) => v.rule === "10x")!.pointIds).toHaveLength(10);
  });

  it("does not reject with only nine consecutive points on the same side", () => {
    const history = nine().slice(0, 8);
    const [current] = evaluateRun([point("now", "100.1", { timestamp: new Date(base.getTime() + 9000) })], history);
    expect(current.violations.some((v) => v.rule === "10x")).toBe(false);
  });

  it("a point exactly on the mean breaks the streak rather than counting toward either side", () => {
    const history = [
      ...nine(),
      point("onmean", "100", { timestamp: new Date(base.getTime() + 9000) }),
    ];
    const [current] = evaluateRun([point("now", "100.1", { timestamp: new Date(base.getTime() + 10000) })], history);
    expect(current.violations.some((v) => v.rule === "10x")).toBe(false);
  });
});

describe("SD of zero or missing", () => {
  it("is not evaluable for SD-based rules, but 10x still applies using side alone", () => {
    const [r] = evaluateRun([point("p1", "105", { sd: "0" })], []);
    expect(r.evaluable).toBe(false);
    expect(r.tier).toBeNull();
    expect(r.side).toBe("above");
    expect(r.violations.some((v) => v.rule !== "10x")).toBe(false);
  });

  it("treats a missing sd the same as zero", () => {
    const [r] = evaluateRun([point("p1", "105", { sd: null })], []);
    expect(r.evaluable).toBe(false);
  });
});

describe("a run with a single level", () => {
  it("evaluates 1-2s/1-3s/4-1s/10x normally; R-4s and cross-level 2-2s simply never fire", () => {
    const [r] = evaluateRun([point("solo", "105")], []);
    expect(r.violations.some((v) => v.rule === "R-4s")).toBe(false);
    expect(r.violations.some((v) => v.rule === "2-2s")).toBe(false);
    expect(r.violations.some((v) => v.rule === "1-2s")).toBe(true);
  });
});

describe("runRejected", () => {
  it("is true only when some point carries a reject-severity violation", () => {
    const clean = evaluateRun([point("p1", "100")], []);
    expect(runRejected(clean)).toBe(false);

    const warned = evaluateRun([point("p1", "105")], []);
    expect(runRejected(warned)).toBe(false);

    const rejected = evaluateRun([point("p1", "93")], []);
    expect(runRejected(rejected)).toBe(true);
  });
});
