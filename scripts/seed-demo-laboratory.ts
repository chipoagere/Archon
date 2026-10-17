/**
 * Demo data for "Demo Laboratory" — a dedicated demo organisation covering
 * instruments/calibration/daily checks, internal QC (Westgard 1-3s and
 * 2-2s rule firings with corrective actions), external quality assessment
 * (acceptable + unacceptable rounds), a signed management review with an
 * overdue action and a linked SOP (full credit on ISO 15189's 14th
 * requirement, `iso15189_14` — see `src/lib/compliance/readiness.ts`),
 * competencies, draft SOPs, and a sample accept/reject workflow.
 *
 *     npm run demo:seed-laboratory              create (or top up) the data
 *     npm run demo:seed-laboratory -- --remove  delete the organisation
 *
 * Deliberately a *different* organisation from both "Demo Reference
 * Laboratory" (`npm run demo:seed`) and the existing "Demo Laboratory"
 * created by `seed-four-capabilities-demo.ts` (slug
 * `demo-laboratory-capabilities`) — this script uses its own slug,
 * `demo-laboratory`, so none of the three scripts can collide.
 *
 * The hard stop below is the point of this file as much as the data it
 * writes: every write in this script runs only after confirming the target
 * organisation is flagged `isDemo = true` in the database — never by name
 * or slug alone. A real laboratory's organisation must never be in reach of
 * a demo-data script, even if somebody renames or re-slugs it later.
 */

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { db } from "../src/lib/db";
import {
  organization,
  member,
  user as userTable,
  project,
  workflow,
  labSampleType,
  labTest,
  sample,
  sampleStage,
  equipment,
  calibrationRecord,
  instrumentCheck,
  instrumentCheckResult,
  controlMaterial,
  iqcAnalyteLimit,
  iqcRun,
  eqaScheme,
  eqaRound,
  eqaResult,
  managementReview,
  managementReviewAction,
  electronicSignature,
  nonconformity,
  capaAction,
  competency,
  competencyRecord,
  sop,
  organizationFramework,
  auditLog,
  type StageDefinition,
} from "../src/lib/db/schema";
import { appendAuditEntry } from "../src/lib/audit/chain";
import { DEFAULT_AGENDA_INPUTS } from "../src/lib/actions/management-review";

const REQUIRED_ORG_NAME = "Demo Laboratory";
const ORG_SLUG = "demo-laboratory";

const id = () => randomUUID();
const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

/**
 * The hard stop. Every write below runs against `org.id` resolved here, and
 * only after this function has itself confirmed `isDemo = true` on the row
 * it returns — not merely the name or slug the script expects. If this
 * throws, nothing else in the file can touch any other organisation's data.
 */
async function resolveDemoOrgIdOrRefuse(): Promise<string> {
  const existing = await db
    .select({ id: organization.id, name: organization.name, isDemo: organization.isDemo })
    .from(organization)
    .where(eq(organization.slug, ORG_SLUG))
    .limit(1);

  if (existing.length) {
    const org = existing[0];
    if (org.name !== REQUIRED_ORG_NAME) {
      throw new Error(
        `Refusing to seed: organisation at slug "${ORG_SLUG}" is named "${org.name}", not exactly "${REQUIRED_ORG_NAME}". This script never touches a renamed or repurposed organisation.`,
      );
    }
    if (!org.isDemo) {
      throw new Error(
        `Refusing to seed: organisation at slug "${ORG_SLUG}" is NOT flagged isDemo=true in the database. ` +
          `This script only ever creates or writes to a demo-flagged organisation — it will never merge demo ` +
          `data into, or treat as demo, any organisation that was not explicitly created as one.`,
      );
    }
    return org.id;
  }

  const orgId = id();
  await db.insert(organization).values({
    id: orgId,
    name: REQUIRED_ORG_NAME,
    slug: ORG_SLUG,
    isDemo: true,
    createdAt: new Date(),
  });

  // Re-read and re-assert immediately after creation. Paranoid, but the
  // whole point of this script is that the hard stop below is never allowed
  // to pass on an organisation it did not itself confirm is a demo org.
  const [created] = await db
    .select({ id: organization.id, isDemo: organization.isDemo })
    .from(organization)
    .where(eq(organization.id, orgId))
    .limit(1);
  if (!created?.isDemo) {
    throw new Error("Internal error: newly created demo organisation did not persist isDemo=true. Aborting.");
  }
  return orgId;
}

async function upsertUser(email: string, name: string): Promise<string> {
  const [existing] = await db.select().from(userTable).where(eq(userTable.email, email)).limit(1);
  if (existing) return existing.id;
  const userId = id();
  await db.insert(userTable).values({ id: userId, name, email, emailVerified: true });
  return userId;
}

async function main() {
  if (process.argv.includes("--remove")) return remove();

  const orgId = await resolveDemoOrgIdOrRefuse();
  console.log(`Seeding "${REQUIRED_ORG_NAME}" (${orgId})…`);

  // ── Users: lab manager (owner) + analyst (member) ──────────────────────────
  const managerEmail = "manager@demo-laboratory.archon.lab";
  const analystEmail = "analyst@demo-laboratory.archon.lab";
  const managerId = await upsertUser(managerEmail, "Priya Chandrasekaran");
  const analystId = await upsertUser(analystEmail, "Tendai Moyo");

  for (const [userId, role] of [[managerId, "owner"], [analystId, "member"]] as const) {
    const [alreadyMember] = await db
      .select()
      .from(member)
      .where(eq(member.userId, userId))
      .limit(1);
    if (!alreadyMember) {
      await db.insert(member).values({ id: id(), organizationId: orgId, userId, role, createdAt: new Date() });
    }
  }

  // ── Base fixtures: project, workflow (with accept/reject gate), sample type, test ──
  let [proj] = await db.select().from(project).where(eq(project.organizationId, orgId)).limit(1);
  if (!proj) {
    const projectId = id();
    await db.insert(project).values({ id: projectId, name: "Routine Chemistry", organizationId: orgId, createdBy: managerId });
    [proj] = await db.select().from(project).where(eq(project.id, projectId)).limit(1);
  }
  const projectId = proj.id;

  // ── Adopt frameworks so the evidence pack actually covers this org ─────────
  const adoptedCodes = ["ISO-15189", "ISO-9001"];
  const existingAdoptions = await db
    .select({ frameworkCode: organizationFramework.frameworkCode })
    .from(organizationFramework)
    .where(eq(organizationFramework.organizationId, orgId));
  for (const code of adoptedCodes) {
    if (!existingAdoptions.some((a) => a.frameworkCode === code)) {
      await db.insert(organizationFramework).values({
        id: id(),
        organizationId: orgId,
        frameworkCode: code,
        rationale: "Demo Laboratory — seeded for the demo organisation.",
        adoptedBy: managerId,
      });
    }
  }

  let [wf] = await db.select().from(workflow).where(eq(workflow.organizationId, orgId)).limit(1);
  const stages: StageDefinition[] = [
    { key: "intake", name: "Sample Intake", order: 1, fields: [], allowReject: true },
    { key: "testing", name: "Testing", order: 2, fields: [], allowReject: false },
  ];
  if (!wf) {
    const workflowId = id();
    await db.insert(workflow).values({ id: workflowId, name: "Routine intake", organizationId: orgId, stages, createdBy: managerId });
    [wf] = await db.select().from(workflow).where(eq(workflow.id, workflowId)).limit(1);
  }
  const workflowId = wf.id;

  let [sampleType] = await db.select().from(labSampleType).where(eq(labSampleType.organizationId, orgId)).limit(1);
  if (!sampleType) {
    const sampleTypeId = id();
    await db.insert(labSampleType).values({ id: sampleTypeId, organizationId: orgId, name: "Serum", abbreviation: "SER", workflowId });
    [sampleType] = await db.select().from(labSampleType).where(eq(labSampleType.id, sampleTypeId)).limit(1);
  }
  const sampleTypeId = sampleType.id;

  let [glucoseTest] = await db
    .select()
    .from(labTest)
    .where(eq(labTest.organizationId, orgId))
    .limit(1);
  if (!glucoseTest) {
    const testId = id();
    await db.insert(labTest).values({
      id: testId,
      organizationId: orgId,
      sampleTypeId,
      name: "Glucose",
      code: "glucose",
      resultType: "DECIMAL",
      unit: "mg/dL",
      requiresInstrument: true,
    });
    [glucoseTest] = await db.select().from(labTest).where(eq(labTest.id, testId)).limit(1);
  }
  const testId = glucoseTest.id;

  // ── 3 instruments, each with a calibration record and a daily check ────────
  const instrumentDefs = [
    { name: "Chemistry Analyser A1", serial: "A1-2024-0091" },
    { name: "Chemistry Analyser A2", serial: "A2-2024-0092" },
    { name: "Haematology Analyser H1", serial: "H1-2024-0045" },
  ];
  const instrumentIds: string[] = [];
  const allOrgEquipment = await db.select().from(equipment).where(eq(equipment.organizationId, orgId));
  for (const def of instrumentDefs) {
    const existingEq = allOrgEquipment.find((r) => r.serialNumber === def.serial);
    if (!existingEq) {
      const equipmentId = id();
      await db.insert(equipment).values({
        id: equipmentId,
        organizationId: orgId,
        name: def.name,
        serialNumber: def.serial,
        requiresCalibration: true,
        calibrationIntervalMonths: 12,
        lastCalibrationDate: daysAgo(30),
        nextCalibrationDate: daysAgo(-335),
      });
      await db.insert(calibrationRecord).values({
        id: id(),
        equipmentId,
        organizationId: orgId,
        performedAt: daysAgo(30),
        nextDueAt: daysAgo(-335),
        result: "PASS",
        performedByExternal: "Demo Calibration Services Ltd",
        certificateNumber: `CAL-${def.serial}-2026`,
      });
      const checkId = id();
      await db.insert(instrumentCheck).values({
        id: checkId,
        equipmentId,
        organizationId: orgId,
        name: "Daily temperature check",
        kind: "NUMERIC",
        frequency: "DAILY",
        unit: "°C",
        targetValue: 20,
        tolerance: 2,
        referenceStandard: "Calibrated thermometer T-001",
      });
      await db.insert(instrumentCheckResult).values({
        id: id(),
        checkId,
        equipmentId,
        organizationId: orgId,
        checkDate: new Date().toISOString().slice(0, 10),
        performedAt: new Date(),
        value: 20.3,
        deviation: 0.3,
        outcome: "PASS",
        performedBy: analystId,
      });
      instrumentIds.push(equipmentId);
    } else {
      instrumentIds.push(existingEq.id);
    }
  }
  const [instrumentA1, instrumentA2] = instrumentIds;

  // ── Internal QC: one control material, two levels, firing 1-3s and 2-2s ────
  // Westgard rule firing verified against the real evaluator
  // (`src/lib/lab/westgard.ts`) before these values were chosen — not guessed:
  //   - 1-3s: a single point beyond mean ± 3SD (100 ± 2 → 93 is beyond 94).
  //   - 2-2s: two DIFFERENT levels in the SAME run both beyond mean ± 2SD on
  //     the same side (Level 1: 100±2 → 105 is beyond 104; Level 2: 50±1 →
  //     53 is beyond 52; both "above", different levels, same runGroupId).
  let [material] = await db.select().from(controlMaterial).where(eq(controlMaterial.organizationId, orgId)).limit(1);
  if (!material) {
    const materialId = id();
    await db.insert(controlMaterial).values({
      id: materialId,
      organizationId: orgId,
      name: "Chemistry Control",
      lot: "LOT-2026-A",
      level: "Multi-level",
    });
    [material] = await db.select().from(controlMaterial).where(eq(controlMaterial.id, materialId)).limit(1);
  }
  const materialId = material.id;

  async function getOrCreateLimit(level: string, mean: string, sd: string) {
    const rows = await db.select().from(iqcAnalyteLimit).where(eq(iqcAnalyteLimit.organizationId, orgId));
    const existing = rows.find((r) => r.level === level && r.testId === testId && r.instrumentId === instrumentA1);
    if (existing) return existing.id;
    const limitId = id();
    await db.insert(iqcAnalyteLimit).values({
      id: limitId,
      organizationId: orgId,
      testId,
      instrumentId: instrumentA1,
      controlMaterialId: materialId,
      level,
      lot: "LOT-2026-A",
      mean,
      sd,
      source: "IN_LAB",
      effectiveDate: daysAgo(60),
      expectedFrequency: "DAILY",
    });
    return limitId;
  }

  const limitLevel1 = await getOrCreateLimit("1", "100", "2");
  const limitLevel2 = await getOrCreateLimit("2", "50", "1");

  const existingIqcRuns = await db.select().from(iqcRun).where(eq(iqcRun.organizationId, orgId));
  const existingNonconformities = await db.select().from(nonconformity).where(eq(nonconformity.organizationId, orgId));
  const hasNc = (reference: string) => existingNonconformities.some((n) => n.reference === reference);

  // Clean baseline run (no violation) so adherence isn't 100% rejected.
  // Numeric columns round-trip as fixed-scale strings (e.g. "100.500000"),
  // so idempotency here is checked by a prefix match, not exact string
  // equality — the IQC/EQA blocks below instead key off the nonconformity's
  // unique `reference`, which does not have this problem.
  if (!existingIqcRuns.some((r) => r.value.startsWith("100.5"))) {
    await db.insert(iqcRun).values({
      id: id(),
      organizationId: orgId,
      testId,
      instrumentId: instrumentA1,
      controlMaterialId: materialId,
      limitId: limitLevel1,
      level: "1",
      lot: "LOT-2026-A",
      runGroupId: id(),
      value: "100.5",
      performedAt: daysAgo(5),
      operatorId: analystId,
      severity: "none",
    });
  }

  // 1-3s reject — Level 1, single point beyond mean ± 3SD.
  if (!hasNc("NC-DEMO-LAB-IQC-1-3S")) {
    const ncId = id();
    await db.insert(nonconformity).values({
      id: ncId,
      organizationId: orgId,
      reference: "NC-DEMO-LAB-IQC-1-3S",
      title: "Internal QC rejection — 1-3s (Level 1 glucose control)",
      description: "Control value 93 mg/dL fell beyond mean ± 3SD (mean 100, SD 2). Demo rejected run.",
      severity: "MAJOR",
      status: "ACTION_PLANNED",
      source: "IQC_REJECTION",
    });
    await db.insert(capaAction).values({
      id: id(),
      nonconformityId: ncId,
      actionType: "CORRECTIVE",
      description: "Analyser A1 recalibrated; control re-run and confirmed within limits before patient testing resumed.",
      status: "COMPLETED",
      completedAt: daysAgo(3),
      createdBy: managerId,
    });
    await db.insert(iqcRun).values({
      id: id(),
      organizationId: orgId,
      testId,
      instrumentId: instrumentA1,
      controlMaterialId: materialId,
      limitId: limitLevel1,
      level: "1",
      lot: "LOT-2026-A",
      runGroupId: id(),
      value: "93",
      performedAt: daysAgo(4),
      operatorId: analystId,
      severity: "reject",
      violations: [{ rule: "1-3s", severity: "reject", pointIds: ["demo-1-3s"] }],
      nonconformityId: ncId,
    });
    await appendAuditEntry({
      organizationId: orgId,
      userId: analystId,
      action: "RECORD_IQC_RUN",
      resourceType: "IQC_RUN",
      resourceId: ncId,
      metadata: { demo: true, rule: "1-3s" },
    });
  }

  // 2-2s reject — same run, Level 1 (105, >104) and Level 2 (53, >52), both above.
  if (!hasNc("NC-DEMO-LAB-IQC-2-2S")) {
    const ncId = id();
    await db.insert(nonconformity).values({
      id: ncId,
      organizationId: orgId,
      reference: "NC-DEMO-LAB-IQC-2-2S",
      title: "Internal QC rejection — 2-2s (Level 1 + Level 2 glucose controls)",
      description:
        "Level 1 control (105, mean 100 SD 2) and Level 2 control (53, mean 50 SD 1) both exceeded +2SD in the same run. Demo rejected run.",
      severity: "MAJOR",
      status: "ACTION_PLANNED",
      source: "IQC_REJECTION",
    });
    await db.insert(capaAction).values({
      id: id(),
      nonconformityId: ncId,
      actionType: "CORRECTIVE",
      description: "Fresh control material reconstituted and both levels re-run; both within limits on repeat.",
      status: "COMPLETED",
      completedAt: daysAgo(2),
      createdBy: managerId,
    });
    const runGroupId = id();
    await db.insert(iqcRun).values([
      {
        id: id(),
        organizationId: orgId,
        testId,
        instrumentId: instrumentA1,
        controlMaterialId: materialId,
        limitId: limitLevel1,
        level: "1",
        lot: "LOT-2026-A",
        runGroupId,
        value: "105",
        performedAt: daysAgo(2),
        operatorId: analystId,
        severity: "reject",
        violations: [{ rule: "2-2s", severity: "reject", pointIds: ["demo-2-2s-l1", "demo-2-2s-l2"] }],
        nonconformityId: ncId,
      },
      {
        id: id(),
        organizationId: orgId,
        testId,
        instrumentId: instrumentA1,
        controlMaterialId: materialId,
        limitId: limitLevel2,
        level: "2",
        lot: "LOT-2026-A",
        runGroupId,
        value: "53",
        performedAt: daysAgo(2),
        operatorId: analystId,
        severity: "reject",
        violations: [{ rule: "2-2s", severity: "reject", pointIds: ["demo-2-2s-l1", "demo-2-2s-l2"] }],
        nonconformityId: ncId,
      },
    ]);
    await appendAuditEntry({
      organizationId: orgId,
      userId: analystId,
      action: "RECORD_IQC_RUN",
      resourceType: "IQC_RUN",
      resourceId: ncId,
      metadata: { demo: true, rule: "2-2s" },
    });
  }

  // ── EQA scheme, 2 rounds: one acceptable, one unacceptable with action ─────
  let [scheme] = await db.select().from(eqaScheme).where(eq(eqaScheme.organizationId, orgId)).limit(1);
  if (!scheme) {
    const schemeId = id();
    await db.insert(eqaScheme).values({ id: schemeId, organizationId: orgId, provider: "Demo EQA Provider", programme: "General Chemistry", testIds: [testId] });
    [scheme] = await db.select().from(eqaScheme).where(eq(eqaScheme.id, schemeId)).limit(1);
  }
  const schemeId = scheme.id;

  const existingRounds = await db.select().from(eqaRound).where(eq(eqaRound.organizationId, orgId));

  if (!existingRounds.some((r) => r.roundIdentifier === "2026-C1")) {
    const roundId = id();
    await db.insert(eqaRound).values({
      id: roundId,
      organizationId: orgId,
      schemeId,
      roundIdentifier: "2026-C1",
      sampleReceivedDate: daysAgo(40),
      resultDueDate: daysAgo(34),
      submittedDate: daysAgo(35),
      evaluationReceivedDate: daysAgo(25),
    });
    await db.insert(eqaResult).values({ id: id(), organizationId: orgId, roundId, testId, value: "99", score: "0.8", acceptable: true });
    await appendAuditEntry({
      organizationId: orgId,
      userId: analystId,
      action: "CREATE_EQA_ROUND",
      resourceType: "EQA_ROUND",
      resourceId: roundId,
      metadata: { demo: true, acceptable: true },
    });
  }

  if (!existingRounds.some((r) => r.roundIdentifier === "2026-C2")) {
    const roundId = id();
    await db.insert(eqaRound).values({
      id: roundId,
      organizationId: orgId,
      schemeId,
      roundIdentifier: "2026-C2",
      sampleReceivedDate: daysAgo(20),
      resultDueDate: daysAgo(14),
      submittedDate: daysAgo(15),
      evaluationReceivedDate: daysAgo(5),
    });
    await db.insert(eqaResult).values({ id: id(), organizationId: orgId, roundId, testId, value: "120", score: "-3.4", acceptable: false });

    const ncId = id();
    await db.insert(nonconformity).values({
      id: ncId,
      organizationId: orgId,
      reference: "NC-DEMO-LAB-EQA-C2",
      title: "EQA unacceptable result — round 2026-C2",
      description: "Glucose EQA result scored -3.4 SDI, outside the acceptable range. Demo unacceptable round.",
      severity: "MAJOR",
      status: "ACTION_PLANNED",
      source: "EQA_UNACCEPTABLE",
    });
    await db.insert(capaAction).values({
      id: id(),
      nonconformityId: ncId,
      actionType: "CORRECTIVE",
      description: "Reviewed method calibration and re-verified against internal QC; next round result confirmed acceptable.",
      status: "COMPLETED",
      completedAt: daysAgo(2),
      createdBy: managerId,
    });
    await appendAuditEntry({
      organizationId: orgId,
      userId: analystId,
      action: "CREATE_EQA_ROUND",
      resourceType: "EQA_ROUND",
      resourceId: roundId,
      metadata: { demo: true, acceptable: false },
    });
  }

  // ── A few draft SOPs (no file uploaded yet — early/working documents) ──────
  const draftSopTitles = [
    "Glucose Analysis — Chemistry Analyser SOP",
    "Internal Quality Control Procedure",
    "Sample Receipt and Rejection Procedure",
  ];
  const existingSops = await db.select().from(sop).where(eq(sop.organizationId, orgId));
  let managementReviewSopId: string | null = null;
  for (const title of draftSopTitles) {
    const row = existingSops.find((s) => s.title === title);
    if (!row) {
      await db.insert(sop).values({
        id: id(),
        title,
        description: `Draft — ${title}, pending final review and sign-off.`,
        category: "Quality",
        sopType: "steps",
        steps: [],
        version: "v0.1-draft",
        organizationId: orgId,
        createdBy: managerId,
      });
    }
  }
  // Dedicated management-review procedure SOP, linked from the org so the
  // new iso15189_14 requirement reaches full "Satisfied" credit.
  const mrSopTitle = "Management Review Procedure";
  let mrSop = existingSops.find((s) => s.title === mrSopTitle);
  if (!mrSop) {
    const sopId = id();
    await db.insert(sop).values({
      id: sopId,
      title: mrSopTitle,
      description: "Procedure for conducting periodic management review — ISO 15189 §8.9.",
      category: "Quality",
      sopType: "steps",
      steps: [],
      version: "v1.0",
      organizationId: orgId,
      createdBy: managerId,
    });
    [mrSop] = await db.select().from(sop).where(eq(sop.id, sopId)).limit(1);
  }
  managementReviewSopId = mrSop!.id;

  await db
    .update(organization)
    .set({ managementReviewSopId })
    .where(eq(organization.id, orgId));

  // ── Signed management review with one overdue action ───────────────────────
  const [existingReview] = await db.select().from(managementReview).where(eq(managementReview.organizationId, orgId)).limit(1);
  if (!existingReview) {
    const reviewId = id();
    await db.insert(managementReview).values({
      id: reviewId,
      organizationId: orgId,
      reviewDate: daysAgo(10),
      chairUserId: managerId,
      attendeeUserIds: [managerId, analystId],
      agendaInputs: DEFAULT_AGENDA_INPUTS.map((item) => ({ item, checked: true })),
      decisions: "Demo decisions: continue current QC schedule; follow up on both IQC rejections and the unacceptable EQA round.",
      minutes: "Demo minutes for the seeded Demo Laboratory management review.",
      snapshot: {
        nonconformityOpenCount: 0,
        nonconformityOverdueCount: 0,
        iqcRejectedRunCount: 2,
        iqcRejectedRunsWithoutActionCount: 0,
        eqaUnacceptableCount: 1,
        eqaOverdueRoundCount: 0,
        competencyExpiredCount: 0,
        equipmentOverdueCount: 0,
        auditChainValid: true,
        evidencedOverallScore: 0,
      },
      createdBy: managerId,
    });
    // Overdue action — due date in the past, not yet closed.
    await db.insert(managementReviewAction).values({
      id: id(),
      reviewId,
      description: "Revalidate analyst competency for glucose method following the 2-2s rejection",
      ownerUserId: managerId,
      dueDate: daysAgo(3),
      status: "IN_PROGRESS",
    });
    await db.insert(electronicSignature).values({
      id: id(),
      organizationId: orgId,
      resourceType: "MANAGEMENT_REVIEW",
      resourceId: reviewId,
      userId: managerId,
      signerName: "Priya Chandrasekaran",
      signerEmail: managerEmail,
      signerRole: "owner",
      meaning: "APPROVAL",
      statement: "I approve this record and authorise its use for its intended purpose.",
      contentHash: "demo0000000000000000000000000000000000000000000000000000000001",
      signedAt: daysAgo(10),
    });
    await appendAuditEntry({
      organizationId: orgId,
      userId: managerId,
      action: "SIGN_MANAGEMENT_REVIEW",
      resourceType: "MANAGEMENT_REVIEW",
      resourceId: reviewId,
      metadata: { demo: true },
    });
  }

  // ── 3 competencies with records ─────────────────────────────────────────────
  const competencyDefs = [
    { name: "Glucose Method — Chemistry Analyser", category: "Chemistry" },
    { name: "Internal QC Westgard Evaluation", category: "Quality" },
    { name: "Sample Receipt and Rejection", category: "Pre-analytical" },
  ];
  const existingCompetencies = await db.select().from(competency).where(eq(competency.organizationId, orgId));
  for (const def of competencyDefs) {
    let row = existingCompetencies.find((c) => c.name === def.name);
    if (!row) {
      const competencyId = id();
      await db.insert(competency).values({
        id: competencyId,
        organizationId: orgId,
        name: def.name,
        category: def.category,
        revalidationMonths: 12,
        createdBy: managerId,
      });
      [row] = await db.select().from(competency).where(eq(competency.id, competencyId)).limit(1);
    }
    const existingRecord = await db
      .select()
      .from(competencyRecord)
      .where(eq(competencyRecord.competencyId, row!.id));
    if (!existingRecord.some((r) => r.userId === analystId)) {
      await db.insert(competencyRecord).values({
        id: id(),
        competencyId: row!.id,
        organizationId: orgId,
        userId: analystId,
        status: "COMPETENT",
        trainingCompletedAt: daysAgo(60),
        assessedAt: daysAgo(45),
        assessedBy: managerId,
        assessmentNotes: "Demo assessment — competent, direct observation and result review.",
        validUntil: daysAgo(-305),
      });
    }
  }

  // ── Samples through the accept/reject gate — at least one rejected ─────────
  const existingSamples = await db.select().from(sample).where(eq(sample.projectId, projectId));
  if (!existingSamples.some((s) => s.externalId === "DEMO-LAB-1001")) {
    const sampleId = id();
    await db.insert(sample).values({
      id: sampleId,
      externalId: "DEMO-LAB-1001",
      projectId,
      sampleTypeId,
      workflowId,
      currentStage: "testing",
      status: "IN_PROGRESS",
    });
    await db.insert(sampleStage).values({
      id: id(),
      sampleId,
      stageKey: "intake",
      status: "COMPLETED",
      completedBy: analystId,
      completedAt: daysAgo(1),
    });
  }
  if (!existingSamples.some((s) => s.externalId === "DEMO-LAB-1002")) {
    // Rejected at the intake quality gate — haemolysed specimen, demo.
    const sampleId = id();
    await db.insert(sample).values({
      id: sampleId,
      externalId: "DEMO-LAB-1002",
      projectId,
      sampleTypeId,
      workflowId,
      currentStage: "intake",
      status: "REJECTED",
    });
    await db.insert(sampleStage).values({
      id: id(),
      sampleId,
      stageKey: "intake",
      status: "REJECTED",
      notes: "Specimen grossly haemolysed on receipt — rejected per acceptance criteria. Demo rejection.",
      completedBy: analystId,
      completedAt: daysAgo(1),
    });
    await appendAuditEntry({
      organizationId: orgId,
      userId: analystId,
      action: "REJECT_SAMPLE",
      resourceType: "SAMPLE",
      resourceId: sampleId,
      metadata: { demo: true, reason: "Grossly haemolysed specimen" },
    });
  }

  console.log(`Done. Organisation slug: ${ORG_SLUG}`);
}

async function remove() {
  const [org] = await db.select().from(organization).where(eq(organization.slug, ORG_SLUG)).limit(1);
  if (!org) {
    console.log(`No organisation at slug "${ORG_SLUG}" — nothing to remove.`);
    return;
  }
  if (org.name !== REQUIRED_ORG_NAME) {
    throw new Error(`Refusing to remove: organisation at slug "${ORG_SLUG}" is named "${org.name}", not exactly "${REQUIRED_ORG_NAME}".`);
  }
  if (!org.isDemo) {
    throw new Error(`Refusing to remove: organisation at slug "${ORG_SLUG}" is NOT flagged isDemo=true. This script never deletes a non-demo organisation.`);
  }

  console.log(`Removing "${org.name}" (${org.id})…`);
  await db.delete(auditLog).where(eq(auditLog.organizationId, org.id));

  // `project` (and anything chained only through it) is ON DELETE NO ACTION
  // against organization, unlike most of this schema — clear it explicitly.
  const { sampleResult } = await import("../src/lib/db/schema");
  const projects = await db.select({ id: project.id }).from(project).where(eq(project.organizationId, org.id));
  for (const p of projects) {
    const samplesInProject = await db.select({ id: sample.id }).from(sample).where(eq(sample.projectId, p.id));
    for (const s of samplesInProject) {
      await db.delete(sampleResult).where(eq(sampleResult.sampleId, s.id));
      await db.delete(sampleStage).where(eq(sampleStage.sampleId, s.id));
    }
    await db.delete(sample).where(eq(sample.projectId, p.id));
  }
  await db.delete(project).where(eq(project.organizationId, org.id));

  await db.delete(organization).where(eq(organization.id, org.id));
  console.log("Done.");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => process.exit());
