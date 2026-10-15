/**
 * Readiness scoring and the badge-label honesty rule.
 *
 * `evidencedScore` is pure — hand-built `FrameworkReadiness` shapes, no
 * database. The badge-label behaviour (never show plain "Satisfied" for a
 * requirement a system setting cannot actually satisfy, e.g. impartiality)
 * depends on `assessReadiness`'s fact collection and attestation lookup, so
 * that half runs against the real test database, the same way the audit
 * chain suite does.
 */

import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { assessReadiness, evidencedScore, type FrameworkReadiness } from "@/src/lib/compliance/readiness";
import {
  attestCompliant,
  adoptFramework,
  cleanupAllComplianceTestData,
  cleanupComplianceOrg,
  createComplianceTestOrg,
  type TestOrg,
} from "../helpers/compliance-fixture";

function fw(requirements: Pick<FrameworkReadiness["requirements"][number], "state">[]): FrameworkReadiness {
  const built = {
    code: "TEST",
    name: "Test Framework",
    category: "custom",
    version: "1.0",
    score: 0,
    evidencedScore: 0,
    satisfied: requirements.filter((r) => r.state === "SATISFIED").length,
    partial: requirements.filter((r) => r.state === "PARTIAL").length,
    notSatisfied: requirements.filter((r) => r.state === "NOT_SATISFIED").length,
    manual: requirements.filter((r) => r.state === "MANUAL").length,
    total: requirements.length,
    requirements: requirements.map((r, i) => ({
      key: `k${i}`,
      title: `Requirement ${i}`,
      section: "Section",
      description: "Description",
      evidence: "Evidence",
      ...r,
    })),
  };
  built.evidencedScore = evidencedScore(built);
  return built;
}

describe("evidencedScore", () => {
  it("is 100 when every requirement is satisfied", () => {
    expect(
      evidencedScore(fw([{ state: "SATISFIED" }, { state: "SATISFIED" }, { state: "SATISFIED" }])),
    ).toBe(100);
  });

  it("is 0 for an empty requirement list rather than dividing by zero", () => {
    expect(evidencedScore(fw([]))).toBe(0);
  });

  it("counts an unattested MANUAL requirement as zero — not yet evidenced, not excused", () => {
    // Three satisfied, one still awaiting attestation: 3/4 = 75, not 100
    // (which is what excluding MANUAL from the denominator would give).
    const score = evidencedScore(
      fw([{ state: "SATISFIED" }, { state: "SATISFIED" }, { state: "SATISFIED" }, { state: "MANUAL" }]),
    );
    expect(score).toBe(75);
  });

  it("weights PARTIAL at one half, same as the live dashboard score", () => {
    expect(evidencedScore(fw([{ state: "SATISFIED" }, { state: "PARTIAL" }]))).toBe(75);
  });

  it("a framework that is all unattested MANUAL scores 0, not 100", () => {
    expect(evidencedScore(fw([{ state: "MANUAL" }, { state: "MANUAL" }]))).toBe(0);
  });

  it("is strictly less than or equal to the manual-excluding score for the same data", () => {
    // The whole point of the new function: it can never be more generous than
    // the dashboard's long-standing calculation, only equal or harsher.
    const requirements = fw([
      { state: "SATISFIED" },
      { state: "SATISFIED" },
      { state: "MANUAL" },
      { state: "MANUAL" },
    ]);
    const scorable = requirements.total - requirements.manual;
    const earned = requirements.requirements.reduce(
      (sum, r) => sum + ({ SATISFIED: 1, PARTIAL: 0.5, NOT_SATISFIED: 0, MANUAL: 0 } as const)[r.state],
      0,
    );
    const dashboardScore = scorable > 0 ? Math.round((earned / scorable) * 100) : 0;

    expect(evidencedScore(requirements)).toBeLessThanOrEqual(dashboardScore);
  });
});

describe("badge labelling — real assessment (database)", () => {
  let org: TestOrg;

  beforeEach(async () => {
    org = await createComplianceTestOrg("badges");
  });

  afterEach(async () => {
    await cleanupComplianceOrg(org);
  });

  afterAll(async () => {
    await cleanupAllComplianceTestData();
  });

  it("ISO 15189's impartiality/confidentiality requirement is never flatly 'Satisfied'", async () => {
    await adoptFramework(org, "ISO-15189");

    const readiness = await assessReadiness(org.orgId);
    const fw15189 = readiness.frameworks.find((f) => f.code === "ISO-15189");
    expect(fw15189).toBeDefined();

    const impartiality = fw15189!.requirements.find((r) => r.key === "iso15189_7");
    expect(impartiality).toBeDefined();

    // Confidentiality is genuinely system-evidenced; impartiality is not — the
    // combined requirement must not come out SATISFIED, and if it does carry
    // a qualifying label it must not be the bare word "Satisfied".
    expect(impartiality!.state).not.toBe("SATISFIED");
    if (impartiality!.badgeLabel) {
      expect(impartiality!.badgeLabel.toLowerCase()).not.toBe("satisfied");
    }
  });

  it("ISO 15189's impartiality clause carries a real clause citation, not a borrowed one", async () => {
    await adoptFramework(org, "ISO-15189");
    const readiness = await assessReadiness(org.orgId);
    const fw15189 = readiness.frameworks.find((f) => f.code === "ISO-15189")!;

    for (const req of fw15189.requirements) {
      // Every clause we claim to know must look like a 15189 clause (§n.n…),
      // never a verbatim 17025 or Part 11 citation string.
      if (req.clause) {
        expect(req.clause).toMatch(/^§\d/);
      }
    }

    // At least one requirement (quality indicators / internal audit) is a
    // thematic grouping rather than a single citable clause, and must say so
    // by carrying no clause rather than inventing one.
    const quality = fw15189.requirements.find((r) => r.key === "iso15189_6");
    expect(quality?.clause).toBeUndefined();
  });

  it("a MANUAL requirement attested compliant is labelled as requiring a laboratory procedure, not plain 'Satisfied'", async () => {
    await adoptFramework(org, "ISO-15189");
    // iso15189_8 ("Reporting of Results") has no system probe — see
    // PROBES in readiness.ts — so it resolves purely from the laboratory's
    // own attestation.
    await attestCompliant(org, "ISO-15189", "iso15189_8", "Report template reviewed and approved.");

    const readiness = await assessReadiness(org.orgId);
    const fw15189 = readiness.frameworks.find((f) => f.code === "ISO-15189")!;
    const reporting = fw15189.requirements.find((r) => r.key === "iso15189_8")!;

    expect(reporting.manuallyAttested).toBe(true);
    expect(reporting.badgeLabel).toBe("Requires laboratory procedure");
  });

  it("a requirement the system itself can assess keeps its ordinary label even if also attested", async () => {
    await adoptFramework(org, "ISO-15189");
    // iso15189_4 ("Examination Process Control") resolves via probeSops, a
    // real system probe — an attestation layered on top should not relabel it.
    await attestCompliant(org, "ISO-15189", "iso15189_4");

    const readiness = await assessReadiness(org.orgId);
    const fw15189 = readiness.frameworks.find((f) => f.code === "ISO-15189")!;
    const examination = fw15189.requirements.find((r) => r.key === "iso15189_4")!;

    expect(examination.manuallyAttested).toBe(true);
    expect(examination.badgeLabel).toBeUndefined();
  });

  it("an unadopted framework is absent from the assessment entirely", async () => {
    // No adoptFramework call at all — the org has chosen nothing.
    const readiness = await assessReadiness(org.orgId);
    expect(readiness.frameworks.find((f) => f.code === "ISO-15189")).toBeUndefined();
  });

  it("evidencedOverallScore never exceeds ISO 15189's own evidenced score, and never exceeds the dashboard's lenient overallScore", async () => {
    await adoptFramework(org, "ISO-15189");
    await adoptFramework(org, "FDA-21-CFR-11");

    const readiness = await assessReadiness(org.orgId);
    const iso15189 = readiness.frameworks.find((f) => f.code === "ISO-15189")!;

    expect(readiness.evidencedOverallScore).toBeLessThanOrEqual(iso15189.evidencedScore);
    // Not a formal guarantee for every possible mix of states, but true
    // whenever any requirement is still unattested MANUAL — which an empty
    // org's freshly-adopted frameworks always have — and that is precisely
    // the case this regression test exists to cover.
    expect(readiness.evidencedOverallScore).toBeLessThanOrEqual(readiness.overallScore);
  });
});
