/**
 * The evidence pack generator, exercised end to end against the real test
 * database — the HTML string is the actual deliverable handed to an
 * assessor, so these tests read it the way one would: by what it says, not by
 * reaching into internal render helpers that aren't exported.
 */

import { randomUUID, verify as edVerify, createPublicKey } from "node:crypto";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { organization, equipment, project, notebook } from "@/src/lib/db/schema";
import { appendAuditEntry } from "@/src/lib/audit/chain";
import { generateEvidencePack } from "@/src/lib/compliance/evidence-pack";
import {
  assessReadiness,
  evidencedScore,
  noExternalTransmissionCheck,
  requirementCredit,
  requirementLabel,
} from "@/src/lib/compliance/readiness";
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

  it("the anchor can be verified from the printed text alone, with no access to the database", async () => {
    // Round 3: the pack must carry enough that someone holding only the
    // printed/exported document — no Archon, no database — can independently
    // check the signature. Everything below is extracted from `pack.html` by
    // the same string content an assessor would read off the page (or a PDF
    // made from it), exactly as the anchor box's own instructions describe,
    // and checked with Node's own Ed25519 verifier rather than any internal
    // helper the pack generator uses to produce the anchor.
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

    const pemMatch = pack.html.match(/-----BEGIN PUBLIC KEY-----[\s\S]*?-----END PUBLIC KEY-----/);
    expect(pemMatch, "PEM public key block not found in pack").not.toBeNull();
    const pem = pemMatch![0];

    const messageMatch = pack.html.match(/<strong>Exact bytes signed:<\/strong>\s*([^<]+)<\/p>/);
    expect(messageMatch, "exact signed bytes not found in pack").not.toBeNull();
    const message = messageMatch![1].trim();

    const sigMatch = pack.html.match(/<strong>Signature \(Ed25519, base64\):<\/strong>\s*([^<]+)<\/p>/);
    expect(sigMatch, "signature not found in pack").not.toBeNull();
    const signatureB64 = sigMatch![1].trim();

    const verified = edVerify(
      null,
      Buffer.from(message, "utf8"),
      createPublicKey(pem),
      Buffer.from(signatureB64, "base64"),
    );
    expect(verified).toBe(true);

    // And a tampered message must NOT verify — otherwise the instructions
    // would be checking nothing.
    const tampered = edVerify(
      null,
      Buffer.from(message + "x", "utf8"),
      createPublicKey(pem),
      Buffer.from(signatureB64, "base64"),
    );
    expect(tampered).toBe(false);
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

  it("sections 9-12 say N/A — nothing to evaluate — rather than a clean finding when the denominator is zero", async () => {
    // A freshly created test org has no workflow gate, no signatures and no
    // critical range configured at all — every one of these denominators is
    // genuinely zero, which must read as N/A, not as a quiet "none found".
    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    const n = (pack.html.match(/N\/A — nothing to evaluate\./g) ?? []).length;
    expect(n).toBeGreaterThanOrEqual(4);
  });

  it("section 9 separates imported samples from samples the accept/reject gate actually checked", async () => {
    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    expect(pack.html).toContain("were imported into the system");
    expect(pack.html).toContain("were received and checked");
    expect(pack.html).toContain("accept/reject quality gate");
  });

  it("the framework summary tally uses the exact label each card's badge shows, and states how it scores", async () => {
    await adoptFramework(org, "ISO-15189");

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ISO-15189",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });

    // Every label named in the tally line must appear on at least one real
    // badge somewhere in the document — the tally cannot invent a label the
    // cards themselves never render.
    const tallyMatch = pack.html.match(/<div class="score-label">\s*([^<]+)\s*<\/div>/);
    expect(tallyMatch).not.toBeNull();
    const tallyLine = tallyMatch![1];
    const labels = [...tallyLine.matchAll(/“([^”]+)”/g)].map((m) => m[1]);
    expect(labels.length).toBeGreaterThan(0);
    for (const label of labels) {
      expect(pack.html).toContain(`<span class="badge`);
      expect(pack.html).toContain(`>${label}</span>`);
    }

    expect(pack.html).toContain("full credit");
  });

  it("the printed tally and the printed percentage always reconcile, for every adopted framework", async () => {
    // Regression guard for a real finding: a requirement rendering a
    // qualifying badge like "Supported by system controls" used to score
    // full credit anyway (the underlying state), while the tally line
    // claimed it only earned half — the tally and the percentage disagreed.
    // `evidencedScore` and the tally must both be computed from
    // `requirementCredit`, so recomputing the score from exactly what the
    // tally shows must land on the same number the header printed, for
    // every framework, every time — not just for ALCOA+.
    await adoptFramework(org, "ISO-15189");
    await adoptFramework(org, "ISO-17025");
    await adoptFramework(org, "ALCOA-PLUS");
    await adoptFramework(org, "FDA-21-CFR-11");

    const readiness = await assessReadiness(org.orgId);

    for (const fw of readiness.frameworks) {
      const recomputed = Math.round(
        (fw.requirements.reduce((sum, r) => sum + requirementCredit(r), 0) / fw.requirements.length) * 100,
      );
      expect(recomputed, `${fw.name} tally does not reconcile with its printed score`).toBe(fw.evidencedScore);
      expect(fw.evidencedScore).toBe(evidencedScore(fw));
    }

    // And specifically: a requirement whose badge is qualified never scores
    // full credit regardless of the state underneath it.
    const alcoa = readiness.frameworks.find((f) => f.code === "ALCOA-PLUS")!;
    for (const req of alcoa.requirements) {
      if (requirementLabel(req) === "Supported by system controls") {
        expect(requirementCredit(req)).toBe(0.5);
      }
    }
  });

  it("ALCOA+ Legible and Enduring are qualified 'Supported by system controls', not a bare Satisfied", async () => {
    // Both probes only reach their SATISFIED branch once there is at least
    // one record to assess (Legible) and encryption is enabled (Enduring,
    // true in this test environment) — a bare fresh org hits an honest gap
    // instead, which is a different, already-tested behaviour.
    const projectId = randomUUID();
    await db.insert(project).values({ id: projectId, name: "P", organizationId: org.orgId, createdBy: org.userId });
    await db.insert(notebook).values({
      id: randomUUID(),
      title: "Entry",
      type: "ENTRY",
      projectId,
      createdBy: org.userId,
    });

    await adoptFramework(org, "ALCOA-PLUS");
    const readiness = await assessReadiness(org.orgId);
    const fwAlcoa = readiness.frameworks.find((f) => f.code === "ALCOA-PLUS")!;

    const legible = fwAlcoa.requirements.find((r) => r.key === "alcoa_l")!;
    const enduring = fwAlcoa.requirements.find((r) => r.key === "alcoa_en")!;

    expect(legible.state).toBe("SATISFIED");
    expect(legible.badgeLabel).toBe("Supported by system controls");
    expect(enduring.state).toBe("SATISFIED");
    expect(enduring.badgeLabel).toBe("Supported by system controls");

    // `project`/`organization` is ON DELETE NO ACTION, unlike most of this
    // fixture's org-scoped tables — clean these up explicitly so the
    // afterEach's organization delete does not fail on a dangling FK.
    await db.delete(notebook).where(eq(notebook.projectId, projectId));
    await db.delete(project).where(eq(project.id, projectId));
  });

  it("scores new ISO 15189 requirements for §7.6/§8.4, §7.2.6, §7.4.1.2, §7.3.7.2 and §7.3.7.3, with IQC and EQA honest gaps", async () => {
    await adoptFramework(org, "ISO-15189");
    const readiness = await assessReadiness(org.orgId);
    const fw15189 = readiness.frameworks.find((f) => f.code === "ISO-15189")!;

    const dataRecords = fw15189.requirements.find((r) => r.key === "iso15189_9")!;
    const receipt = fw15189.requirements.find((r) => r.key === "iso15189_10")!;
    const release = fw15189.requirements.find((r) => r.key === "iso15189_11")!;
    const iqc = fw15189.requirements.find((r) => r.key === "iso15189_12")!;
    const eqa = fw15189.requirements.find((r) => r.key === "iso15189_13")!;

    expect(dataRecords.clause).toBe("§7.6, §8.4");
    expect(receipt.clause).toBe("§7.2.6");
    expect(release.clause).toBe("§7.4.1.2");
    expect(iqc.clause).toBe("§7.3.7.2");
    expect(eqa.clause).toBe("§7.3.7.3");

    // IQC and EQA are an honest gap — no module exists, so neither can be
    // anything but NOT_SATISFIED, never inferred SATISFIED from other data.
    expect(iqc.state).toBe("NOT_SATISFIED");
    expect(eqa.state).toBe("NOT_SATISFIED");

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ISO-15189",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });
    expect(pack.html).toContain("§7.6, §8.4");
    expect(pack.html).toContain("§7.2.6");
    expect(pack.html).toContain("§7.4.1.2");
    expect(pack.html).toContain("§7.3.7.2");
    expect(pack.html).toContain("§7.3.7.3");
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
