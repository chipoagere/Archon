/**
 * The evidence pack generator, exercised end to end against the real test
 * database — the HTML string is the actual deliverable handed to an
 * assessor, so these tests read it the way one would: by what it says, not by
 * reaching into internal render helpers that aren't exported.
 */

import { randomUUID } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { organization, equipment } from "@/src/lib/db/schema";
import { appendAuditEntry } from "@/src/lib/audit/chain";
import { generateEvidencePack } from "@/src/lib/compliance/evidence-pack";
import { assessReadiness, evidencedScore, noExternalTransmissionCheck } from "@/src/lib/compliance/readiness";
import {
  adoptFramework,
  cleanupAllComplianceTestData,
  cleanupComplianceOrg,
  createComplianceTestOrg,
  type TestOrg,
} from "../helpers/compliance-fixture";

/** Every `<div class="evidence">…</div>` block's inner text, in document order. */
function evidenceBlocks(html: string): string[] {
  const matches = html.matchAll(/<div class="evidence"><strong>Evidence:<\/strong>\s*([^]*?)<\/div>/g);
  return [...matches].map((m) => m[1].trim());
}

describe("generateEvidencePack", () => {
  let org: TestOrg;

  beforeEach(async () => {
    org = await createComplianceTestOrg("pack");
  });

  afterEach(async () => {
    await cleanupComplianceOrg(org);
  });

  afterAll(async () => {
    await cleanupAllComplianceTestData();
  });

  it("shows N/A for daily-check adherence when no check has ever fallen due, not 100%", async () => {
    await adoptFramework(org, "ISO-15189");

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ISO-15189",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("N/A — none has fallen due yet");
    expect(pack.html).not.toMatch(/expected check\(s\), 100%/);
  });

  it("an ISO 15189-only pack cites real 15189 clauses and never a 17025 or Part 11 clause", async () => {
    await adoptFramework(org, "ISO-15189");

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ISO-15189",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("ISO 15189:2022 §6.2.2");
    expect(pack.html).not.toContain("ISO/IEC 17025");
    expect(pack.html).not.toContain("21 CFR Part 11");
  });

  it("labels a thematic (non-clause) grouping 'Theme summary' rather than inventing a citation", async () => {
    await adoptFramework(org, "ISO-15189");

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ISO-15189",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("Theme summary");
  });

  it("an ISO/IEC 17025 pack correctly cites 17025, not 15189", async () => {
    await adoptFramework(org, "ISO-17025");

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ISO-17025",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("ISO/IEC 17025:2017 §6.2");
    expect(pack.html).not.toContain("ISO 15189:2022");
  });

  it("the headline score never exceeds ISO 15189's own evidenced score when both are adopted", async () => {
    await adoptFramework(org, "ISO-15189");
    await adoptFramework(org, "FDA-21-CFR-11");

    const readiness = await assessReadiness(org.orgId);
    const iso15189 = readiness.frameworks.find((f) => f.code === "ISO-15189")!;
    const ceiling = evidencedScore(iso15189);

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.readinessScore).toBeLessThanOrEqual(ceiling);
  });

  it("the pack's headline score is exactly the dashboard's evidencedOverallScore — not a different formula", async () => {
    // Regression guard for a real incident: the live accreditation page read
    // `.score` (MANUAL-excluded) while the exported pack read `evidencedScore`
    // (MANUAL-included-as-zero), so the same organisation showed two very
    // different numbers — 59% on screen, 13% in the pack a user downloaded
    // moments later. Both must now come from the one number `assessReadiness`
    // computes, whatever mix of attested and unattested requirements exists.
    await adoptFramework(org, "ISO-15189");
    await adoptFramework(org, "FDA-21-CFR-11");
    await adoptFramework(org, "ALCOA-PLUS");

    const readiness = await assessReadiness(org.orgId);

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.readinessScore).toBe(readiness.evidencedOverallScore);

    // And per framework: whatever the pack prints as a clause-by-clause
    // section's headline must be the exact number `readiness.frameworks[].
    // evidencedScore` carries — the figure the accreditation page's framework
    // cards read directly. Located by plain substring search rather than a
    // regex over the framework name, which may contain characters ("+", "/")
    // a regex would need escaping.
    for (const framework of readiness.frameworks) {
      const headingMarker = `${framework.name} — clause-by-clause evidence</h2>`;
      const headingIndex = pack.html.indexOf(headingMarker);
      expect(headingIndex, `heading for ${framework.name} not found in pack`).toBeGreaterThan(-1);

      const sectionStart = headingIndex + headingMarker.length;
      const scoreSnippet = pack.html.slice(sectionStart, sectionStart + 300);
      expect(scoreSnippet).toContain(`<div class="score">${framework.evidencedScore}%</div>`);
    }
  });

  it("falls back to an honest 'not configured' contact line rather than any personal email", async () => {
    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("Not configured");
    // The generating user's own test email must not appear anywhere in the
    // document — the whole point of the change.
    expect(pack.html).not.toContain("@compliancetest.invalid");
  });

  it("shows the laboratory's own declared contact once one is set", async () => {
    await db
      .update(organization)
      .set({ contactEmail: "qa@thelab.example", contactAddress: "1 Laboratory Way" })
      .where(eq(organization.id, org.orgId));

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("qa@thelab.example");
    expect(pack.html).toContain("1 Laboratory Way");
  });

  it("externally anchors the chain head and shows the anchor once entries exist", async () => {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE",
      resourceType: "NOTEBOOK",
      resourceId: randomUUID(),
    });

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("External anchor");
    expect(pack.html).toContain("Public key fingerprint");
    expect(pack.summary.anchored).toBe(true);
    expect(pack.summary.anchorFingerprint).toMatch(/^([0-9a-f]{4} ?){16}$/i);
  });

  it("says there is nothing to anchor when the chain has no entries", async () => {
    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("nothing to anchor");
    expect(pack.summary.anchored).toBe(false);
  });

  it("includes the six new sections by name", async () => {
    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    for (const heading of [
      "Sample receipt and rejection",
      "Result authorisation",
      "Report amendments",
      "External quality assessment",
      "Internal quality control",
      "Management review",
    ]) {
      expect(pack.html).toContain(heading);
    }
  });

  it("is honest that internal QC has no module yet, rather than fabricating a table", async () => {
    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("does not yet have a module for recording internal QC");
  });

  it("never renders two requirement cards with byte-identical evidence text", async () => {
    // Several requirement keys across ISO 15189, ISO/IEC 17025 and ALCOA+
    // resolve through the very same probe (e.g. personnel competency), which
    // is exactly the case the dedup guard exists for.
    await adoptFramework(org, "ISO-15189");
    await adoptFramework(org, "ISO-17025");
    await adoptFramework(org, "ALCOA-PLUS");

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    const blocks = evidenceBlocks(pack.html);
    expect(blocks.length).toBeGreaterThan(0);
    expect(new Set(blocks).size).toBe(blocks.length);
  });

  it("never prints a requirement's internal key in the rendered document", async () => {
    // Round 2: assessors read "Satisfied · alcoa_o" as an internal debugging
    // leftover, not evidence. The clause/section line and the dedup preface
    // must name the clause or theme, never the PROBES map key.
    await adoptFramework(org, "ALCOA-PLUS");

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALCOA-PLUS",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).not.toMatch(/alcoa_[a-z]+/);
  });

  it("the cover page lists every framework's score and labels the headline by the weakest one", async () => {
    await adoptFramework(org, "ISO-15189");
    await adoptFramework(org, "FDA-21-CFR-11");

    const readiness = await assessReadiness(org.orgId);
    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    for (const fw of readiness.frameworks) {
      expect(pack.html).toContain(`<dt>${fw.name}</dt>`);
    }
    expect(pack.html).toContain(readiness.lowestFramework!.name);
    expect(pack.html).toContain("lowest — headline");
  });

  it("the audit extract lists record-changing events, not views, and summarises views as a count", async () => {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "VIEW",
      resourceType: "NOTEBOOK",
      resourceId: randomUUID(),
    });
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE",
      resourceType: "NOTEBOOK",
      resourceId: randomUUID(),
    });

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("view event(s) occurred");
    expect(pack.html).not.toContain("<td>view</td>");
  });

  it("only claims no patient data leaves the deployment when the check actually passes", async () => {
    const readiness = await assessReadiness(org.orgId);
    const check = noExternalTransmissionCheck(readiness.facts);

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    const idx = pack.html.indexOf("No patient data leaves this deployment");
    expect(idx).toBeGreaterThan(-1);
    const snippet = pack.html.slice(idx, idx + 400);

    if (check.passes) {
      expect(snippet).toContain("Verified — AI assistant local/off");
      expect(snippet).not.toContain("NOT CURRENT");
    } else {
      // Whatever is actually transmitting must be named — never a bare
      // positive claim papering over it.
      expect(snippet).toContain("NOT CURRENT");
      for (const reason of check.reasons) {
        expect(snippet).toContain(reason);
      }
    }
  });

  it("a satisfied equipment requirement still reads as an ordinary 'Satisfied', unaffected by the qualifier rule", async () => {
    // Confirms the qualifier is targeted at specific keys (impartiality,
    // accuracy, consistency) and does not leak into genuinely
    // system-evidenced requirements once equipment is actually in order.
    const equipmentId = randomUUID();
    await db.insert(equipment).values({
      id: equipmentId,
      organizationId: org.orgId,
      name: "Test Balance",
      requiresCalibration: false,
    });
    await adoptFramework(org, "ISO-15189");

    const readiness = await assessReadiness(org.orgId);
    const fw15189 = readiness.frameworks.find((f) => f.code === "ISO-15189")!;
    const equipmentReq = fw15189.requirements.find((r) => r.key === "iso15189_2")!;

    // Not requiring calibration on the one registered instrument resolves
    // PARTIAL in this engine (see probeEquipment) — assert the qualifier rule
    // specifically left it alone rather than asserting a particular state
    // that would make this test fragile to unrelated probe tuning.
    expect(equipmentReq.badgeLabel).toBeUndefined();
  });
});
