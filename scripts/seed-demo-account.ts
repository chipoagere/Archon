/**
 * Demo account seeder.
 *
 *     npm run demo:seed        create (or re-create) the demo laboratory
 *     npm run demo:seed -- --remove   delete it and everything it owns
 *
 * Creates ONE self-contained organisation — "Demo Reference Laboratory" — with
 * its own users, so it can be explored and then deleted without touching any
 * real account. Nothing here is written to an existing organisation.
 *
 * Covers the whole application, not just the ELN: projects, notebooks (two
 * finalized and signed), samples, SOPs, protocols, stock, equipment and
 * calibration, competency, nonconformities and CAPA, adopted compliance
 * frameworks, a monitoring environment with a week of readings, two
 * downloadable datasets, and a working week of attendance.
 *
 * Three things it does deliberately:
 *
 *   1. **Audit entries go through the real chain.** Every action is written with
 *      `appendAuditEntry`, so the integrity report verifies rather than showing
 *      a broken chain full of hand-inserted rows.
 *
 *   2. **It leaves realistic gaps.** One instrument overdue for calibration, one
 *      lapsed competency, one overdue nonconformity. A demo scoring 100% teaches
 *      nothing and looks fake; the point of the readiness dashboard is that it
 *      finds things.
 *
 *   3. **Compliance frameworks are adopted but not swept, and the AI scan is not
 *      run.** Both are one click in the UI — better as a live moment in a demo
 *      recording than a number that was already there when it started.
 */

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { eq, inArray } from "drizzle-orm";
import { db } from "../src/lib/db";
import {
  organization,
  member,
  user as userTable,
  account as accountTable,
  project,
  workflow,
  notebook,
  sample,
  sampleStage,
  sop,
  protocolTemplate,
  equipment,
  instrumentCheck,
  instrumentCheckResult,
  calibrationRecord,
  competency,
  competencyRecord,
  nonconformity,
  capaAction,
  electronicSignature,
  auditLog,
  licence,
  supplier,
  stockItem,
  organizationFramework,
  dataSet,
  monitorEnvironment,
  monitorReading,
  monitorAlert,
  timeEntry,
  type StageDefinition,
} from "../src/lib/db/schema";
import { appendAuditEntry } from "../src/lib/audit/chain";
import { signLicence, buildLicencePayload } from "../src/lib/licence/sign";
import { issueLocalGrant } from "../src/lib/licence/grant";
import { auth } from "../src/lib/auth/auth";
import { putObject } from "../src/lib/storage";

const ORG_SLUG = "demo-lab";
const ORG_NAME = "Demo Reference Laboratory";

const DEMO_PASSWORD = "DemoLaboratory2026!";

const STAFF = [
  { key: "director", name: "Tendai Mubaiwa", email: "director@demo.archon.lab", role: "owner" as const, title: "Laboratory Director" },
  { key: "qa", name: "Naledi Chirwa", email: "qa@demo.archon.lab", role: "admin" as const, title: "Quality Manager" },
  { key: "analyst1", name: "Lungile Banda", email: "analyst@demo.archon.lab", role: "member" as const, title: "Senior Analyst" },
  { key: "analyst2", name: "Farai Nkomo", email: "technician@demo.archon.lab", role: "member" as const, title: "Laboratory Technician" },
];

const days = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);
const id = () => randomUUID();

// ──────────────────────────────────────────────────────────────────────────────
// Removal
// ──────────────────────────────────────────────────────────────────────────────

async function remove() {
  const [org] = await db.select().from(organization).where(eq(organization.slug, ORG_SLUG)).limit(1);
  if (!org) {
    console.log(`No organisation with slug "${ORG_SLUG}" — nothing to remove.\n`);
    return;
  }

  console.log(`Removing "${org.name}"…`);

  // Audit rows reference the org with ON DELETE RESTRICT, so clear them first.
  await db.delete(auditLog).where(eq(auditLog.organizationId, org.id));

  const projects = await db.select({ id: project.id }).from(project).where(eq(project.organizationId, org.id));
  const projectIds = projects.map((p) => p.id);

  if (projectIds.length) {
    const samples = await db.select({ id: sample.id }).from(sample).where(inArray(sample.projectId, projectIds));
    const sampleIds = samples.map((s) => s.id);
    if (sampleIds.length) {
      await db.delete(sampleStage).where(inArray(sampleStage.sampleId, sampleIds));
      await db.delete(sample).where(inArray(sample.id, sampleIds));
    }
    await db.delete(notebook).where(inArray(notebook.projectId, projectIds));
    // dataSet.projectId has no cascade, so a dataset generated against a demo
    // project blocks the project delete below unless cleared first.
    await db.delete(dataSet).where(eq(dataSet.organizationId, org.id));
    await db.delete(project).where(inArray(project.id, projectIds));
  }

  // The rest cascade from the organisation.
  await db.delete(organization).where(eq(organization.id, org.id));

  const emails = STAFF.map((s) => s.email);
  const users = await db.select({ id: userTable.id }).from(userTable).where(inArray(userTable.email, emails));
  const userIds = users.map((u) => u.id);
  if (userIds.length) {
    await db.delete(accountTable).where(inArray(accountTable.userId, userIds));
    await db.delete(userTable).where(inArray(userTable.id, userIds));
  }

  console.log("Removed.\n");
}

// ──────────────────────────────────────────────────────────────────────────────
// Seed
// ──────────────────────────────────────────────────────────────────────────────

async function seed() {
  const existing = await db.select().from(organization).where(eq(organization.slug, ORG_SLUG)).limit(1);
  if (existing.length) {
    console.log(`"${ORG_SLUG}" already exists — removing it first so this is repeatable.\n`);
    await remove();
  }

  console.log(`Creating "${ORG_NAME}"…\n`);

  // ── Users, via Better-Auth so the passwords actually work ──────────────────
  const users: Record<string, string> = {};

  for (const person of STAFF) {
    const result = await auth.api.signUpEmail({
      body: { email: person.email, password: DEMO_PASSWORD, name: person.name },
      asResponse: true,
    });
    if (result.status !== 200) {
      throw new Error(`Could not create ${person.email} (HTTP ${result.status})`);
    }
    const [row] = await db.select({ id: userTable.id }).from(userTable).where(eq(userTable.email, person.email)).limit(1);
    users[person.key] = row.id;
    console.log(`  user      ${person.name} <${person.email}>`);
  }

  const orgId = id();
  await db.insert(organization).values({
    id: orgId,
    name: ORG_NAME,
    slug: ORG_SLUG,
    createdAt: days(-420),
    metadata: JSON.stringify({ demo: true }),
  });

  for (const person of STAFF) {
    await db.insert(member).values({
      id: id(),
      organizationId: orgId,
      userId: users[person.key],
      role: person.role,
      createdAt: days(-420),
    });
  }
  console.log(`  org       ${ORG_NAME} (/${ORG_SLUG})\n`);

  // Audit helper — every seeded action lands on the real chain.
  const audit = (
    userKey: string,
    action: string,
    resourceType: string,
    resourceId: string,
    metadata: Record<string, unknown> = {},
  ) =>
    appendAuditEntry({
      organizationId: orgId,
      userId: users[userKey],
      action,
      resourceType,
      resourceId,
      metadata,
      ipAddress: "10.0.4.17",
      userAgent: "Mozilla/5.0 (Demo Seed)",
    });

  // ── Workflow ───────────────────────────────────────────────────────────────
  const stages: StageDefinition[] = [
    { key: "reception", name: "Sample reception", order: 1 } as StageDefinition,
    { key: "extraction", name: "DNA extraction", order: 2 } as StageDefinition,
    { key: "amplification", name: "PCR amplification", order: 3 } as StageDefinition,
    { key: "analysis", name: "Result analysis", order: 4 } as StageDefinition,
    { key: "reporting", name: "Reporting", order: 5 } as StageDefinition,
  ];

  const workflowId = id();
  await db.insert(workflow).values({
    id: workflowId,
    name: "Malaria molecular diagnosis",
    description: "Reception through to reported result for molecular malaria diagnosis.",
    organizationId: orgId,
    stages,
    createdBy: users.director,
    createdAt: days(-400),
  });

  // ── Projects ───────────────────────────────────────────────────────────────
  const projA = id();
  const projB = id();
  await db.insert(project).values([
    {
      id: projA,
      name: "Malaria surveillance 2026",
      description: "Routine molecular surveillance of P. falciparum in sentinel districts.",
      organizationId: orgId,
      createdBy: users.director,
      createdAt: days(-380),
    },
    {
      id: projB,
      name: "Drug resistance monitoring",
      description: "Genotyping for artemisinin resistance markers.",
      organizationId: orgId,
      createdBy: users.analyst1,
      createdAt: days(-190),
    },
  ]);
  await audit("director", "CREATE", "PROJECT", projA, { name: "Malaria surveillance 2026" });
  await audit("analyst1", "CREATE", "PROJECT", projB, { name: "Drug resistance monitoring" });
  console.log("  projects  2");

  // ── Notebooks, two of them signed ──────────────────────────────────────────
  const entries = [
    { key: "e1", title: "Extraction optimisation — batch 41", project: projA, author: "analyst1", ageDays: -96, finalized: true },
    { key: "e2", title: "PCR run 2026-014 — thermocycler B", project: projA, author: "analyst2", ageDays: -74, finalized: true },
    { key: "e3", title: "Resistance marker panel — validation notes", project: projB, author: "analyst1", ageDays: -35, finalized: false },
    { key: "e4", title: "Weekly QC review — week 30", project: projA, author: "qa", ageDays: -8, finalized: false },
  ];

  const notebookIds: Record<string, string> = {};

  for (const entry of entries) {
    const nid = id();
    notebookIds[entry.key] = nid;
    const created = days(entry.ageDays);

    await db.insert(notebook).values({
      id: nid,
      title: entry.title,
      type: "ENTRY",
      projectId: entry.project,
      content: JSON.stringify({
        root: {
          children: [
            {
              children: [{ detail: 0, format: 0, mode: "normal", style: "", text: entry.title, type: "text", version: 1 }],
              direction: "ltr", format: "", indent: 0, type: "paragraph", version: 1,
            },
          ],
          direction: "ltr", format: "", indent: 0, type: "root", version: 1,
        },
      }),
      status: entry.finalized ? "FINALIZED" : "DRAFT",
      isArchived: entry.finalized,
      archivedAt: entry.finalized ? created : null,
      archivedBy: entry.finalized ? users[entry.author] : null,
      finalizedAt: entry.finalized ? created : null,
      finalizedBy: entry.finalized ? users[entry.author] : null,
      createdBy: users[entry.author],
      createdAt: created,
      updatedAt: created,
    });

    await audit(entry.author, "CREATE", "NOTEBOOK", nid, { title: entry.title });

    if (entry.finalized) {
      const sigId = id();
      await db.insert(electronicSignature).values({
        id: sigId,
        organizationId: orgId,
        resourceType: "NOTEBOOK",
        resourceId: nid,
        userId: users[entry.author],
        signerName: STAFF.find((s) => s.key === entry.author)!.name,
        signerEmail: STAFF.find((s) => s.key === entry.author)!.email,
        signerRole: STAFF.find((s) => s.key === entry.author)!.role,
        meaning: "AUTHORSHIP",
        statement:
          "I certify that I am the author of this record and that it is a complete and accurate account of the work performed.",
        contentHash: randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, ""),
        signingMethod: "password",
        ipAddress: "10.0.4.17",
        signedAt: created,
      });
      await audit(entry.author, "FINALIZE_NOTEBOOK", "NOTEBOOK", nid, { title: entry.title, meaning: "AUTHORSHIP" });
      await audit(entry.author, "SIGN_RECORD", "SIGNATURE", sigId, { signedResourceType: "NOTEBOOK" });
    }
  }
  console.log("  notebooks 4 (2 finalized and signed)");

  // ── Samples ────────────────────────────────────────────────────────────────
  const sampleDefs = [
    { ext: "MAL-2026-0871", stage: "reporting", status: "COMPLETED" as const, owner: "analyst1", ageDays: -60 },
    { ext: "MAL-2026-0872", stage: "reporting", status: "COMPLETED" as const, owner: "analyst1", ageDays: -58 },
    { ext: "MAL-2026-0873", stage: "analysis", status: "IN_PROGRESS" as const, owner: "analyst2", ageDays: -22 },
    { ext: "MAL-2026-0874", stage: "amplification", status: "IN_PROGRESS" as const, owner: "analyst2", ageDays: -16 },
    { ext: "MAL-2026-0875", stage: "extraction", status: "IN_PROGRESS" as const, owner: "analyst1", ageDays: -9 },
    { ext: "MAL-2026-0876", stage: "reception", status: "IN_PROGRESS" as const, owner: "analyst2", ageDays: -3 },
    { ext: "MAL-2026-0877", stage: "extraction", status: "ON_HOLD" as const, owner: "analyst1", ageDays: -12 },
  ];

  for (const def of sampleDefs) {
    const sid = id();
    const created = days(def.ageDays);
    await db.insert(sample).values({
      id: sid,
      externalId: def.ext,
      projectId: projA,
      workflowId,
      currentStage: def.stage,
      status: def.status,
      assignedTo: users[def.owner],
      createdBy: users[def.owner],
      createdAt: created,
      updatedAt: created,
    });

    const reached = stages.findIndex((s) => s.key === def.stage);
    for (let i = 0; i <= reached; i++) {
      const done = i < reached || def.status === "COMPLETED";
      await db.insert(sampleStage).values({
        id: id(),
        sampleId: sid,
        stageKey: stages[i].key,
        status: done ? "COMPLETED" : "IN_PROGRESS",
        completedAt: done ? days(def.ageDays + i * 2) : null,
        completedBy: done ? users[def.owner] : null,
        createdAt: created,
      });
    }

    await audit(def.owner, "CREATE", "SAMPLE", sid, { externalId: def.ext });
  }
  console.log("  samples   7 across the pipeline");

  // ── SOPs ───────────────────────────────────────────────────────────────────
  const sopDefs = [
    { title: "SOP-001 Sample reception and accessioning", cat: "Pre-analytical" },
    { title: "SOP-002 DNA extraction from dried blood spots", cat: "Analytical" },
    { title: "SOP-004 Nested PCR for Plasmodium species", cat: "Analytical" },
    { title: "SOP-009 Equipment calibration and maintenance", cat: "Quality" },
    { title: "SOP-012 Control of nonconforming work", cat: "Quality" },
    { title: "SOP-015 Reporting and release of results", cat: "Post-analytical" },
  ];
  for (const s of sopDefs) {
    const sid = id();
    await db.insert(sop).values({
      id: sid,
      title: s.title,
      category: s.cat,
      sopType: "steps",
      version: "v2.1",
      organizationId: orgId,
      createdBy: users.qa,
      createdAt: days(-300),
      updatedAt: days(-120),
    });
    await audit("qa", "CREATE", "SOP", sid, { title: s.title });
  }
  console.log("  sops      6");

  // ── Protocols ──────────────────────────────────────────────────────────────
  for (const name of ["Nested PCR — Plasmodium spp.", "DNA extraction — Chelex-100", "Gel electrophoresis — 2% agarose"]) {
    const pid = id();
    await db.insert(protocolTemplate).values({
      id: pid,
      name,
      organizationId: orgId,
      steps: [],
      createdBy: users.analyst1,
      createdAt: days(-260),
    });
    await audit("analyst1", "CREATE_TEMPLATE", "PROTOCOL_TEMPLATE", pid, { name });
  }
  console.log("  protocols 3");

  // ── Suppliers and stock ────────────────────────────────────────────────────
  const supplierId = id();
  await db.insert(supplier).values({
    id: supplierId,
    name: "Zim Scientific Supplies",
    email: "orders@zimsci.example",
    contactName: "Procurement desk",
    category: "Consumables",
    organizationId: orgId,
    createdBy: users.director,
    createdAt: days(-350),
  });
  for (const item of [
    { name: "Chelex-100 resin", qty: 4, unit: "bottle", min: 2 },
    { name: "Taq polymerase", qty: 1, unit: "vial", min: 3 },
    { name: "Agarose powder", qty: 12, unit: "pack", min: 4 },
  ]) {
    await db.insert(stockItem).values({
      id: id(),
      name: item.name,
      quantity: item.qty,
      unit: item.unit,
      minimumQuantity: item.min,
      supplierId,
      organizationId: orgId,
      createdBy: users.analyst2,
      createdAt: days(-200),
    });
  }
  console.log("  stock     3 items (1 below reorder level)");

  // ── Equipment and calibration — one deliberately overdue ───────────────────
  const instruments = [
    { name: "Thermocycler A (Bio-Rad C1000)", model: "C1000 Touch", serial: "BR-C1000-4471", cal: true, interval: 12, last: -300, next: 65 },
    { name: "Thermocycler B (Applied Biosystems)", model: "ProFlex", serial: "AB-PF-2210", cal: true, interval: 12, last: -400, next: -35 },
    { name: "Analytical balance", model: "XPR205", serial: "MT-XPR-8890", cal: true, interval: 6, last: -150, next: 32 },
    { name: "-80 °C freezer", model: "TSX400", serial: "TF-TSX-1140", cal: true, interval: 12, last: -240, next: 125 },
    { name: "Gel documentation system", model: "GelDoc Go", serial: "BR-GD-3320", cal: false, interval: null, last: null, next: null },
  ];

  const instrumentIds: Record<string, string> = {};

  for (const inst of instruments) {
    const eid = id();
    instrumentIds[inst.name] = eid;
    const overdue = inst.next !== null && inst.next < 0;
    await db.insert(equipment).values({
      id: eid,
      name: inst.name,
      model: inst.model,
      serialNumber: inst.serial,
      category: "Molecular biology",
      location: "Main laboratory",
      status: overdue ? "OUT_OF_SERVICE" : "OPERATIONAL",
      organizationId: orgId,
      requiresCalibration: inst.cal,
      calibrationIntervalMonths: inst.interval,
      lastCalibrationDate: inst.last === null ? null : days(inst.last),
      nextCalibrationDate: inst.next === null ? null : days(inst.next),
      createdBy: users.qa,
      createdAt: days(-340),
      updatedAt: days(-30),
    });
    await audit("qa", "ADD_EQUIPMENT", "EQUIPMENT", eid, { name: inst.name });

    if (inst.cal && inst.last !== null) {
      const cid = id();
      await db.insert(calibrationRecord).values({
        id: cid,
        equipmentId: eid,
        organizationId: orgId,
        performedAt: days(inst.last),
        nextDueAt: inst.next === null ? null : days(inst.next),
        result: "PASS",
        performedByExternal: "SADCAS-accredited calibration body (cert. no. CAL-0417)",
        certificateNumber: `CERT-${2025 + Math.floor(Math.random() * 2)}-${Math.floor(1000 + Math.random() * 8999)}`,
        traceableTo: "SI via national metrology institute reference standard RS-04",
        measurementUncertainty: "±0.2 °C (k=2)",
        toleranceSpec: "±0.5 °C",
        asFoundCondition: "Within tolerance",
        asLeftCondition: "Within tolerance, no adjustment required",
        createdBy: users.qa,
        createdAt: days(inst.last),
      });
      await audit("qa", "LOG_CALIBRATION", "CALIBRATION", cid, { equipmentName: inst.name, result: "PASS" });
    }
  }
  console.log("  equipment 5 instruments (1 overdue and withdrawn from service)");

  // ── Daily instrument checks — ISO/IEC 17025 6.4.10 ─────────────────────────
  // The annual certificate says the balance was true last March. These say it
  // was true this morning. One failure nine days ago, corrected and returned
  // to service, because a register with no failure in it reads as a register
  // nobody uses.
  const dayString = (n: number) => {
    const d = days(n);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };

  const checkDefs = [
    {
      instrument: "Analytical balance",
      name: "200 g check weight",
      unit: "g",
      target: 200,
      tolerance: 0.003,
      reference: "Class E2 200 g weight, cert. CW-4471",
      instructions: "Allow 30 minutes warm-up. Close the draught shield before reading.",
      // A little drift, one excursion nine days ago.
      readings: (n: number) => (n === -9 ? 200.0071 : 200 + (n % 3) * 0.0008 - 0.0004),
    },
    {
      instrument: "-80 °C freezer",
      name: "Reference thermometer reading",
      unit: "°C",
      target: -80,
      tolerance: 3,
      reference: "Traceable reference thermometer RT-19, cert. TH-2209",
      instructions: "Read the reference probe, not the door display.",
      readings: (n: number) => -80 + ((n % 4) - 1.5) * 0.8,
    },
    {
      instrument: "Thermocycler A (Bio-Rad C1000)",
      name: "Block temperature verification (95 °C hold)",
      unit: "°C",
      target: 95,
      tolerance: 0.5,
      reference: "Calibrated block probe TP-07, cert. TP-1183",
      instructions: "Run the verification programme and read the block probe at the 95 °C hold.",
      readings: (n: number) => 95 + ((n % 5) - 2) * 0.09,
    },
  ];

  let checkResultCount = 0;

  for (const def of checkDefs) {
    const equipmentId = instrumentIds[def.instrument];
    if (!equipmentId) continue;

    const checkId = id();
    await db.insert(instrumentCheck).values({
      id: checkId,
      equipmentId,
      organizationId: orgId,
      name: def.name,
      kind: "NUMERIC",
      frequency: "DAILY",
      unit: def.unit,
      targetValue: def.target,
      tolerance: def.tolerance,
      referenceStandard: def.reference,
      instructions: def.instructions,
      quarantineOnFail: true,
      createdBy: users.qa,
      createdAt: days(-120),
      updatedAt: days(-120),
    });
    await audit("qa", "CREATE_INSTRUMENT_CHECK", "INSTRUMENT_CHECK", checkId, {
      equipmentName: def.instrument,
      name: def.name,
      tolerance: def.tolerance,
      unit: def.unit,
    });

    // Fourteen working days of readings. The freezer check is deliberately
    // missing today, so the board opens with something outstanding.
    for (let n = -13; n <= 0; n++) {
      const day = days(n);
      if (day.getDay() === 0 || day.getDay() === 6) continue;
      if (n === 0 && def.instrument === "-80 °C freezer") continue;

      const value = Number(def.readings(n).toFixed(4));
      const deviation = Number((value - def.target).toFixed(4));
      const magnitude = Math.abs(deviation);
      const outcome =
        magnitude > def.tolerance ? "FAIL" : magnitude >= def.tolerance * 0.75 ? "MARGINAL" : "PASS";

      const performedAt = new Date(day);
      performedAt.setHours(7, 40 + (n % 7), 0, 0);

      const resultId = id();
      await db.insert(instrumentCheckResult).values({
        id: resultId,
        checkId,
        equipmentId,
        organizationId: orgId,
        checkDate: dayString(n),
        performedAt,
        value,
        deviation,
        outcome,
        correctiveAction:
          outcome === "FAIL"
            ? "Balance re-levelled and the draught shield reseated; repeat check within tolerance. Instrument withdrawn from service until the repeat was verified by the quality manager."
            : null,
        quarantined: outcome === "FAIL",
        performedBy: n % 2 === 0 ? users.analyst2 : users.analyst1,
        createdAt: performedAt,
      });
      checkResultCount++;

      await audit(
        n % 2 === 0 ? "analyst2" : "analyst1",
        "RECORD_INSTRUMENT_CHECK",
        "INSTRUMENT_CHECK",
        checkId,
        {
          resultId,
          equipmentName: def.instrument,
          checkName: def.name,
          checkDate: dayString(n),
          value,
          deviation,
          outcome,
          instrumentQuarantined: outcome === "FAIL",
        },
      );

      // The excursion was corrected the same morning: a repeat reading, then a
      // documented return to service.
      if (outcome === "FAIL") {
        const repeatAt = new Date(performedAt);
        repeatAt.setHours(9, 15, 0, 0);
        const repeatId = id();
        await db.insert(instrumentCheckResult).values({
          id: repeatId,
          checkId,
          equipmentId,
          organizationId: orgId,
          checkDate: dayString(n),
          performedAt: repeatAt,
          value: Number((def.target + def.tolerance * 0.2).toFixed(4)),
          deviation: Number((def.tolerance * 0.2).toFixed(4)),
          outcome: "PASS",
          observation: "Repeat check after re-levelling.",
          performedBy: users.qa,
          createdAt: repeatAt,
        });
        checkResultCount++;
        await audit("qa", "RETURN_EQUIPMENT_TO_SERVICE", "EQUIPMENT", equipmentId, {
          equipmentName: def.instrument,
          reason:
            "Repeat check within tolerance after re-levelling. No results were reported on this instrument during the affected period.",
        });
      }
    }
  }
  console.log(`  checks    ${checkDefs.length} daily instrument checks, ${checkResultCount} readings (1 excursion, corrected)`);

  // ── Competencies — one lapsed, one expiring soon ───────────────────────────
  const comps = [
    { name: "DNA extraction from dried blood spots", months: 24 },
    { name: "Nested PCR — Plasmodium spp.", months: 24 },
    { name: "Gel electrophoresis and interpretation", months: 24 },
    { name: "Result review and authorisation", months: 12 },
  ];

  const compIds: string[] = [];
  for (const c of comps) {
    const cid = id();
    compIds.push(cid);
    await db.insert(competency).values({
      id: cid,
      organizationId: orgId,
      name: c.name,
      category: "Analytical",
      requiredSopIds: [],
      revalidationMonths: c.months,
      createdBy: users.qa,
      createdAt: days(-320),
    });
    await audit("qa", "CREATE_COMPETENCY", "COMPETENCY", cid, { name: c.name });
  }

  // holder → [competencyIndex, validUntilDays]
  const grants: Array<[string, number, number]> = [
    ["analyst1", 0, 400],
    ["analyst1", 1, 380],
    ["analyst1", 2, 300],
    ["analyst1", 3, 40],       // expiring soon
    ["analyst2", 0, 250],
    ["analyst2", 1, -20],      // lapsed
    ["qa", 3, 500],
    ["director", 3, 520],
  ];

  for (const [holder, index, validDays] of grants) {
    const expired = validDays < 0;
    await db.insert(competencyRecord).values({
      id: id(),
      competencyId: compIds[index],
      organizationId: orgId,
      userId: users[holder],
      status: expired ? "EXPIRED" : "COMPETENT",
      trainingCompletedAt: days(-330),
      assessedAt: days(-320),
      assessedBy: users.qa,
      assessmentNotes: "Observed performance against the method, plus blind sample panel within acceptance criteria.",
      validUntil: days(validDays),
      createdAt: days(-320),
      updatedAt: days(-320),
    });
  }
  // Deliberately no record for analyst2 on competencies 2 and 3 — a real gap.
  console.log("  competency 4 defined, 8 authorisations (1 lapsed, 1 expiring)");

  // ── Nonconformities and CAPA ───────────────────────────────────────────────
  const ncs = [
    {
      ref: "NC-2026-001",
      title: "Thermocycler B temperature deviation during run 2026-011",
      description:
        "Block temperature logged 2.1 °C below setpoint during the annealing step. Run repeated on Thermocycler A; original results discarded.",
      severity: "MAJOR" as const,
      source: "EQUIPMENT_FAILURE" as const,
      status: "CLOSED" as const,
      detected: -120,
      due: -90,
      closed: -95,
      rootCause: "Calibration interval had elapsed; the instrument remained in service because the due date was tracked on a spreadsheet nobody owned.",
      verified: true,
      actions: [
        { type: "CORRECTION", desc: "Withdraw Thermocycler B from service and repeat affected runs.", status: "COMPLETED" as const },
        { type: "CORRECTIVE", desc: "Move all calibration due dates into Archon with automatic overdue flagging.", status: "COMPLETED" as const },
      ],
    },
    {
      ref: "NC-2026-002",
      title: "Sample MAL-2026-0877 received without complete requisition",
      description: "Specimen arrived without collection date. Placed on hold pending clarification from the referring clinic.",
      severity: "MINOR" as const,
      source: "STAFF_REPORT" as const,
      status: "PENDING_VERIFICATION" as const,
      detected: -12,
      due: 48,
      closed: null,
      rootCause: "Referring clinic using a superseded requisition form.",
      verified: false,
      actions: [{ type: "CORRECTIVE", desc: "Reissue the current requisition form to all referring clinics.", status: "IN_PROGRESS" as const }],
    },
    {
      ref: "NC-2026-003",
      title: "Analyst performing PCR without current authorisation",
      description:
        "Internal audit found one analyst had performed nested PCR after their competency authorisation lapsed.",
      severity: "MAJOR" as const,
      source: "INTERNAL_AUDIT" as const,
      status: "ACTION_IN_PROGRESS" as const,
      detected: -40,
      due: -10,
      closed: null,
      rootCause: null,
      verified: false,
      actions: [{ type: "CORRECTION", desc: "Reassess the analyst against the method and record the outcome.", status: "PLANNED" as const }],
    },
  ];

  for (const nc of ncs) {
    const nid = id();
    await db.insert(nonconformity).values({
      id: nid,
      organizationId: orgId,
      reference: nc.ref,
      title: nc.title,
      description: nc.description,
      severity: nc.severity,
      status: nc.status,
      source: nc.source,
      affectedRequirements: [],
      rootCause: nc.rootCause,
      rootCauseMethod: nc.rootCause ? "5 Whys" : null,
      detectedAt: days(nc.detected),
      dueAt: days(nc.due),
      closedAt: nc.closed === null ? null : days(nc.closed),
      reportedBy: users.qa,
      assignedTo: users.director,
      effectivenessVerified: nc.verified,
      effectivenessNotes: nc.verified
        ? "Follow-up audit at 30 days confirmed all instruments in calibration and overdue flagging operating."
        : null,
      verifiedBy: nc.verified ? users.director : null,
      verifiedAt: nc.verified ? days(nc.closed! + 2) : null,
      createdAt: days(nc.detected),
      updatedAt: days(nc.detected),
    });

    for (const action of nc.actions) {
      await db.insert(capaAction).values({
        id: id(),
        nonconformityId: nid,
        actionType: action.type,
        description: action.desc,
        status: action.status,
        assignedTo: users.qa,
        dueAt: days(nc.due),
        completedAt: action.status === "COMPLETED" ? days(nc.due - 5) : null,
        createdBy: users.qa,
        createdAt: days(nc.detected),
      });
    }

    await audit("qa", "CREATE_NONCONFORMITY", "NONCONFORMITY", nid, { reference: nc.ref, severity: nc.severity });
  }
  console.log("  quality   3 nonconformities (1 closed and verified, 1 overdue)");

  // ── Compliance frameworks — adopted, sweep left for the demo to run live ──
  // Deliberately not swept here: clicking "Run sweep" and watching the score
  // populate against real data is a better moment on camera than a static
  // number that was already there when the recording started.
  const frameworkCodes = ["ISO-17025", "WHO-GLP", "ALCOA-PLUS", "FDA-21-CFR-11"];
  for (const code of frameworkCodes) {
    const fid = id();
    await db.insert(organizationFramework).values({
      id: fid,
      organizationId: orgId,
      frameworkCode: code,
      rationale: "Adopted for routine molecular diagnostic testing and surveillance reporting.",
      adoptedBy: users.qa,
      adoptedAt: days(-180),
    });
    await audit("qa", "ADOPT_FRAMEWORK", "COMPLIANCE_FRAMEWORK", fid, { code });
  }
  console.log(`  frameworks ${frameworkCodes.length} adopted (${frameworkCodes.join(", ")}) — run a sweep to score them`);

  // ── Monitoring — a week of freezer readings, one acknowledged excursion ───
  const envId = id();
  await db.insert(monitorEnvironment).values({
    id: envId,
    organizationId: orgId,
    name: "-80 °C Freezer — Molecular Biology",
    description: "Long-term storage for extracted DNA and reference panels.",
    location: "Main laboratory",
    parameters: [{ name: "temperature", unit: "°C", minThreshold: -85, maxThreshold: -70, alertEnabled: true }],
    isActive: true,
    createdBy: users.qa,
    createdAt: days(-90),
    updatedAt: days(-90),
  });

  let alertReadingId: string | null = null;
  let alertValue = "";
  const hourMs = 60 * 60 * 1000;
  for (let hoursAgo = 168; hoursAgo >= 0; hoursAgo -= 4) {
    const spike = hoursAgo === 44; // one excursion, roughly two days before seeding
    const value = spike ? -64.2 : -79 + (Math.random() * 2 - 1);
    const rid = id();
    await db.insert(monitorReading).values({
      id: rid,
      environmentId: envId,
      parameter: "temperature",
      value: value.toFixed(1),
      unit: "°C",
      isAlert: spike,
      recordedAt: new Date(Date.now() - hoursAgo * hourMs),
    });
    if (spike) {
      alertReadingId = rid;
      alertValue = value.toFixed(1);
    }
  }
  if (alertReadingId) {
    await db.insert(monitorAlert).values({
      id: id(),
      environmentId: envId,
      parameter: "temperature",
      readingId: alertReadingId,
      value: alertValue,
      threshold: "-70",
      direction: "above",
      kind: "threshold",
      // Left unacknowledged deliberately — clicking "Acknowledge" live is a
      // better demo moment than an alert that was already handled off-camera.
      acknowledged: false,
      createdAt: new Date(Date.now() - 44 * hourMs),
    });
  }
  console.log("  monitoring 1 environment, 7 days of readings (1 unacknowledged excursion)");

  // ── Datasets — real files, so opening or downloading one actually works ───
  const surveillanceCsv =
    "external_id,current_stage,status\n" +
    sampleDefs.map((d) => `${d.ext},${d.stage},${d.status}`).join("\n") +
    "\n";
  const surveillancePath = `demo/${id()}.csv`;
  await putObject(surveillancePath, Buffer.from(surveillanceCsv, "utf8"), "text/csv");

  const ds1 = id();
  await db.insert(dataSet).values({
    id: ds1,
    name: "Surveillance results — Q2 2026",
    description: "Sample pipeline status export for the malaria surveillance project, generated for the quarterly report.",
    fileName: `${ds1}.csv`,
    originalName: "surveillance-q2-2026.csv",
    mimeType: "text/csv",
    size: Buffer.byteLength(surveillanceCsv, "utf8"),
    storagePath: surveillancePath,
    category: "Surveillance",
    tags: ["malaria", "surveillance", "q2-2026"],
    projectId: projA,
    organizationId: orgId,
    uploadedBy: users.analyst1,
    origin: "generated",
    source: "samples",
    columns: ["external_id", "current_stage", "status"],
    rowCount: sampleDefs.length,
    format: "csv",
    generatedAt: days(-14),
    createdAt: days(-14),
    updatedAt: days(-14),
  });
  await audit("analyst1", "GENERATE_DATASET", "DATASET", ds1, { name: "Surveillance results — Q2 2026" });

  const markerCsv =
    "marker,frequency_percent,n_samples\nkelch13_c580y,4.2,180\nkelch13_r561h,1.1,180\npfmdr1_n86y,22.8,180\n";
  const markerPath = `demo/${id()}.csv`;
  await putObject(markerPath, Buffer.from(markerCsv, "utf8"), "text/csv");

  const ds2 = id();
  await db.insert(dataSet).values({
    id: ds2,
    name: "Resistance marker frequencies",
    description: "Artemisinin and partner-drug resistance marker frequencies across the genotyped cohort.",
    fileName: `${ds2}.csv`,
    originalName: "resistance-marker-frequencies.csv",
    mimeType: "text/csv",
    size: Buffer.byteLength(markerCsv, "utf8"),
    storagePath: markerPath,
    category: "Genotyping",
    tags: ["drug-resistance", "kelch13", "pfmdr1"],
    projectId: projB,
    organizationId: orgId,
    uploadedBy: users.analyst1,
    origin: "upload",
    columns: ["marker", "frequency_percent", "n_samples"],
    rowCount: 3,
    format: "csv",
    createdAt: days(-25),
    updatedAt: days(-25),
  });
  await audit("analyst1", "UPLOAD_DATASET", "DATASET", ds2, { name: "Resistance marker frequencies" });
  console.log("  datasets  2 (with real, downloadable files)");

  // ── Attendance — a working week, one person still clocked in ──────────────
  const dayMs = 24 * hourMs;
  const today = new Date();
  const attendanceStaff: Array<keyof typeof users> = ["director", "qa", "analyst1", "analyst2"];
  let timeEntryCount = 0;

  for (let dayOffset = 5; dayOffset >= 1; dayOffset--) {
    const day = new Date(today.getTime() - dayOffset * dayMs);
    if (day.getDay() === 0 || day.getDay() === 6) continue; // skip weekends
    for (const staffKey of attendanceStaff) {
      const clockIn = new Date(day);
      clockIn.setHours(8, Math.floor(Math.random() * 20), 0, 0);
      const clockOut = new Date(clockIn.getTime() + (8 + Math.random()) * hourMs);
      await db.insert(timeEntry).values({
        id: id(),
        organizationId: orgId,
        userId: users[staffKey],
        clockInAt: clockIn,
        clockOutAt: clockOut,
        durationMinutes: Math.round((clockOut.getTime() - clockIn.getTime()) / 60000),
        createdAt: clockIn,
        updatedAt: clockOut,
      });
      timeEntryCount++;
    }
  }

  // Today: everyone clocked in, QA still working.
  for (const staffKey of attendanceStaff) {
    const clockIn = new Date(today);
    clockIn.setHours(8, Math.floor(Math.random() * 15), 0, 0);
    const stillIn = staffKey === "qa";
    const clockOut = stillIn ? null : new Date(clockIn.getTime() + 4 * hourMs);
    await db.insert(timeEntry).values({
      id: id(),
      organizationId: orgId,
      userId: users[staffKey],
      clockInAt: clockIn,
      clockOutAt: clockOut,
      durationMinutes: clockOut ? Math.round((clockOut.getTime() - clockIn.getTime()) / 60000) : null,
      createdAt: clockIn,
      updatedAt: clockOut ?? clockIn,
    });
    timeEntryCount++;
  }
  console.log(`  attendance ${timeEntryCount} time entries across the last working week (Quality Manager still clocked in)`);

  // ── Licence — not optional any more ────────────────────────────────────────
  //
  // Recording work is a licensed capability, so a demonstration laboratory
  // without a licence is a read-only demonstration: no notebook entry, no
  // sample, nothing to show. This used to be skipped when the signing key was
  // absent, which is the normal case on a developer's machine.
  //
  // So: a real signed licence where the key happens to be present, otherwise a
  // deployment-local grant, which verifies here and nowhere else — exactly the
  // right scope for a demo on one machine. See src/lib/licence/grant.ts.
  const demoPayload = buildLicencePayload({
    organizationId: orgId,
    organizationName: ORG_NAME,
    tier: "pro",
    months: 12,
    reference: "DEMO-LICENCE",
    note: "Demonstration licence — not for production use.",
  });
  const signed = !!process.env.LICENCE_SIGNING_KEY;
  await db.insert(licence).values({
    id: id(),
    organizationId: orgId,
    token: signed ? signLicence(demoPayload) : issueLocalGrant(demoPayload),
    tier: demoPayload.tier,
    features: demoPayload.features,
    issuedAt: new Date(demoPayload.iat * 1000),
    expiresAt: new Date(demoPayload.exp * 1000),
    reference: demoPayload.ref ?? null,
    note: demoPayload.note ?? null,
    source: "manual",
    installedBy: users.director,
  });
  console.log(
    signed
      ? "  licence   Professional (12 months, signed)"
      : "  licence   Professional (12 months, deployment-local grant)",
  );

  // A few reads, so the audit trail has view events like a real deployment.
  await audit("director", "VIEW", "ORGANIZATION", orgId, { name: ORG_NAME });
  await audit("qa", "VERIFY_AUDIT_CHAIN", "ORGANIZATION", orgId, { valid: true });

  const [{ n }] = await db
    .select({ n: db.$count(auditLog, eq(auditLog.organizationId, orgId)) })
    .from(auditLog)
    .limit(1)
    .catch(() => [{ n: 0 }] as never);

  console.log(`  audit     chained entries written${n ? ` (${n})` : ""}\n`);
}

// ──────────────────────────────────────────────────────────────────────────────

async function main() {
  const removing = process.argv.includes("--remove");

  console.log(`\nArchon — demo account${removing ? " removal" : ""}\n`);

  if (removing) {
    await remove();
    process.exit(0);
  }

  await seed();

  const line = "─".repeat(70);
  console.log(line);
  console.log("Demo laboratory ready. Sign in with any of these:\n");
  for (const person of STAFF) {
    console.log(`  ${person.title.padEnd(24)} ${person.email.padEnd(30)} ${person.role}`);
  }
  console.log(`\n  Password (all four):     ${DEMO_PASSWORD}`);
  console.log(`  Workspace:               /${ORG_SLUG}`);
  console.log(line);
  console.log(
    "\nGood live moments for a walkthrough — deliberately left undone so they happen\n" +
      "on camera instead of being static numbers:\n" +
      "  • Compliance → Run sweep        scores the 4 adopted frameworks against live data\n" +
      "  • Compliance → Run AI scan      reviews SOPs/protocols/nonconformities (needs AI_MODE configured)\n" +
      "  • Compliance → Connected systems → Connect a system   verify flow against a real credential\n",
  );
  console.log(
    "This organisation is entirely separate from your own account. Remove it\n" +
      "with:  npm run demo:seed -- --remove\n",
  );
  process.exit(0);
}

main().catch((error) => {
  console.error("\nSeed failed:", error);
  process.exit(1);
});
