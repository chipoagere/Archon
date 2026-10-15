/**
 * Phase 4 — management review (ISO 15189 §8.9). Same testing convention
 * as phases 2-3: no server action is called directly; rows are inserted
 * the way the action would leave them.
 */

import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  electronicSignature,
  managementReview,
  managementReviewAction,
  organization,
} from "@/src/lib/db/schema";
import { appendAuditEntry, verifyAuditChain } from "@/src/lib/audit/chain";
import { assessReadiness } from "@/src/lib/compliance/readiness";
import { DEFAULT_AGENDA_INPUTS, overdueManagementReviewActions } from "@/src/lib/actions/management-review";
import {
  adoptFramework,
  cleanupComplianceOrg,
  createComplianceTestOrg,
  type TestOrg,
} from "../helpers/compliance-fixture";

describe("Phase 4: management review", () => {
  let org: TestOrg;

  beforeEach(async () => {
    org = await createComplianceTestOrg("mgmtreview");
  });

  afterEach(async () => {
    await db.delete(electronicSignature).where(eq(electronicSignature.organizationId, org.orgId));
    await db.delete(managementReview).where(eq(managementReview.organizationId, org.orgId));
    await cleanupComplianceOrg(org);
  });

  async function makeReview(opts: { reviewDate: Date; signed?: boolean }) {
    const id = randomUUID();
    await db.insert(managementReview).values({
      id,
      organizationId: org.orgId,
      reviewDate: opts.reviewDate,
      chairUserId: org.userId,
      agendaInputs: DEFAULT_AGENDA_INPUTS.map((item) => ({ item, checked: true })),
      decisions: "Decisions text",
      minutes: "Minutes text",
      snapshot: {
        nonconformityOpenCount: 0,
        nonconformityOverdueCount: 0,
        iqcRejectedRunCount: 0,
        iqcRejectedRunsWithoutActionCount: 0,
        eqaUnacceptableCount: 0,
        eqaOverdueRoundCount: 0,
        competencyExpiredCount: 0,
        equipmentOverdueCount: 0,
        auditChainValid: true,
        evidencedOverallScore: 50,
      },
    });
    if (opts.signed) {
      await db.insert(electronicSignature).values({
        id: randomUUID(),
        organizationId: org.orgId,
        resourceType: "MANAGEMENT_REVIEW",
        resourceId: id,
        userId: org.userId,
        signerName: "Chair",
        signerEmail: "chair@test.invalid",
        signerRole: "owner",
        meaning: "APPROVAL",
        statement: "I approve this record and authorise its use for its intended purpose.",
        contentHash: "deadbeef",
      });
    }
    return id;
  }

  describe("probeManagementReview — the state ladder (via iso9001_8 / ichq10_6)", () => {
    it("is NOT_SATISFIED when no review has ever been recorded", async () => {
      await adoptFramework(org, "ISO-9001");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-9001")!.requirements.find((r) => r.key === "iso9001_8")!;
      expect(req.state).toBe("NOT_SATISFIED");
    });

    it("is PARTIAL when the most recent review is unsigned", async () => {
      await makeReview({ reviewDate: new Date(), signed: false });
      await adoptFramework(org, "ISO-9001");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-9001")!.requirements.find((r) => r.key === "iso9001_8")!;
      expect(req.state).toBe("PARTIAL");
      expect(req.evidence).toContain("minutes are not yet signed");
    });

    it("is PARTIAL when signed but overdue for the next review", async () => {
      const old = new Date();
      old.setMonth(old.getMonth() - 18); // older than the default 12-month interval
      await makeReview({ reviewDate: old, signed: true });
      await adoptFramework(org, "ISO-9001");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-9001")!.requirements.find((r) => r.key === "iso9001_8")!;
      expect(req.state).toBe("PARTIAL");
      expect(req.evidence).toContain("next review is overdue");
    });

    it("is PARTIAL when an action from the review is overdue", async () => {
      const reviewId = await makeReview({ reviewDate: new Date(), signed: true });
      await db.insert(managementReviewAction).values({
        id: randomUUID(),
        reviewId,
        description: "Follow up",
        ownerUserId: org.userId,
        dueDate: new Date("2020-01-01"),
        status: "PLANNED",
      });
      await adoptFramework(org, "ISO-9001");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-9001")!.requirements.find((r) => r.key === "iso9001_8")!;
      expect(req.state).toBe("PARTIAL");
      expect(req.evidence).toContain("action(s) from the most recent review are overdue");
    });

    it("caps at 'Supported by system controls' when current and signed but the previous review left an action open", async () => {
      const firstDate = new Date();
      firstDate.setMonth(firstDate.getMonth() - 6);
      const firstId = await makeReview({ reviewDate: firstDate, signed: true });
      await db.insert(managementReviewAction).values({
        id: randomUUID(),
        reviewId: firstId,
        description: "Still open from last time",
        ownerUserId: org.userId,
        dueDate: new Date("2099-01-01"), // not overdue, just open
        status: "PLANNED",
      });
      await makeReview({ reviewDate: new Date(), signed: true });

      await adoptFramework(org, "ISO-9001");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-9001")!.requirements.find((r) => r.key === "iso9001_8")!;
      expect(req.state).toBe("SATISFIED");
      expect(req.badgeLabel).toBe("Supported by system controls");
    });

    it("is SATISFIED with no qualifying badge when there is no previous review to leave anything open", async () => {
      await makeReview({ reviewDate: new Date(), signed: true });
      await adoptFramework(org, "ISO-9001");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-9001")!.requirements.find((r) => r.key === "iso9001_8")!;
      expect(req.state).toBe("SATISFIED");
      expect(req.badgeLabel).toBeUndefined();
    });

    it("respects a configured review interval", async () => {
      await db.update(organization).set({ managementReviewIntervalMonths: 1 }).where(eq(organization.id, org.orgId));
      const twoMonthsAgo = new Date();
      twoMonthsAgo.setMonth(twoMonthsAgo.getMonth() - 2);
      await makeReview({ reviewDate: twoMonthsAgo, signed: true });

      await adoptFramework(org, "ISO-9001");
      const readiness = await assessReadiness(org.orgId);
      const req = readiness.frameworks.find((f) => f.code === "ISO-9001")!.requirements.find((r) => r.key === "iso9001_8")!;
      expect(req.evidence).toContain("next review is overdue");
    });
  });

  describe("overdueManagementReviewActions", () => {
    it("lists an open action past its due date", async () => {
      const reviewId = await makeReview({ reviewDate: new Date(), signed: true });
      const actionId = randomUUID();
      await db.insert(managementReviewAction).values({
        id: actionId,
        reviewId,
        description: "Overdue",
        ownerUserId: org.userId,
        dueDate: new Date("2020-01-01"),
        status: "PLANNED",
      });
      const overdue = await overdueManagementReviewActions(reviewId);
      expect(overdue.map((a) => a.id)).toContain(actionId);
    });

    it("does not list a completed action even if past due", async () => {
      const reviewId = await makeReview({ reviewDate: new Date(), signed: true });
      const actionId = randomUUID();
      await db.insert(managementReviewAction).values({
        id: actionId,
        reviewId,
        description: "Done",
        ownerUserId: org.userId,
        dueDate: new Date("2020-01-01"),
        status: "COMPLETED",
        closedAt: new Date(),
      });
      const overdue = await overdueManagementReviewActions(reviewId);
      expect(overdue.map((a) => a.id)).not.toContain(actionId);
    });
  });

  it("the audit chain still verifies after a review is created and its minutes signed", async () => {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE_MANAGEMENT_REVIEW",
      resourceType: "MANAGEMENT_REVIEW",
      resourceId: randomUUID(),
    });
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "SIGN_MANAGEMENT_REVIEW",
      resourceType: "MANAGEMENT_REVIEW",
      resourceId: randomUUID(),
    });

    const verification = await verifyAuditChain(org.orgId);
    expect(verification.valid).toBe(true);
    expect(verification.breaks).toHaveLength(0);
  });
});
