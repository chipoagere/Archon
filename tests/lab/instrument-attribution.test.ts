/**
 * Phase 1 — per-result instrument attribution (ALCOA+ Attributable).
 *
 * `saveResultsAction` itself is not exercised here — no test in this repo
 * calls a session-gated server action directly (see the compliance pack
 * tests for the same convention) — so this exercises the two things that
 * actually carry the new behaviour: `snapshotInstrument` (the DB-backed
 * function the action calls) and `probeAttributable`'s coverage scoring,
 * via `assessReadiness`, the same way every other probe in this suite is
 * tested.
 */

import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  equipment,
  instrumentCheck,
  labSampleType,
  labTest,
  project,
  sample,
  sampleResult,
  workflow,
} from "@/src/lib/db/schema";
import { appendAuditEntry, verifyAuditChain } from "@/src/lib/audit/chain";
import { snapshotInstrument } from "@/src/lib/lab/instrument-attribution";
import { assessReadiness } from "@/src/lib/compliance/readiness";
import {
  adoptFramework,
  cleanupComplianceOrg,
  createComplianceTestOrg,
  type TestOrg,
} from "../helpers/compliance-fixture";

describe("Phase 1: instrument attribution", () => {
  let org: TestOrg;
  let projectId: string;
  let sampleTypeId: string;
  let equipmentId: string;
  let workflowId: string;

  beforeEach(async () => {
    org = await createComplianceTestOrg("instr");
    projectId = randomUUID();
    sampleTypeId = randomUUID();
    equipmentId = randomUUID();
    workflowId = randomUUID();

    await db.insert(project).values({ id: projectId, name: "P", organizationId: org.orgId, createdBy: org.userId });
    await db.insert(workflow).values({
      id: workflowId,
      name: "W",
      organizationId: org.orgId,
      stages: [{ key: "intake", name: "Intake", order: 1, fields: [] }],
      createdBy: org.userId,
    });
    await db
      .insert(labSampleType)
      .values({ id: sampleTypeId, organizationId: org.orgId, name: "Blood", abbreviation: "BLD" });
    await db.insert(equipment).values({
      id: equipmentId,
      organizationId: org.orgId,
      name: "Chemistry Analyser",
      serialNumber: "SN-100",
    });
  });

  afterEach(async () => {
    // FK order: results/checks -> test/equipment/sample -> type/project -> org.
    await db.delete(sampleResult).where(eq(sampleResult.organizationId, org.orgId));
    await db.delete(instrumentCheck).where(eq(instrumentCheck.organizationId, org.orgId));
    await db.delete(sample).where(eq(sample.projectId, projectId));
    await db.delete(labTest).where(eq(labTest.organizationId, org.orgId));
    await db.delete(equipment).where(eq(equipment.organizationId, org.orgId));
    await db.delete(project).where(eq(project.id, projectId));
    await db.delete(labSampleType).where(eq(labSampleType.id, sampleTypeId));
    await db.delete(workflow).where(eq(workflow.id, workflowId));
    await cleanupComplianceOrg(org);
  });

  describe("snapshotInstrument", () => {
    it("flags an instrument whose calibration is overdue", async () => {
      await db
        .update(equipment)
        .set({ requiresCalibration: true, nextCalibrationDate: new Date("2000-01-01") })
        .where(eq(equipment.id, equipmentId));

      const snap = await snapshotInstrument(org.orgId, equipmentId);
      expect(snap).not.toBeNull();
      expect(snap!.calibrationOverdue).toBe(true);
      expect(snap!.instrumentName).toBe("Chemistry Analyser");
      expect(snap!.instrumentSerialNumber).toBe("SN-100");
    });

    it("flags an instrument whose daily check has not been done today", async () => {
      await db.insert(instrumentCheck).values({
        id: randomUUID(),
        equipmentId,
        organizationId: org.orgId,
        name: "Daily QC check",
        kind: "NUMERIC",
        frequency: "DAILY",
        unit: "mg/dL",
        targetValue: 100,
        tolerance: 5,
      });

      const snap = await snapshotInstrument(org.orgId, equipmentId);
      expect(snap!.checkOverdue).toBe(true);
    });

    it("reports neither flag when calibration and checks are current", async () => {
      await db
        .update(equipment)
        .set({ requiresCalibration: true, nextCalibrationDate: new Date("2099-01-01") })
        .where(eq(equipment.id, equipmentId));

      const snap = await snapshotInstrument(org.orgId, equipmentId);
      expect(snap!.calibrationOverdue).toBe(false);
      expect(snap!.checkOverdue).toBe(false);
    });

    it("refuses an instrument belonging to a different organization — tenant scoping", async () => {
      const otherOrg = await createComplianceTestOrg("instr-other");
      try {
        const snap = await snapshotInstrument(otherOrg.orgId, equipmentId);
        expect(snap).toBeNull();
      } finally {
        await cleanupComplianceOrg(otherOrg);
      }
    });

    it("returns null for an instrument id that does not exist", async () => {
      const snap = await snapshotInstrument(org.orgId, randomUUID());
      expect(snap).toBeNull();
    });
  });

  describe("probeAttributable — coverage-based scoring", () => {
    async function makeTest(requiresInstrument: boolean) {
      const testId = randomUUID();
      await db.insert(labTest).values({
        id: testId,
        organizationId: org.orgId,
        sampleTypeId,
        name: "Glucose",
        code: `glucose-${testId.slice(0, 6)}`,
        resultType: "DECIMAL",
        requiresInstrument,
      });
      return testId;
    }

    async function makeSample() {
      const sampleId = randomUUID();
      await db.insert(sample).values({
        id: sampleId,
        externalId: `S-${sampleId.slice(0, 8)}`,
        projectId,
        sampleTypeId,
        workflowId,
        currentStage: "intake",
      });
      return sampleId;
    }

    async function makeResult(testId: string, sampleId: string, instrumentId: string | null) {
      await db.insert(sampleResult).values({
        id: randomUUID(),
        organizationId: org.orgId,
        sampleId,
        testId,
        testCode: `code-${randomUUID().slice(0, 6)}`,
        testName: "Glucose",
        resultType: "DECIMAL",
        valueNumeric: 100,
        flag: "NORMAL",
        instrumentId,
      });
    }

    it("is unchanged from before (qualified, not scored on instrument) when no test requires an instrument", async () => {
      await adoptFramework(org, "ALCOA-PLUS");
      // At least one audit entry, so the probe passes its first gate.
      await appendAuditEntry({
        organizationId: org.orgId,
        userId: org.userId,
        action: "CREATE",
        resourceType: "NOTEBOOK",
        resourceId: randomUUID(),
      });

      const readiness = await assessReadiness(org.orgId);
      const alcoa = readiness.frameworks.find((f) => f.code === "ALCOA-PLUS")!;
      const attributable = alcoa.requirements.find((r) => r.key === "alcoa_a")!;

      expect(attributable.badgeLabel).toBe("Supported by system controls");
      expect(attributable.evidence).toContain("no test is configured to require one");
    });

    it("scores 'Supported by system controls' at partial coverage, stating the real counts", async () => {
      await adoptFramework(org, "ALCOA-PLUS");
      await appendAuditEntry({
        organizationId: org.orgId,
        userId: org.userId,
        action: "CREATE",
        resourceType: "NOTEBOOK",
        resourceId: randomUUID(),
      });

      const testId = await makeTest(true);
      const s1 = await makeSample();
      const s2 = await makeSample();
      await makeResult(testId, s1, equipmentId);
      await makeResult(testId, s2, null);

      const readiness = await assessReadiness(org.orgId);
      const alcoa = readiness.frameworks.find((f) => f.code === "ALCOA-PLUS")!;
      const attributable = alcoa.requirements.find((r) => r.key === "alcoa_a")!;

      expect(attributable.badgeLabel).toBe("Supported by system controls");
      expect(attributable.evidence).toContain("1 of 2 result(s)");
      expect(attributable.evidence).toContain("50%");
    });

    it("scores a plain 'Satisfied' at 100% coverage — no qualifying badge", async () => {
      await adoptFramework(org, "ALCOA-PLUS");
      await appendAuditEntry({
        organizationId: org.orgId,
        userId: org.userId,
        action: "CREATE",
        resourceType: "NOTEBOOK",
        resourceId: randomUUID(),
      });

      const testId = await makeTest(true);
      const s1 = await makeSample();
      await makeResult(testId, s1, equipmentId);

      const readiness = await assessReadiness(org.orgId);
      const alcoa = readiness.frameworks.find((f) => f.code === "ALCOA-PLUS")!;
      const attributable = alcoa.requirements.find((r) => r.key === "alcoa_a")!;

      expect(attributable.state).toBe("SATISFIED");
      expect(attributable.badgeLabel).toBeUndefined();
      expect(attributable.evidence).toContain("all 1 result(s)");
    });
  });

  it("the audit chain still verifies after an instrument-attributed result entry", async () => {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "ENTER_RESULTS",
      resourceType: "SAMPLE_RESULT",
      resourceId: randomUUID(),
      metadata: { instrumentId: equipmentId },
    });

    const verification = await verifyAuditChain(org.orgId);
    expect(verification.valid).toBe(true);
    expect(verification.breaks).toHaveLength(0);
  });
});
