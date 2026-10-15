/**
 * Demo data for the four capabilities built in this round: per-result
 * instrument attribution, internal QC (Westgard), external quality
 * assessment, and management review.
 *
 *     npm run demo:seed-capabilities           create (or top up) the data
 *     npm run demo:seed-capabilities -- --remove   delete the organisation
 *
 * Writes to exactly one organisation, named exactly "Demo Laboratory" —
 * created fresh if it does not already exist. This is deliberately a
 * *different* organisation from "Demo Reference Laboratory"
 * (`npm run demo:seed`): that script's demo already exists and is not
 * touched here.
 *
 * The guard below is the point of this file as much as the data it
 * writes: it refuses to run against anything other than an organisation
 * named exactly "Demo Laboratory", by exact string match — never a slug
 * lookup, never "contains", never case-insensitive. A real laboratory's
 * organisation (this codebase's own development database has carried a
 * real one) must never be in reach of a demo-data script.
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
  sampleResult,
  equipment,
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
  type StageDefinition,
} from "../src/lib/db/schema";
import { appendAuditEntry } from "../src/lib/audit/chain";
import { DEFAULT_AGENDA_INPUTS } from "../src/lib/actions/management-review";

const REQUIRED_ORG_NAME = "Demo Laboratory";
const ORG_SLUG = "demo-laboratory-capabilities";

const id = () => randomUUID();
const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

/**
 * The hard stop. Every write below runs against `org.id` resolved here —
 * if this throws, nothing else in the file can touch any other
 * organisation's data, including the real one this database has held.
 */
async function resolveDemoOrgIdOrRefuse(): Promise<string> {
  const existing = await db
    .select({ id: organization.id, name: organization.name })
    .from(organization)
    .where(eq(organization.slug, ORG_SLUG))
    .limit(1);

  if (existing.length) {
    if (existing[0].name !== REQUIRED_ORG_NAME) {
      throw new Error(
        `Refusing to seed: organisation at slug "${ORG_SLUG}" is named "${existing[0].name}", not exactly "${REQUIRED_ORG_NAME}". This script never touches a renamed or repurposed organisation.`,
      );
    }
    return existing[0].id;
  }

  const orgId = id();
  await db.insert(organization).values({ id: orgId, name: REQUIRED_ORG_NAME, slug: ORG_SLUG, createdAt: new Date() });
  return orgId;
}

async function main() {
  if (process.argv.includes("--remove")) return remove();

  const orgId = await resolveDemoOrgIdOrRefuse();
  console.log(`Seeding "${REQUIRED_ORG_NAME}" (${orgId})…`);

  const userEmail = "chair@demo-capabilities.archon.lab";
  let [demoUser] = await db.select().from(userTable).where(eq(userTable.email, userEmail)).limit(1);
  if (!demoUser) {
    const userId = id();
    await db.insert(userTable).values({ id: userId, name: "Dr. Amara Nwosu", email: userEmail, emailVerified: true });
    [demoUser] = await db.select().from(userTable).where(eq(userTable.id, userId)).limit(1);
  }
  const userId = demoUser.id;

  const [existingMember] = await db
    .select()
    .from(member)
    .where(eq(member.organizationId, orgId))
    .limit(1);
  if (!existingMember) {
    await db.insert(member).values({ id: id(), organizationId: orgId, userId, role: "owner", createdAt: new Date() });
  }

  // ── Base fixtures: project, workflow, sample type, test, instrument ────────
  const projectId = id();
  await db.insert(project).values({ id: projectId, name: "Routine Chemistry", organizationId: orgId, createdBy: userId });

  const workflowId = id();
  const stages: StageDefinition[] = [{ key: "intake", name: "Intake", order: 1, fields: [], allowReject: true }];
  await db.insert(workflow).values({ id: workflowId, name: "Routine intake", organizationId: orgId, stages, createdBy: userId });

  const sampleTypeId = id();
  await db.insert(labSampleType).values({ id: sampleTypeId, organizationId: orgId, name: "Serum", abbreviation: "SER", workflowId });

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

  const instrumentId = id();
  await db.insert(equipment).values({
    id: instrumentId,
    organizationId: orgId,
    name: "Chemistry Analyser A1",
    serialNumber: "A1-2024-0091",
    requiresCalibration: true,
    nextCalibrationDate: daysAgo(-180),
  });

  // ── Phase 1: attributed results ─────────────────────────────────────────────
  for (let i = 0; i < 3; i++) {
    const sampleId = id();
    await db.insert(sample).values({
      id: sampleId,
      externalId: `DEMO-${1000 + i}`,
      projectId,
      sampleTypeId,
      workflowId,
      currentStage: "intake",
    });
    await db.insert(sampleResult).values({
      id: id(),
      organizationId: orgId,
      sampleId,
      testId,
      testCode: "glucose",
      testName: "Glucose",
      unit: "mg/dL",
      resultType: "DECIMAL",
      valueNumeric: 95 + i,
      flag: "NORMAL",
      instrumentId,
      instrumentName: "Chemistry Analyser A1",
      instrumentSerialNumber: "A1-2024-0091",
      instrumentCalibrationOverdue: false,
      instrumentCheckOverdue: false,
    });
    await appendAuditEntry({
      organizationId: orgId,
      userId,
      action: "ENTER_RESULTS",
      resourceType: "SAMPLE_RESULT",
      resourceId: sampleId,
      metadata: { instrumentId, demo: true },
    });
  }

  // ── Phase 2: internal QC — one clean run, one rejected run with an action ──
  const materialId = id();
  await db.insert(controlMaterial).values({ id: materialId, organizationId: orgId, name: "Chemistry Control Level 1", lot: "LOT-2026-A", level: "1" });

  const limitId = id();
  await db.insert(iqcAnalyteLimit).values({
    id: limitId,
    organizationId: orgId,
    testId,
    instrumentId,
    controlMaterialId: materialId,
    level: "1",
    lot: "LOT-2026-A",
    mean: "100",
    sd: "2",
    source: "IN_LAB",
    effectiveDate: daysAgo(30),
    expectedFrequency: "DAILY",
  });

  await db.insert(iqcRun).values({
    id: id(),
    organizationId: orgId,
    testId,
    instrumentId,
    controlMaterialId: materialId,
    limitId,
    level: "1",
    lot: "LOT-2026-A",
    runGroupId: id(),
    value: "100.5",
    performedAt: new Date(),
    operatorId: userId,
    severity: "none",
  });

  const iqcNcId = id();
  await db.insert(nonconformity).values({
    id: iqcNcId,
    organizationId: orgId,
    reference: "NC-DEMO-IQC-001",
    title: "Internal QC rejection — 1-3s",
    description: "Demo rejected control, recalibration performed.",
    severity: "MAJOR",
    status: "ACTION_PLANNED",
    source: "IQC_REJECTION",
  });
  await db.insert(capaAction).values({
    id: id(),
    nonconformityId: iqcNcId,
    actionType: "CORRECTIVE",
    description: "Analyser recalibrated and the control re-run; result now within limits.",
    status: "COMPLETED",
    completedAt: new Date(),
    createdBy: userId,
  });
  await db.insert(iqcRun).values({
    id: id(),
    organizationId: orgId,
    testId,
    instrumentId,
    controlMaterialId: materialId,
    limitId,
    level: "1",
    lot: "LOT-2026-A",
    runGroupId: id(),
    value: "93",
    performedAt: daysAgo(1),
    operatorId: userId,
    severity: "reject",
    violations: [{ rule: "1-3s", severity: "reject", pointIds: ["demo"] }],
    nonconformityId: iqcNcId,
  });
  await appendAuditEntry({
    organizationId: orgId,
    userId,
    action: "RECORD_IQC_RUN",
    resourceType: "IQC_RUN",
    resourceId: iqcNcId,
    metadata: { demo: true, rejected: true },
  });

  // ── Phase 3: EQA scheme, round, result ──────────────────────────────────────
  const schemeId = id();
  await db.insert(eqaScheme).values({ id: schemeId, organizationId: orgId, provider: "Demo EQA Provider", programme: "General Chemistry", testIds: [testId] });

  const roundId = id();
  await db.insert(eqaRound).values({
    id: roundId,
    organizationId: orgId,
    schemeId,
    roundIdentifier: "2026-C1",
    sampleReceivedDate: daysAgo(20),
    resultDueDate: daysAgo(14),
    submittedDate: daysAgo(15),
    evaluationReceivedDate: daysAgo(5),
  });
  await db.insert(eqaResult).values({ id: id(), organizationId: orgId, roundId, testId, value: "99", score: "0.8", acceptable: true });
  await appendAuditEntry({
    organizationId: orgId,
    userId,
    action: "CREATE_EQA_ROUND",
    resourceType: "EQA_ROUND",
    resourceId: roundId,
    metadata: { demo: true },
  });

  // ── Phase 4: a signed management review ────────────────────────────────────
  const reviewId = id();
  await db.insert(managementReview).values({
    id: reviewId,
    organizationId: orgId,
    reviewDate: daysAgo(10),
    chairUserId: userId,
    attendeeUserIds: [userId],
    agendaInputs: DEFAULT_AGENDA_INPUTS.map((item) => ({ item, checked: true })),
    decisions: "Demo decisions: continue current QC schedule; review EQA enrolment annually.",
    minutes: "Demo minutes for the seeded management review.",
    snapshot: {
      nonconformityOpenCount: 1,
      nonconformityOverdueCount: 0,
      iqcRejectedRunCount: 1,
      iqcRejectedRunsWithoutActionCount: 0,
      eqaUnacceptableCount: 0,
      eqaOverdueRoundCount: 0,
      competencyExpiredCount: 0,
      equipmentOverdueCount: 0,
      auditChainValid: true,
      evidencedOverallScore: 0,
    },
    createdBy: userId,
  });
  await db.insert(managementReviewAction).values({
    id: id(),
    reviewId,
    description: "Confirm recalibration of Chemistry Analyser A1",
    ownerUserId: userId,
    dueDate: daysAgo(-14),
    status: "IN_PROGRESS",
  });
  await db.insert(electronicSignature).values({
    id: id(),
    organizationId: orgId,
    resourceType: "MANAGEMENT_REVIEW",
    resourceId: reviewId,
    userId,
    signerName: demoUser.name,
    signerEmail: userEmail,
    signerRole: "owner",
    meaning: "APPROVAL",
    statement: "I approve this record and authorise its use for its intended purpose.",
    contentHash: "demo0000000000000000000000000000000000000000000000000000000000",
    signedAt: daysAgo(10),
  });
  await appendAuditEntry({
    organizationId: orgId,
    userId,
    action: "SIGN_MANAGEMENT_REVIEW",
    resourceType: "MANAGEMENT_REVIEW",
    resourceId: reviewId,
    metadata: { demo: true },
  });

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

  console.log(`Removing "${org.name}" (${org.id})…`);
  const { auditLog } = await import("../src/lib/db/schema");
  await db.delete(auditLog).where(eq(auditLog.organizationId, org.id));

  // `project` (and anything chained only through it) is ON DELETE NO ACTION
  // against organization, unlike most of this schema — clear it explicitly.
  const projects = await db.select({ id: project.id }).from(project).where(eq(project.organizationId, org.id));
  for (const p of projects) {
    await db.delete(sampleResult).where(eq(sampleResult.organizationId, org.id));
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
