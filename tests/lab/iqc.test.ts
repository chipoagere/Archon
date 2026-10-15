/**
 * Phase 2 — internal quality control (ISO 15189 §7.3.7.2).
 *
 * As with Phase 1, no test here calls a session-gated server action
 * directly (see tests/lab/instrument-attribution.test.ts for why) — rows
 * are inserted the way the action would leave them, and `checkIqcGateForResult`
 * (a plain DB-backed function, no auth) is exercised directly.
 */

import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  capaAction,
  controlMaterial,
  equipment,
  iqcAnalyteLimit,
  iqcRun,
  labSampleType,
  labTest,
  nonconformity,
  organization,
} from "@/src/lib/db/schema";
import { appendAuditEntry, verifyAuditChain } from "@/src/lib/audit/chain";
import { assessReadiness } from "@/src/lib/compliance/readiness";
import { checkIqcGateForResult } from "@/src/lib/actions/iqc";
import {
  adoptFramework,
  cleanupComplianceOrg,
  createComplianceTestOrg,
  type TestOrg,
} from "../helpers/compliance-fixture";

describe("Phase 2: internal quality control", () => {
  let org: TestOrg;
  let sampleTypeId: string;
  let testId: string;
  let instrumentId: string;
  let materialId: string;

  beforeEach(async () => {
    org = await createComplianceTestOrg("iqc");
    sampleTypeId = randomUUID();
    testId = randomUUID();
    instrumentId = randomUUID();
    materialId = randomUUID();

    await db
      .insert(labSampleType)
      .values({ id: sampleTypeId, organizationId: org.orgId, name: "Chem", abbreviation: "CHM" });
    await db.insert(labTest).values({
      id: testId,
      organizationId: org.orgId,
      sampleTypeId,
      name: "Glucose",
      code: `glucose-${testId.slice(0, 6)}`,
      resultType: "DECIMAL",
    });
    await db.insert(equipment).values({ id: instrumentId, organizationId: org.orgId, name: "Analyser" });
  });

  afterEach(async () => {
    await db.delete(iqcRun).where(eq(iqcRun.organizationId, org.orgId));
    await db.delete(iqcAnalyteLimit).where(eq(iqcAnalyteLimit.organizationId, org.orgId));
    await db.delete(controlMaterial).where(eq(controlMaterial.organizationId, org.orgId));
    await db.delete(nonconformity).where(eq(nonconformity.organizationId, org.orgId));
    await db.delete(labTest).where(eq(labTest.organizationId, org.orgId));
    await db.delete(equipment).where(eq(equipment.organizationId, org.orgId));
    await db.delete(labSampleType).where(eq(labSampleType.id, sampleTypeId));
    await cleanupComplianceOrg(org);
  });

  async function makeMaterial() {
    await db.insert(controlMaterial).values({
      id: materialId,
      organizationId: org.orgId,
      name: "Level 1",
      lot: "LOT-1",
      level: "1",
    });
  }

  async function makeLimit(frequency: "DAILY" | null = "DAILY") {
    const id = randomUUID();
    await db.insert(iqcAnalyteLimit).values({
      id,
      organizationId: org.orgId,
      testId,
      instrumentId,
      controlMaterialId: materialId,
      level: "1",
      lot: "LOT-1",
      mean: "100",
      sd: "2",
      source: "IN_LAB",
      effectiveDate: new Date("2020-01-01"),
      expectedFrequency: frequency,
    });
    return id;
  }

  describe("probeInternalQualityControl — the state ladder", () => {
    it("is NOT_SATISFIED when no control material is configured at all", async () => {
      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_12")!;
      expect(req.state).toBe("NOT_SATISFIED");
      expect(req.badgeLabel).toBeUndefined();
    });

    it("is N/A when configured but nothing has an expected frequency yet", async () => {
      await makeMaterial();
      await makeLimit(null);
      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_12")!;
      expect(req.badgeLabel).toBe("N/A — nothing to evaluate");
    });

    it("is PARTIAL when adherence is below 100%", async () => {
      await makeMaterial();
      await makeLimit("DAILY");
      // No run recorded at all — 0 of 1 due.
      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_12")!;
      expect(req.state).toBe("PARTIAL");
      expect(req.evidence).toContain("0 of 1");
    });

    it("is PARTIAL when adherence is full but a rejection has no recorded action", async () => {
      await makeMaterial();
      const limitId = await makeLimit("DAILY");
      await db.insert(iqcRun).values({
        id: randomUUID(),
        organizationId: org.orgId,
        testId,
        instrumentId,
        controlMaterialId: materialId,
        limitId,
        level: "1",
        lot: "LOT-1",
        runGroupId: randomUUID(),
        value: "93", // exceeds -3SD
        performedAt: new Date(),
        severity: "reject",
        violations: [{ rule: "1-3s", severity: "reject", pointIds: ["x"] }],
        nonconformityId: (
          await db
            .insert(nonconformity)
            .values({
              id: randomUUID(),
              organizationId: org.orgId,
              reference: `NC-TEST-${randomUUID().slice(0, 6)}`,
              title: "IQC reject",
              description: "test",
              severity: "MAJOR",
              status: "OPEN",
              source: "IQC_REJECTION",
            })
            .returning({ id: nonconformity.id })
        )[0].id,
      });

      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_12")!;
      expect(req.state).toBe("PARTIAL");
      expect(req.evidence).toContain("1 run(s) have been rejected");
      expect(req.evidence).toContain("of which 1 have no recorded corrective action");
    });

    it("caps at 'Supported by system controls' with full adherence and every rejection actioned, but no SOP linked", async () => {
      await makeMaterial();
      const limitId = await makeLimit("DAILY");
      const ncId = randomUUID();
      await db.insert(nonconformity).values({
        id: ncId,
        organizationId: org.orgId,
        reference: `NC-TEST-${randomUUID().slice(0, 6)}`,
        title: "IQC reject",
        description: "test",
        severity: "MAJOR",
        status: "ACTION_PLANNED",
        source: "IQC_REJECTION",
      });
      await db.insert(capaAction).values({
        id: randomUUID(),
        nonconformityId: ncId,
        description: "Recalibrated analyser",
      });
      await db.insert(iqcRun).values({
        id: randomUUID(),
        organizationId: org.orgId,
        testId,
        instrumentId,
        controlMaterialId: materialId,
        limitId,
        level: "1",
        lot: "LOT-1",
        runGroupId: randomUUID(),
        value: "93",
        performedAt: new Date(),
        severity: "reject",
        violations: [{ rule: "1-3s", severity: "reject", pointIds: ["x"] }],
        nonconformityId: ncId,
      });

      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_12")!;
      expect(req.state).toBe("SATISFIED");
      expect(req.badgeLabel).toBe("Supported by system controls");
    });

    it("is SATISFIED with no qualifying badge once an IQC SOP is also linked", async () => {
      await makeMaterial();
      const limitId = await makeLimit("DAILY");
      await db.insert(iqcRun).values({
        id: randomUUID(),
        organizationId: org.orgId,
        testId,
        instrumentId,
        controlMaterialId: materialId,
        limitId,
        level: "1",
        lot: "LOT-1",
        runGroupId: randomUUID(),
        value: "100", // clean — no rejection to action at all
        performedAt: new Date(),
        severity: "none",
      });

      const sopId = randomUUID();
      const { sop } = await import("@/src/lib/db/schema");
      await db.insert(sop).values({ id: sopId, title: "Internal QC procedure", organizationId: org.orgId });
      await db.update(organization).set({ iqcSopId: sopId }).where(eq(organization.id, org.orgId));

      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_12")!;
      expect(req.state).toBe("SATISFIED");
      expect(req.badgeLabel).toBeUndefined();

      await db.delete(sop).where(eq(sop.id, sopId));
    });
  });

  describe("checkIqcGateForResult", () => {
    it("warns (default gate) when no run has ever been recorded", async () => {
      const result = await checkIqcGateForResult(org.orgId, testId, instrumentId);
      expect(result.ok).toBe(true);
      expect(result.message).toContain("No internal QC run has been recorded");
    });

    it("warns when the latest run was rejected", async () => {
      await makeMaterial();
      const limitId = await makeLimit("DAILY");
      await db.insert(iqcRun).values({
        id: randomUUID(),
        organizationId: org.orgId,
        testId,
        instrumentId,
        controlMaterialId: materialId,
        limitId,
        level: "1",
        lot: "LOT-1",
        runGroupId: randomUUID(),
        value: "93",
        performedAt: new Date(),
        severity: "reject",
      });

      const result = await checkIqcGateForResult(org.orgId, testId, instrumentId);
      expect(result.ok).toBe(true);
      expect(result.blocked).toBe(false);
      expect(result.message).toContain("was rejected");
    });

    it("blocks when the organisation sets the gate to block", async () => {
      await db.update(organization).set({ iqcReleaseGate: "block" }).where(eq(organization.id, org.orgId));
      const result = await checkIqcGateForResult(org.orgId, testId, instrumentId);
      expect(result.ok).toBe(false);
      expect(result.blocked).toBe(true);
    });

    it("passes cleanly when the latest run was not rejected", async () => {
      await makeMaterial();
      const limitId = await makeLimit("DAILY");
      await db.insert(iqcRun).values({
        id: randomUUID(),
        organizationId: org.orgId,
        testId,
        instrumentId,
        controlMaterialId: materialId,
        limitId,
        level: "1",
        lot: "LOT-1",
        runGroupId: randomUUID(),
        value: "100",
        performedAt: new Date(),
        severity: "none",
      });

      const result = await checkIqcGateForResult(org.orgId, testId, instrumentId);
      expect(result.ok).toBe(true);
      expect(result.message).toBeUndefined();
    });

    it("is organisation-scoped — a run in one org never satisfies the gate for another", async () => {
      await makeMaterial();
      const limitId = await makeLimit("DAILY");
      await db.insert(iqcRun).values({
        id: randomUUID(),
        organizationId: org.orgId,
        testId,
        instrumentId,
        controlMaterialId: materialId,
        limitId,
        level: "1",
        lot: "LOT-1",
        runGroupId: randomUUID(),
        value: "100",
        performedAt: new Date(),
        severity: "none",
      });

      const otherOrg = await createComplianceTestOrg("iqc-other");
      try {
        const result = await checkIqcGateForResult(otherOrg.orgId, testId, instrumentId);
        expect(result.message).toContain("No internal QC run has been recorded");
      } finally {
        await cleanupComplianceOrg(otherOrg);
      }
    });
  });

  it("the audit chain still verifies after a recorded and a rejected IQC run", async () => {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "RECORD_IQC_RUN",
      resourceType: "IQC_RUN",
      resourceId: randomUUID(),
      metadata: { rejected: false },
    });
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "RECORD_IQC_RUN",
      resourceType: "IQC_RUN",
      resourceId: randomUUID(),
      metadata: { rejected: true, nonconformityReference: "NC-TEST-1" },
    });

    const verification = await verifyAuditChain(org.orgId);
    expect(verification.valid).toBe(true);
    expect(verification.breaks).toHaveLength(0);
  });
});
