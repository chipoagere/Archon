/**
 * Phase 3 — external quality assessment / proficiency testing (ISO 15189
 * §7.3.7.3). Same testing convention as Phase 2: no server action is
 * called directly; rows are inserted the way the action would leave them.
 */

import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  eqaResult,
  eqaRound,
  eqaScheme,
  labSampleType,
  labTest,
  nonconformity,
  organization,
  sop,
} from "@/src/lib/db/schema";
import { appendAuditEntry, verifyAuditChain } from "@/src/lib/audit/chain";
import { assessReadiness } from "@/src/lib/compliance/readiness";
import { overdueEqaRounds } from "@/src/lib/actions/eqa";
import {
  adoptFramework,
  cleanupComplianceOrg,
  createComplianceTestOrg,
  type TestOrg,
} from "../helpers/compliance-fixture";

describe("Phase 3: external quality assessment", () => {
  let org: TestOrg;
  let sampleTypeId: string;
  let testId: string;
  let schemeId: string;

  beforeEach(async () => {
    org = await createComplianceTestOrg("eqa");
    sampleTypeId = randomUUID();
    testId = randomUUID();
    schemeId = randomUUID();

    await db.insert(labSampleType).values({ id: sampleTypeId, organizationId: org.orgId, name: "Chem", abbreviation: "CHM" });
    await db.insert(labTest).values({
      id: testId,
      organizationId: org.orgId,
      sampleTypeId,
      name: "Creatinine",
      code: `creat-${testId.slice(0, 6)}`,
      resultType: "DECIMAL",
    });
  });

  afterEach(async () => {
    await db.delete(eqaResult).where(eq(eqaResult.organizationId, org.orgId));
    await db.delete(eqaRound).where(eq(eqaRound.organizationId, org.orgId));
    await db.delete(eqaScheme).where(eq(eqaScheme.organizationId, org.orgId));
    await db.delete(nonconformity).where(eq(nonconformity.organizationId, org.orgId));
    await db.delete(labTest).where(eq(labTest.organizationId, org.orgId));
    await db.delete(labSampleType).where(eq(labSampleType.id, sampleTypeId));
    await cleanupComplianceOrg(org);
  });

  async function makeScheme() {
    await db.insert(eqaScheme).values({
      id: schemeId,
      organizationId: org.orgId,
      provider: "NEQAS",
      programme: "Chemistry",
      testIds: [testId],
    });
  }

  async function makeRound(opts: { dueDate?: Date | null; submittedDate?: Date | null; reportStoragePath?: string | null } = {}) {
    const id = randomUUID();
    await db.insert(eqaRound).values({
      id,
      organizationId: org.orgId,
      schemeId,
      roundIdentifier: `R-${id.slice(0, 6)}`,
      resultDueDate: opts.dueDate ?? null,
      submittedDate: opts.submittedDate ?? null,
      reportStoragePath: opts.reportStoragePath ?? null,
    });
    return id;
  }

  describe("probeExternalQualityAssessment — the state ladder", () => {
    it("is NOT_SATISFIED when not enrolled in any scheme", async () => {
      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_13")!;
      expect(req.state).toBe("NOT_SATISFIED");
    });

    it("is N/A when enrolled but no round is due yet", async () => {
      await makeScheme();
      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_13")!;
      expect(req.badgeLabel).toBe("N/A — nothing to evaluate");
    });

    it("is PARTIAL when a due round is overdue", async () => {
      await makeScheme();
      await makeRound({ dueDate: new Date("2020-01-01") }); // overdue, never submitted
      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_13")!;
      expect(req.state).toBe("PARTIAL");
      expect(req.evidence).toContain("overdue");
    });

    it("is PARTIAL when all rounds are submitted but an unacceptable result has no action", async () => {
      await makeScheme();
      const roundId = await makeRound({ dueDate: new Date("2020-01-01"), submittedDate: new Date() });
      const ncId = randomUUID();
      await db.insert(nonconformity).values({
        id: ncId,
        organizationId: org.orgId,
        reference: `NC-EQA-${randomUUID().slice(0, 6)}`,
        title: "EQA unacceptable",
        description: "test",
        severity: "MAJOR",
        status: "OPEN",
        source: "EQA_UNACCEPTABLE",
      });
      await db.insert(eqaResult).values({
        id: randomUUID(),
        organizationId: org.orgId,
        roundId,
        testId,
        acceptable: false,
        nonconformityId: ncId,
      });

      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_13")!;
      expect(req.state).toBe("PARTIAL");
      expect(req.evidence).toContain("of which 1 have no recorded corrective action");
    });

    it("caps at 'Supported by system controls' when clean but no report/SOP", async () => {
      await makeScheme();
      await makeRound({ dueDate: new Date("2020-01-01"), submittedDate: new Date() });
      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_13")!;
      expect(req.state).toBe("SATISFIED");
      expect(req.badgeLabel).toBe("Supported by system controls");
    });

    it("is SATISFIED once every round's report is attached and an EQA SOP is linked", async () => {
      await makeScheme();
      await makeRound({
        dueDate: new Date("2020-01-01"),
        submittedDate: new Date(),
        reportStoragePath: "eqa-reports/x/y/report.pdf",
      });

      const sopId = randomUUID();
      await db.insert(sop).values({ id: sopId, title: "EQA procedure", organizationId: org.orgId });
      await db.update(organization).set({ eqaSopId: sopId }).where(eq(organization.id, org.orgId));

      await adoptFramework(org, "ISO-15189");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-15189")!.requirements.find((r) => r.key === "iso15189_13")!;
      expect(req.state).toBe("SATISFIED");
      expect(req.badgeLabel).toBeUndefined();

      await db.delete(sop).where(eq(sop.id, sopId));
    });
  });

  describe("overdueEqaRounds", () => {
    it("lists a round past its due date with nothing submitted", async () => {
      await makeScheme();
      const roundId = await makeRound({ dueDate: new Date("2020-01-01") });
      const overdue = await overdueEqaRounds(org.orgId);
      expect(overdue.map((r) => r.id)).toContain(roundId);
    });

    it("does not list a round that was submitted", async () => {
      await makeScheme();
      const roundId = await makeRound({ dueDate: new Date("2020-01-01"), submittedDate: new Date() });
      const overdue = await overdueEqaRounds(org.orgId);
      expect(overdue.map((r) => r.id)).not.toContain(roundId);
    });

    it("is organisation-scoped", async () => {
      await makeScheme();
      await makeRound({ dueDate: new Date("2020-01-01") });
      const otherOrg = await createComplianceTestOrg("eqa-other");
      try {
        const overdue = await overdueEqaRounds(otherOrg.orgId);
        expect(overdue).toHaveLength(0);
      } finally {
        await cleanupComplianceOrg(otherOrg);
      }
    });
  });

  it("the audit chain still verifies after EQA round and evaluation entries", async () => {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE_EQA_ROUND",
      resourceType: "EQA_ROUND",
      resourceId: randomUUID(),
    });
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "UPDATE_EQA_ROUND",
      resourceType: "EQA_ROUND",
      resourceId: randomUUID(),
      metadata: { action: "record_evaluation", acceptable: false },
    });

    const verification = await verifyAuditChain(org.orgId);
    expect(verification.valid).toBe(true);
    expect(verification.breaks).toHaveLength(0);
  });
});
