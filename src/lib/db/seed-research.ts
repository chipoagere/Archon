/**
 * Seed script: Populates the database with a realistic malaria research example.
 *
 * Creates a "Malaria Sample Pipeline" workflow, a "Malaria Vector Study" project,
 * 3 protocol templates, 5 SOPs, and 12 samples at various pipeline stages -
 * including 3 fully completed samples with data at every stage.
 *
 * Usage:
 *   npx tsx src/lib/db/seed-research.ts
 *
 * Requires DATABASE_URL in .env and at least one user + organization in the DB.
 */

import "dotenv/config";
import { randomUUID } from "node:crypto";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import * as schema from "./schema";
import type { StageDefinition, ProtocolStep, StepExecutionData } from "./schema";

const db = drizzle(process.env.DATABASE_URL!, { schema });

async function seed() {
  console.log("🌱 Starting seed...\n");

  // ── 1. Find existing user and organization ────────────────────────
  const existingUser = await db.query.user.findFirst();
  if (!existingUser) {
    console.error("❌ No users found. Create a user account first, then re-run.");
    process.exit(1);
  }

  const existingOrg = await db.query.organization.findFirst();
  if (!existingOrg) {
    console.error("❌ No organizations found. Create an org first, then re-run.");
    process.exit(1);
  }

  const userId = existingUser.id;
  const orgId = existingOrg.id;
  console.log(`Using user: ${existingUser.name} (${existingUser.email})`);
  console.log(`Using org:  ${existingOrg.name} (${existingOrg.slug})\n`);

  // ── 2. Create or find a project ───────────────────────────────────
  let project = await db.query.project.findFirst({
    where: eq(schema.project.organizationId, orgId),
  });

  if (!project) {
    const projectId = randomUUID();
    [project] = await db
      .insert(schema.project)
      .values({
        id: projectId,
        name: "Malaria Vector Study - Chikwawa District",
        description:
          "Entomological surveillance of malaria vectors in Chikwawa District. Collecting, identifying, and genotyping Anopheles mosquitoes to track species composition and parasite infection rates.",
        color: "#10b981",
        status: "Active",
        organizationId: orgId,
        createdBy: userId,
        createdAt: new Date("2024-09-01"),
        updatedAt: new Date(),
      })
      .returning();
    console.log(`✅ Created project: ${project.name}`);
  } else {
    console.log(`ℹ️  Using existing project: ${project.name}`);
  }

  // ── 3. Create the Malaria Workflow ────────────────────────────────
  const stages: StageDefinition[] = [
    {
      key: "collection",
      name: "Sample Collection",
      order: 1,
      fields: [
        { id: "mosquitoId", name: "Mosquito ID", type: "text", required: true },
        { id: "collectorId", name: "Collector ID", type: "text", required: true },
        { id: "district", name: "District", type: "text", required: true },
        { id: "collectionDate", name: "Collection Date", type: "date", required: true },
        { id: "trapType", name: "Trap Type", type: "select", options: ["CDC Light Trap", "Pyrethrum Spray Catch", "Window Trap", "Pit Trap"] },
        { id: "gpsCoordinates", name: "GPS Coordinates", type: "text" },
      ],
    },
    {
      key: "morphology",
      name: "Morphology ID",
      order: 2,
      fields: [
        { id: "speciesType", name: "Species Type", type: "select", options: ["An. gambiae s.l.", "An. funestus s.l.", "An. arabiensis", "An. coluzzii", "Other / Unknown"], required: true },
        { id: "dichotomousResult", name: "Dichotomous Key Result", type: "text", required: true },
        { id: "abdomenStatus", name: "Abdomen Status", type: "select", options: ["Unfed", "Blood-fed", "Half-gravid", "Gravid"] },
        { id: "wingLength", name: "Wing Length (mm)", type: "number", unit: "mm" },
        { id: "notes", name: "Notes", type: "text" },
      ],
    },
    {
      key: "pcr",
      name: "PCR / DNA ID",
      order: 3,
      fields: [
        { id: "extractionMethod", name: "Extraction Method", type: "select", options: ["Chelex", "DNeasy", "Phenol-Chloroform", "Salting Out"] },
        { id: "masterMixDetails", name: "Master Mix Details", type: "text" },
        { id: "primerSet", name: "Primer Set", type: "text" },
        { id: "cycleCount", name: "Cycle Count", type: "number" },
        { id: "annealingTemp", name: "Annealing Temp (°C)", type: "number", unit: "°C" },
        { id: "gelImage", name: "Gel Image", type: "image" },
        { id: "bandSize", name: "Band Size (bp)", type: "number", unit: "bp" },
        { id: "ladderComparison", name: "Ladder Comparison Notes", type: "text" },
      ],
    },
    {
      key: "sequencing",
      name: "Sequencing",
      order: 4,
      skippable: true,
      fields: [
        { id: "sequenceData", name: "Sequence Data / Accession", type: "text" },
        { id: "method", name: "Sequencing Method", type: "select", options: ["Sanger", "Illumina", "Nanopore"] },
        { id: "blastResult", name: "BLAST Top Hit", type: "text" },
        { id: "percentIdentity", name: "% Identity", type: "number" },
      ],
    },
    {
      key: "parasite_id",
      name: "Parasite ID",
      order: 5,
      fields: [
        { id: "parasiteSpecies", name: "Parasite Species", type: "select", options: ["P. falciparum", "P. vivax", "P. malariae", "P. ovale", "Negative / None"], required: true },
        { id: "method", name: "Detection Method", type: "select", options: ["Microscopy", "RDT", "PCR (nested)", "ELISA (CSP)"] },
        { id: "sporozoiteRate", name: "Sporozoite Positive", type: "select", options: ["Positive", "Negative"], required: true },
        { id: "result", name: "Result Summary", type: "text", required: true },
      ],
    },
    {
      key: "data_entry",
      name: "Data Entry & M&E",
      order: 6,
      fields: [
        { id: "summary", name: "Summary", type: "text" },
        { id: "finalClassification", name: "Final Classification", type: "text", required: true },
        { id: "dataEnteredBy", name: "Data Entered By", type: "text" },
        { id: "qualityCheck", name: "QC Passed", type: "select", options: ["Yes", "No", "Pending"] },
      ],
    },
  ];

  const workflowId = randomUUID();
  await db.insert(schema.workflow).values({
    id: workflowId,
    name: "Malaria Sample Pipeline",
    description:
      "End-to-end mosquito sample tracking: Collection → Morphology → PCR/DNA → Sequencing → Parasite ID → Data Entry & M&E",
    organizationId: orgId,
    stages,
    createdBy: userId,
    createdAt: new Date("2024-09-01"),
    updatedAt: new Date(),
  });
  console.log("✅ Created workflow: Malaria Sample Pipeline");

  // ── 4. Create Protocol Templates ──────────────────────────────────
  const masterMixTemplate: ProtocolStep[] = [
    {
      id: "calc", order: 1, title: "Calculate Volumes",
      instructions: "Calculate reagent volumes based on the number of reactions. Add 10% extra to account for pipetting loss.",
      fields: [
        { id: "reactionCount", name: "Number of Reactions", type: "number", required: true },
        { id: "targetVolume", name: "Target Volume per Rxn", type: "volume", unit: "µL", required: true },
        { id: "dnaConcentration", name: "DNA Concentration", type: "concentration", unit: "ng/µL" },
        { id: "primerConcentration", name: "Primer Conc.", type: "concentration", unit: "µM" },
        { id: "taqUnits", name: "Taq Units per Rxn", type: "number" },
      ],
    },
    {
      id: "prep", order: 2, title: "Prepare Reagents",
      instructions: "Thaw all reagents on ice. Vortex and briefly spin down primers and dNTPs before use.",
      fields: [{ id: "reagentsThawed", name: "Reagents Thawed & Ready", type: "checkbox" }],
    },
    {
      id: "combine", order: 3, title: "Combine Reagents",
      instructions: "In a clean 1.5 mL tube, add reagents in order: nuclease-free water, 10× buffer, dNTPs (10 mM each), forward primer, reverse primer, Taq polymerase. Mix gently by pipetting.",
      fields: [{ id: "notes", name: "Preparation Notes", type: "text" }],
    },
    {
      id: "vortex", order: 4, title: "Vortex & Spin",
      instructions: "Briefly vortex the master mix (2-3 sec), then spin down in a microcentrifuge (5 sec pulse).",
      fields: [], duration: "1 min",
    },
    {
      id: "aliquot", order: 5, title: "Aliquot",
      instructions: "Distribute calculated volume of master mix into each PCR tube or strip well.",
      fields: [{ id: "volumePerTube", name: "Volume per Tube", type: "volume", unit: "µL" }],
    },
  ];

  const pcrTemplate: ProtocolStep[] = [
    {
      id: "load", order: 1, title: "Load Samples",
      instructions: "Add 2 µL template DNA to each tube. Include positive control (known An. gambiae DNA) and negative control (nuclease-free water).",
      fields: [{ id: "templateVolume", name: "Template Volume", type: "volume", unit: "µL" }],
    },
    {
      id: "program", order: 2, title: "Set Cycler Program",
      instructions: "Program thermal cycler: Initial denaturation 95°C/5 min → 35 cycles of [95°C/30s, 58°C/30s, 72°C/60s] → Final extension 72°C/10 min → Hold 4°C.",
      fields: [
        { id: "denaturationTemp", name: "Denaturation Temp", type: "temperature", unit: "°C", required: true },
        { id: "annealingTemp", name: "Annealing Temp", type: "temperature", unit: "°C", required: true },
        { id: "extensionTemp", name: "Extension Temp", type: "temperature", unit: "°C", required: true },
        { id: "cycleCount", name: "Number of Cycles", type: "number", required: true },
        { id: "holdTemp", name: "Hold Temp", type: "temperature", unit: "°C" },
      ],
    },
    {
      id: "run", order: 3, title: "Run PCR",
      instructions: "Place tubes in cycler, close lid, and start program. Record start time.",
      fields: [{ id: "startTime", name: "Start Time", type: "text" }],
      duration: "2-3 hours",
    },
    {
      id: "verify", order: 4, title: "Verify Completion",
      instructions: "Confirm program completed without errors. Store products at 4°C if running gel same day, or −20°C for later use.",
      fields: [{ id: "completionNotes", name: "Completion Notes", type: "text" }],
    },
  ];

  const gelTemplate: ProtocolStep[] = [
    {
      id: "prepare_gel", order: 1, title: "Prepare 2% Agarose Gel",
      instructions: "Weigh 2 g agarose, add to 100 mL 1× TAE buffer. Microwave until dissolved. Cool to ~55°C, add 5 µL ethidium bromide (or SYBR Safe). Pour into casting tray with comb.",
      fields: [
        { id: "agarosePercent", name: "Agarose %", type: "number", required: true },
        { id: "gelVolume", name: "Gel Volume", type: "volume", unit: "mL" },
      ],
    },
    {
      id: "load_samples", order: 2, title: "Load Samples",
      instructions: "Mix 5 µL PCR product with 1 µL 6× loading dye. Load into wells. Load 5 µL 100 bp DNA ladder in first and last lanes.",
      fields: [
        { id: "loadingVolume", name: "Loading Volume", type: "volume", unit: "µL" },
        { id: "ladderType", name: "Ladder Type", type: "text" },
      ],
    },
    {
      id: "run_gel", order: 3, title: "Run Gel",
      instructions: "Run at 100V for 45 minutes in 1× TAE buffer. Check dye front has migrated 2/3 of the gel.",
      fields: [
        { id: "voltage", name: "Voltage", type: "number", unit: "V", required: true },
        { id: "runTime", name: "Run Time", type: "text", required: true },
      ],
      duration: "45 min",
    },
    {
      id: "image", order: 4, title: "Image Gel",
      instructions: "Place gel on UV transilluminator. Photograph with gel documentation system. Record band sizes by comparison with ladder.",
      fields: [
        { id: "gelImage", name: "Gel Image", type: "image" },
        { id: "notes", name: "Band Observations", type: "text" },
      ],
    },
  ];

  const templateIds = {
    masterMix: randomUUID(),
    pcr: randomUUID(),
    gel: randomUUID(),
  };

  await db.insert(schema.protocolTemplate).values([
    {
      id: templateIds.masterMix,
      name: "Master Mix Preparation",
      description: "Prepare PCR master mix with calculated volumes for N reactions",
      category: "PCR",
      steps: masterMixTemplate,
      organizationId: orgId,
      createdBy: userId,
      isGlobal: false,
      createdAt: new Date("2024-09-05"),
      updatedAt: new Date(),
    },
    {
      id: templateIds.pcr,
      name: "PCR Setup & Run (Scott et al. Anopheles ID)",
      description: "Species-diagnostic PCR for An. gambiae complex using Scott et al. 1993 primers",
      category: "PCR",
      steps: pcrTemplate,
      organizationId: orgId,
      createdBy: userId,
      isGlobal: false,
      createdAt: new Date("2024-09-05"),
      updatedAt: new Date(),
    },
    {
      id: templateIds.gel,
      name: "Gel Electrophoresis (2% Agarose)",
      description: "Standard 2% agarose gel for visualizing PCR products",
      category: "Electrophoresis",
      steps: gelTemplate,
      organizationId: orgId,
      createdBy: userId,
      isGlobal: false,
      createdAt: new Date("2024-09-05"),
      updatedAt: new Date(),
    },
  ]);
  console.log("✅ Created 3 protocol templates");

  // ── 5. Create SOPs ────────────────────────────────────────────────
  await db.insert(schema.sop).values([
    {
      id: randomUUID(),
      title: "Mosquito Collection - CDC Light Trap Protocol",
      description: "Standard procedure for overnight CDC light trap mosquito collection in household settings. Covers trap setup, battery maintenance, morning collection, and specimen transport.",
      category: "Collection",
      version: "v2.1",
      organizationId: orgId,
      createdBy: userId,
      createdAt: new Date("2024-09-01"),
      updatedAt: new Date(),
    },
    {
      id: randomUUID(),
      title: "Morphological Identification of Anopheles Mosquitoes",
      description: "Dichotomous key-based identification of Anopheles species using wing venation, leg banding patterns, and palp characteristics under stereomicroscope.",
      category: "Morphology",
      version: "v1.3",
      organizationId: orgId,
      createdBy: userId,
      createdAt: new Date("2024-09-01"),
      updatedAt: new Date(),
    },
    {
      id: randomUUID(),
      title: "DNA Extraction - Chelex Method",
      description: "Rapid DNA extraction from individual mosquito legs using 5% Chelex-100 resin. Suitable for PCR-based species identification.",
      category: "PCR",
      version: "v1.0",
      organizationId: orgId,
      createdBy: userId,
      createdAt: new Date("2024-09-02"),
      updatedAt: new Date(),
    },
    {
      id: randomUUID(),
      title: "Species-Diagnostic PCR (Scott et al. 1993)",
      description: "Multiplex PCR protocol for identification of members of the Anopheles gambiae complex. Uses universal primer (UN) with species-specific primers for An. gambiae, An. arabiensis, An. melas, and An. merus.",
      category: "PCR",
      version: "v3.0",
      organizationId: orgId,
      createdBy: userId,
      createdAt: new Date("2024-09-02"),
      updatedAt: new Date(),
    },
    {
      id: randomUUID(),
      title: "Plasmodium Sporozoite ELISA",
      description: "Enzyme-linked immunosorbent assay for detection of Plasmodium falciparum circumsporozoite protein (CSP) in mosquito head-thorax homogenates.",
      category: "Parasite Detection",
      version: "v2.0",
      organizationId: orgId,
      createdBy: userId,
      createdAt: new Date("2024-09-03"),
      updatedAt: new Date(),
    },
  ]);
  console.log("✅ Created 5 SOPs");

  // ── 6. Create Samples ─────────────────────────────────────────────
  // We create 12 samples at various stages of the pipeline:
  //   3 COMPLETED  (all stages done)
  //   2 at data_entry stage
  //   2 at parasite_id stage
  //   2 at pcr stage
  //   1 at morphology stage
  //   2 at collection stage (just registered)

  const sampleDefs = [
    // ── COMPLETED SAMPLES (3) ──
    {
      externalId: "CHK-2024-001",
      currentStage: "data_entry",
      status: "COMPLETED" as const,
      stageData: {
        collection: {
          status: "COMPLETED" as const,
          data: { mosquitoId: "CHK-001", collectorId: "TC-01 (Thoko Chimbiri)", district: "Chikwawa", collectionDate: "2024-10-14", trapType: "CDC Light Trap", gpsCoordinates: "-16.0333, 34.7667" },
        },
        morphology: {
          status: "COMPLETED" as const,
          data: { speciesType: "An. gambiae s.l.", dichotomousResult: "Anopheles gambiae complex - dark palps, unbanded legs, wing with pale fringe spots at veins 3 and 5.1", abdomenStatus: "Blood-fed", wingLength: 3.2, notes: "Clear specimen, well-preserved. Typical An. gambiae s.l. morphology." },
        },
        pcr: {
          status: "COMPLETED" as const,
          data: { extractionMethod: "Chelex", masterMixDetails: "GoTaq Green 2×, 25 µL total volume", primerSet: "Scott et al. 1993 (UN/GA/AR)", cycleCount: 35, annealingTemp: 58, bandSize: 390, ladderComparison: "Single clear band at 390 bp - consistent with An. gambiae s.s." },
        },
        sequencing: {
          status: "COMPLETED" as const,
          data: { sequenceData: "ITS2 region, 450 bp fragment submitted to NCBI GenBank", method: "Sanger", blastResult: "Anopheles gambiae isolate Chikwawa-001 (99.8% identity)", percentIdentity: 99.8 },
        },
        parasite_id: {
          status: "COMPLETED" as const,
          data: { parasiteSpecies: "P. falciparum", method: "ELISA (CSP)", sporozoiteRate: "Positive", result: "CSP-ELISA positive for P. falciparum. OD reading 0.892 (cutoff 0.200). Confirmed sporozoite-positive." },
        },
        data_entry: {
          status: "COMPLETED" as const,
          data: { summary: "Female An. gambiae s.s. collected blood-fed from CDC light trap in Chikwawa village. PCR confirmed species identity (390 bp band). Sanger sequencing of ITS2 yielded 99.8% identity to An. gambiae. CSP-ELISA positive for P. falciparum sporozoites.", finalClassification: "An. gambiae s.s. — P. falciparum sporozoite POSITIVE", dataEnteredBy: "Thoko Chimbiri", qualityCheck: "Yes" },
        },
      },
    },
    {
      externalId: "CHK-2024-002",
      currentStage: "data_entry",
      status: "COMPLETED" as const,
      stageData: {
        collection: {
          status: "COMPLETED" as const,
          data: { mosquitoId: "CHK-002", collectorId: "TC-01", district: "Chikwawa", collectionDate: "2024-10-14", trapType: "CDC Light Trap", gpsCoordinates: "-16.0335, 34.7669" },
        },
        morphology: {
          status: "COMPLETED" as const,
          data: { speciesType: "An. funestus s.l.", dichotomousResult: "An. funestus group - dark scaled, characteristic wing spot pattern, long palps", abdomenStatus: "Unfed", wingLength: 3.5, notes: "Larger specimen. Classic funestus wing pattern." },
        },
        pcr: {
          status: "COMPLETED" as const,
          data: { extractionMethod: "Chelex", masterMixDetails: "GoTaq Green 2×, 25 µL total", primerSet: "Koekemoer et al. 2002 (funestus group)", cycleCount: 35, annealingTemp: 55, bandSize: 505, ladderComparison: "Band at 505 bp consistent with An. funestus s.s." },
        },
        sequencing: {
          status: "SKIPPED" as const,
          data: {},
        },
        parasite_id: {
          status: "COMPLETED" as const,
          data: { parasiteSpecies: "Negative / None", method: "ELISA (CSP)", sporozoiteRate: "Negative", result: "CSP-ELISA negative. OD reading 0.045 (cutoff 0.200)." },
        },
        data_entry: {
          status: "COMPLETED" as const,
          data: { summary: "Female An. funestus s.s. collected unfed. PCR confirmed identity (505 bp). Sequencing skipped (PCR result unambiguous). Sporozoite-negative by CSP-ELISA.", finalClassification: "An. funestus s.s. — Sporozoite NEGATIVE", dataEnteredBy: "James Mkandawire", qualityCheck: "Yes" },
        },
      },
    },
    {
      externalId: "CHK-2024-003",
      currentStage: "data_entry",
      status: "COMPLETED" as const,
      stageData: {
        collection: {
          status: "COMPLETED" as const,
          data: { mosquitoId: "CHK-003", collectorId: "JM-02 (James Mkandawire)", district: "Chikwawa", collectionDate: "2024-10-15", trapType: "Pyrethrum Spray Catch", gpsCoordinates: "-16.0340, 34.7680" },
        },
        morphology: {
          status: "COMPLETED" as const,
          data: { speciesType: "An. gambiae s.l.", dichotomousResult: "An. gambiae complex by morphology", abdomenStatus: "Gravid", wingLength: 3.1, notes: "Gravid female, intact specimen." },
        },
        pcr: {
          status: "COMPLETED" as const,
          data: { extractionMethod: "Chelex", masterMixDetails: "GoTaq Green 2×, 25 µL", primerSet: "Scott et al. 1993", cycleCount: 35, annealingTemp: 58, bandSize: 315, ladderComparison: "Single band at 315 bp - consistent with An. arabiensis." },
        },
        sequencing: {
          status: "SKIPPED" as const,
          data: {},
        },
        parasite_id: {
          status: "COMPLETED" as const,
          data: { parasiteSpecies: "Negative / None", method: "PCR (nested)", sporozoiteRate: "Negative", result: "Nested PCR for Plasmodium spp. negative. No bands observed." },
        },
        data_entry: {
          status: "COMPLETED" as const,
          data: { summary: "An. arabiensis female collected gravid via PSC. PCR yielded 315 bp band (arabiensis-specific). Parasite-negative by nested PCR.", finalClassification: "An. arabiensis — Parasite NEGATIVE", dataEnteredBy: "James Mkandawire", qualityCheck: "Yes" },
        },
      },
    },

    // ── AT DATA ENTRY STAGE (2) ──
    {
      externalId: "CHK-2024-004",
      currentStage: "data_entry",
      status: "IN_PROGRESS" as const,
      stageData: {
        collection: { status: "COMPLETED" as const, data: { mosquitoId: "CHK-004", collectorId: "TC-01", district: "Chikwawa", collectionDate: "2024-10-16", trapType: "CDC Light Trap" } },
        morphology: { status: "COMPLETED" as const, data: { speciesType: "An. gambiae s.l.", dichotomousResult: "An. gambiae complex", abdomenStatus: "Blood-fed" } },
        pcr: { status: "COMPLETED" as const, data: { extractionMethod: "Chelex", primerSet: "Scott et al. 1993", cycleCount: 35, bandSize: 390, ladderComparison: "390 bp band - An. gambiae s.s." } },
        sequencing: { status: "SKIPPED" as const, data: {} },
        parasite_id: { status: "COMPLETED" as const, data: { parasiteSpecies: "P. falciparum", method: "ELISA (CSP)", sporozoiteRate: "Positive", result: "CSP positive, OD 0.654" } },
        data_entry: { status: "IN_PROGRESS" as const, data: {} },
      },
    },
    {
      externalId: "CHK-2024-005",
      currentStage: "data_entry",
      status: "IN_PROGRESS" as const,
      stageData: {
        collection: { status: "COMPLETED" as const, data: { mosquitoId: "CHK-005", collectorId: "JM-02", district: "Chikwawa", collectionDate: "2024-10-16", trapType: "Pyrethrum Spray Catch" } },
        morphology: { status: "COMPLETED" as const, data: { speciesType: "An. gambiae s.l.", dichotomousResult: "An. gambiae complex", abdomenStatus: "Half-gravid" } },
        pcr: { status: "COMPLETED" as const, data: { extractionMethod: "Chelex", primerSet: "Scott et al. 1993", cycleCount: 35, bandSize: 390 } },
        sequencing: { status: "SKIPPED" as const, data: {} },
        parasite_id: { status: "COMPLETED" as const, data: { parasiteSpecies: "Negative / None", method: "ELISA (CSP)", sporozoiteRate: "Negative", result: "Negative" } },
        data_entry: { status: "PENDING" as const, data: {} },
      },
    },

    // ── AT PARASITE ID STAGE (2) ──
    {
      externalId: "CHK-2024-006",
      currentStage: "parasite_id",
      status: "IN_PROGRESS" as const,
      stageData: {
        collection: { status: "COMPLETED" as const, data: { mosquitoId: "CHK-006", collectorId: "TC-01", district: "Chikwawa", collectionDate: "2024-10-17", trapType: "Window Trap" } },
        morphology: { status: "COMPLETED" as const, data: { speciesType: "An. funestus s.l.", dichotomousResult: "An. funestus group", abdomenStatus: "Blood-fed" } },
        pcr: { status: "COMPLETED" as const, data: { extractionMethod: "DNeasy", primerSet: "Koekemoer et al. 2002", cycleCount: 35, bandSize: 505 } },
        sequencing: { status: "SKIPPED" as const, data: {} },
        parasite_id: { status: "IN_PROGRESS" as const, data: {} },
        data_entry: { status: "PENDING" as const, data: {} },
      },
    },
    {
      externalId: "CHK-2024-007",
      currentStage: "parasite_id",
      status: "IN_PROGRESS" as const,
      stageData: {
        collection: { status: "COMPLETED" as const, data: { mosquitoId: "CHK-007", collectorId: "JM-02", district: "Chikwawa", collectionDate: "2024-10-17", trapType: "CDC Light Trap" } },
        morphology: { status: "COMPLETED" as const, data: { speciesType: "An. gambiae s.l.", dichotomousResult: "An. gambiae complex", abdomenStatus: "Blood-fed" } },
        pcr: { status: "COMPLETED" as const, data: { extractionMethod: "Chelex", primerSet: "Scott et al. 1993", cycleCount: 35, bandSize: 390 } },
        sequencing: { status: "SKIPPED" as const, data: {} },
        parasite_id: { status: "PENDING" as const, data: {} },
        data_entry: { status: "PENDING" as const, data: {} },
      },
    },

    // ── AT PCR STAGE (2) ──
    {
      externalId: "CHK-2024-008",
      currentStage: "pcr",
      status: "IN_PROGRESS" as const,
      stageData: {
        collection: { status: "COMPLETED" as const, data: { mosquitoId: "CHK-008", collectorId: "TC-01", district: "Chikwawa", collectionDate: "2024-10-18", trapType: "CDC Light Trap" } },
        morphology: { status: "COMPLETED" as const, data: { speciesType: "An. gambiae s.l.", dichotomousResult: "An. gambiae complex", abdomenStatus: "Unfed" } },
        pcr: { status: "IN_PROGRESS" as const, data: { extractionMethod: "Chelex" } },
        sequencing: { status: "PENDING" as const, data: {} },
        parasite_id: { status: "PENDING" as const, data: {} },
        data_entry: { status: "PENDING" as const, data: {} },
      },
    },
    {
      externalId: "CHK-2024-009",
      currentStage: "pcr",
      status: "IN_PROGRESS" as const,
      stageData: {
        collection: { status: "COMPLETED" as const, data: { mosquitoId: "CHK-009", collectorId: "JM-02", district: "Chikwawa", collectionDate: "2024-10-18", trapType: "Pyrethrum Spray Catch" } },
        morphology: { status: "COMPLETED" as const, data: { speciesType: "Other / Unknown", dichotomousResult: "Possible An. gambiae complex but damaged legs - needs molecular confirmation", abdomenStatus: "Blood-fed", notes: "Missing hind legs, morphology inconclusive" } },
        pcr: { status: "PENDING" as const, data: {} },
        sequencing: { status: "PENDING" as const, data: {} },
        parasite_id: { status: "PENDING" as const, data: {} },
        data_entry: { status: "PENDING" as const, data: {} },
      },
    },

    // ── AT MORPHOLOGY STAGE (1) ──
    {
      externalId: "CHK-2024-010",
      currentStage: "morphology",
      status: "IN_PROGRESS" as const,
      stageData: {
        collection: { status: "COMPLETED" as const, data: { mosquitoId: "CHK-010", collectorId: "TC-01", district: "Chikwawa", collectionDate: "2024-10-19", trapType: "CDC Light Trap", gpsCoordinates: "-16.0338, 34.7675" } },
        morphology: { status: "PENDING" as const, data: {} },
        pcr: { status: "PENDING" as const, data: {} },
        sequencing: { status: "PENDING" as const, data: {} },
        parasite_id: { status: "PENDING" as const, data: {} },
        data_entry: { status: "PENDING" as const, data: {} },
      },
    },

    // ── AT COLLECTION STAGE (2) - just registered ──
    {
      externalId: "CHK-2024-011",
      currentStage: "collection",
      status: "IN_PROGRESS" as const,
      stageData: {
        collection: { status: "PENDING" as const, data: {} },
        morphology: { status: "PENDING" as const, data: {} },
        pcr: { status: "PENDING" as const, data: {} },
        sequencing: { status: "PENDING" as const, data: {} },
        parasite_id: { status: "PENDING" as const, data: {} },
        data_entry: { status: "PENDING" as const, data: {} },
      },
    },
    {
      externalId: "CHK-2024-012",
      currentStage: "collection",
      status: "IN_PROGRESS" as const,
      stageData: {
        collection: { status: "PENDING" as const, data: {} },
        morphology: { status: "PENDING" as const, data: {} },
        pcr: { status: "PENDING" as const, data: {} },
        sequencing: { status: "PENDING" as const, data: {} },
        parasite_id: { status: "PENDING" as const, data: {} },
        data_entry: { status: "PENDING" as const, data: {} },
      },
    },
  ];

  // Notes to add to specific completed stages for richer demo data
  const stageNotes: Record<string, Record<string, string>> = {
    "CHK-2024-001": {
      collection: "Collected at 06:30 from bedroom, Mtambalika village. Light trap hung at 1.5 m foot of bed with LLIN.",
      morphology: "Excellent specimen condition. Clear species-diagnostic features under 40× magnification.",
      pcr: "Batch PCR-2024-B07. Positive control strong, negative control clean. Clear single band at 390 bp.",
      sequencing: "Forward and reverse sequences clean. Trimmed to 450 bp. Submitted as GenBank accession pending.",
      parasite_id: "Head-thorax homogenate tested. Strong positive signal, well above cutoff. Repeat ELISA confirmed.",
      data_entry: "All QC checks passed. Data cross-referenced with field collection sheet (paper backup).",
    },
    "CHK-2024-003": {
      pcr: "Band size 315 bp diagnostic for An. arabiensis. This is the first arabiensis confirmed from this collection site.",
      parasite_id: "Negative by both nested PCR (Snounou 1993) and CSP-ELISA. Double-negative confirmed.",
    },
    "CHK-2024-008": {
      pcr: "DNA extraction done. Awaiting PCR batch run — will be included in next batch (PCR-2024-B09).",
    },
    "CHK-2024-009": {
      morphology: "Specimen damaged during transport. Hind legs missing. Key features on wings still visible but species assignment uncertain. Molecular ID critical for this specimen.",
    },
  };

  // Track sample stage IDs so we can link protocol executions
  const sampleStageIds: Record<string, Record<string, string>> = {};

  for (const def of sampleDefs) {
    const sampleId = randomUUID();
    sampleStageIds[def.externalId] = {};

    await db.insert(schema.sample).values({
      id: sampleId,
      externalId: def.externalId,
      projectId: project.id,
      workflowId: workflowId,
      currentStage: def.currentStage,
      status: def.status,
      metadata: {},
      createdBy: userId,
      createdAt: new Date("2024-10-14"),
      updatedAt: new Date(),
    });

    // Create stage rows
    for (const stage of stages) {
      const sd = def.stageData[stage.key as keyof typeof def.stageData];
      if (!sd) continue;

      const isStarted = sd.status === "IN_PROGRESS" || sd.status === "COMPLETED";
      const isCompleted = sd.status === "COMPLETED" || sd.status === "SKIPPED";
      const stageId = randomUUID();
      sampleStageIds[def.externalId][stage.key] = stageId;

      await db.insert(schema.sampleStage).values({
        id: stageId,
        sampleId,
        stageKey: stage.key,
        status: sd.status,
        data: sd.data || {},
        notes: stageNotes[def.externalId]?.[stage.key] || null,
        startedBy: isStarted ? userId : null,
        startedAt: isStarted ? new Date("2024-10-15") : null,
        completedBy: isCompleted ? userId : null,
        completedAt: isCompleted ? new Date("2024-10-20") : null,
        createdAt: new Date("2024-10-14"),
        updatedAt: new Date(),
      });
    }
  }
  console.log("✅ Created 12 samples (3 completed, 9 in progress at various stages)");

  // ── 7. Create Protocol Executions ─────────────────────────────────
  // a) Completed PCR run linked to sample CHK-2024-001's PCR stage
  const pcrStageId001 = sampleStageIds["CHK-2024-001"]["pcr"];
  await db.insert(schema.protocolExecution).values({
    id: randomUUID(),
    templateId: templateIds.pcr,
    projectId: project.id,
    sampleStageId: pcrStageId001,
    status: "COMPLETED",
    stepData: {
      load: { status: "completed", fieldValues: { templateVolume: 2 }, completedAt: "2024-10-17T09:00:00Z", notes: "Loaded CHK-001 through CHK-003 plus positive control (An. gambiae lab strain) and negative control (NF water)." },
      program: { status: "completed", fieldValues: { denaturationTemp: 95, annealingTemp: 58, extensionTemp: 72, cycleCount: 35, holdTemp: 4 }, completedAt: "2024-10-17T09:15:00Z", notes: "Scott et al. 1993 standard program." },
      run: { status: "completed", fieldValues: { startTime: "09:20 AM" }, completedAt: "2024-10-17T12:00:00Z", notes: "Program completed 11:48 AM. No lid errors. All wells uniform." },
      verify: { status: "completed", fieldValues: { completionNotes: "Products stored at 4°C. Gel electrophoresis scheduled for 14:00 same day." }, completedAt: "2024-10-17T12:05:00Z" },
    } as Record<string, StepExecutionData>,
    executedBy: userId,
    startedAt: new Date("2024-10-17T09:00:00Z"),
    completedAt: new Date("2024-10-17T12:05:00Z"),
    createdAt: new Date("2024-10-17"),
    updatedAt: new Date(),
  });

  // b) Completed Gel Electrophoresis linked to same PCR stage
  await db.insert(schema.protocolExecution).values({
    id: randomUUID(),
    templateId: templateIds.gel,
    projectId: project.id,
    sampleStageId: pcrStageId001,
    status: "COMPLETED",
    stepData: {
      prepare_gel: { status: "completed", fieldValues: { agarosePercent: 2, gelVolume: 100 }, completedAt: "2024-10-17T13:30:00Z", notes: "Used SYBR Safe stain instead of EtBr." },
      load_samples: { status: "completed", fieldValues: { loadingVolume: 6, ladderType: "100 bp NEB" }, completedAt: "2024-10-17T14:00:00Z", notes: "5 µL product + 1 µL 6× purple loading dye. Ladder in lanes 1 and 12." },
      run_gel: { status: "completed", fieldValues: { voltage: 100, runTime: "45 minutes" }, completedAt: "2024-10-17T14:50:00Z", notes: "Dye front reached 2/3 mark at 45 min." },
      image: { status: "completed", fieldValues: { notes: "CHK-001: clear 390 bp band (An. gambiae s.s.). CHK-002: 505 bp band (An. funestus s.s.). CHK-003: 315 bp band (An. arabiensis). Positive control strong. Negative control clean." }, completedAt: "2024-10-17T15:00:00Z" },
    } as Record<string, StepExecutionData>,
    executedBy: userId,
    startedAt: new Date("2024-10-17T13:30:00Z"),
    completedAt: new Date("2024-10-17T15:00:00Z"),
    createdAt: new Date("2024-10-17"),
    updatedAt: new Date(),
  });

  // c) Completed Master Mix Prep (standalone, for batch PCR-2024-B07)
  await db.insert(schema.protocolExecution).values({
    id: randomUUID(),
    templateId: templateIds.masterMix,
    projectId: project.id,
    sampleStageId: null,
    status: "COMPLETED",
    stepData: {
      calc: { status: "completed", fieldValues: { reactionCount: 14, targetVolume: 25, dnaConcentration: 50, primerConcentration: 10, taqUnits: 1.25 }, completedAt: "2024-10-17T08:30:00Z", notes: "12 samples + 1 positive + 1 negative = 14 reactions. Added 10% extra = 15.4 rxns worth of mix." },
      prep: { status: "completed", fieldValues: { reagentsThawed: true }, completedAt: "2024-10-17T08:40:00Z", notes: "All reagents thawed on ice for 15 min. Primers vortexed 5 sec." },
      combine: { status: "completed", fieldValues: { notes: "Added in order: water (192.5 µL), 10× buffer (38.5 µL), dNTPs (3.85 µL), FWD primer (3.85 µL), REV primer (3.85 µL), Taq (1.93 µL)." }, completedAt: "2024-10-17T08:50:00Z" },
      vortex: { status: "completed", fieldValues: {}, completedAt: "2024-10-17T08:51:00Z" },
      aliquot: { status: "completed", fieldValues: { volumePerTube: 23 }, completedAt: "2024-10-17T08:55:00Z", notes: "23 µL per tube, leaving 2 µL room for template DNA." },
    } as Record<string, StepExecutionData>,
    executedBy: userId,
    startedAt: new Date("2024-10-17T08:30:00Z"),
    completedAt: new Date("2024-10-17T08:55:00Z"),
    createdAt: new Date("2024-10-17"),
    updatedAt: new Date(),
  });

  // d) In-progress PCR run for CHK-2024-008 (currently at PCR stage)
  const pcrStageId008 = sampleStageIds["CHK-2024-008"]["pcr"];
  await db.insert(schema.protocolExecution).values({
    id: randomUUID(),
    templateId: templateIds.pcr,
    projectId: project.id,
    sampleStageId: pcrStageId008,
    status: "IN_PROGRESS",
    stepData: {
      load: { status: "completed", fieldValues: { templateVolume: 2 }, completedAt: "2024-10-21T10:00:00Z", notes: "Loaded CHK-008 and CHK-009 with controls. Batch PCR-2024-B09." },
      program: { status: "completed", fieldValues: { denaturationTemp: 95, annealingTemp: 58, extensionTemp: 72, cycleCount: 35, holdTemp: 4 }, completedAt: "2024-10-21T10:10:00Z" },
      run: { status: "pending", fieldValues: {}, notes: "Started at 10:15 AM. ETA ~12:30 PM." },
      verify: { status: "pending", fieldValues: {} },
    } as Record<string, StepExecutionData>,
    executedBy: userId,
    startedAt: new Date("2024-10-21T10:00:00Z"),
    completedAt: null,
    createdAt: new Date("2024-10-21"),
    updatedAt: new Date(),
  });

  console.log("✅ Created 4 protocol executions (3 completed, 1 in-progress)");
  console.log("   - PCR run (completed, linked to CHK-2024-001 PCR stage)");
  console.log("   - Gel electrophoresis (completed, linked to CHK-2024-001 PCR stage)");
  console.log("   - Master mix prep (completed, standalone)");
  console.log("   - PCR run (in-progress, linked to CHK-2024-008 PCR stage)");

  // ── Summary ───────────────────────────────────────────────────────
  console.log("\n🎉 Seed complete! Your malaria research lab is ready to go.\n");
  console.log("   What was created:");
  console.log("   ─────────────────────────────────────────────────────");
  console.log("   1 Workflow      — Malaria Sample Pipeline (6 stages)");
  console.log("   1 Project       — Malaria Vector Study - Chikwawa District");
  console.log("   12 Samples      — CHK-2024-001 through CHK-2024-012");
  console.log("     └─ 3 fully completed (with data at every stage)");
  console.log("     └─ 2 at Data Entry, 2 at Parasite ID, 2 at PCR");
  console.log("     └─ 1 at Morphology, 2 freshly registered");
  console.log("   3 Templates     — Master Mix, PCR Setup, Gel Electrophoresis");
  console.log("   4 Executions    — 3 completed + 1 in-progress PCR run");
  console.log("   5 SOPs          — Collection, Morphology, DNA Extraction, PCR, ELISA");
  console.log(`\n   Navigate to: /${existingOrg.slug}/samples`);
  console.log(`   Or SOPs:     /${existingOrg.slug}/sops`);
  console.log(`   Or Protocols: /${existingOrg.slug}/protocols`);
  console.log(`   Or Settings:  /${existingOrg.slug}/settings/workflows`);
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
