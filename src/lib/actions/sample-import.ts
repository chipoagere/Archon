"use server";

import { revalidatePath } from "next/cache";
import { and, eq, inArray } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { sample, sampleStage, workflow as workflowTable } from "@/src/lib/db/schema";
import type { StageDefinition } from "@/src/lib/db/schema";
import { tryOrgAccess, tryResourceAccess } from "@/src/lib/auth/access";
import { createWorkflow } from "@/src/lib/db/queries/workflows";
import {
  parseTabularFile,
  ImportParseError,
  MAX_IMPORT_ROWS,
  type ParsedTable,
} from "@/src/lib/import/parse-tabular";
import {
  analyseTable,
  proposeMapping,
  buildStages,
  coerceValue,
  toFieldId,
  isBlank,
  type ColumnMapping,
  type ImportAnalysis,
} from "@/src/lib/import/infer";
import { logAuditEvent } from "./audit";
import { fireWebhookEvent } from "@/src/lib/webhooks/dispatch";

/**
 * Importing samples from a spreadsheet.
 *
 * Two round trips by design. The first parses the file and returns what was
 * found — columns, inferred types, the proposed workflow — without writing
 * anything. The second performs the import against a mapping the user has seen
 * and can correct.
 *
 * The file is uploaded again with the second call rather than held server-side
 * between them. Caching a parsed upload would mean either a per-session store
 * to keep coherent or a temp file to clean up, and re-reading a spreadsheet is
 * cheap next to either.
 */

export interface AnalyseResult {
  analysis: ImportAnalysis;
  mappings: ColumnMapping[];
  proposedWorkflowName: string;
  proposedStages: StageDefinition[];
  fileName: string;
}

/** Parse and analyse an uploaded file. Writes nothing. */
export async function analyseSampleFileAction(
  formData: FormData,
): Promise<{ success: true; data: AnalyseResult } | { error: string }> {
  const orgSlug = formData.get("orgSlug");
  if (typeof orgSlug !== "string") return { error: "Missing organization" };

  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "No file was uploaded" };

  let table: ParsedTable;
  try {
    table = await parseTabularFile(file.name, await file.arrayBuffer());
  } catch (error) {
    if (error instanceof ImportParseError) return { error: error.message };
    console.error("Failed to parse import file:", error);
    return { error: "This file could not be read. Check that it is a valid CSV or .xlsx file." };
  }

  if (table.rows.length === 0) {
    return { error: "The file has column headers but no data rows." };
  }
  if (table.rows.length > MAX_IMPORT_ROWS) {
    return {
      error: `The file has ${table.rows.length} rows; the limit for one import is ${MAX_IMPORT_ROWS}. Split it into smaller files.`,
    };
  }

  const analysis = analyseTable(table);
  const mappings = proposeMapping(analysis);

  return {
    success: true,
    data: {
      analysis,
      mappings,
      proposedWorkflowName: workflowNameFromFile(file.name),
      proposedStages: buildStages(mappings),
      fileName: file.name,
    },
  };
}

function workflowNameFromFile(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, "").replace(/[_-]+/g, " ").trim();
  if (!base) return "Imported Workflow";
  const titled = base
    .split(/\s+/)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
  return titled.length > 90 ? titled.slice(0, 90) : titled;
}

// ──────────────────────────────────────────────────────────────────────────────
// Import
// ──────────────────────────────────────────────────────────────────────────────

export interface ImportPlan {
  projectId: string;
  orgSlug: string;
  mappings: ColumnMapping[];
  /** Create a workflow from the file, or load rows into an existing one. */
  workflowMode: "create" | "existing";
  workflowName?: string;
  workflowDescription?: string;
  existingWorkflowId?: string;
  /**
   * Mark stages that received imported values as completed.
   *
   * Off by default. A spreadsheet says what was measured, not that a competent
   * person carried out and checked the step — asserting completion on the
   * importer's behalf is a claim Archon should not make unprompted.
   */
  markImportedStagesCompleted: boolean;
  /** Overwrite values on samples whose identifier already exists. */
  updateExisting: boolean;
}

export interface ImportOutcome {
  created: number;
  updated: number;
  skipped: number;
  failed: number;
  workflowId: string;
  workflowName: string;
  stageCount: number;
  fieldCount: number;
  issues: string[];
}

export async function importSamplesAction(
  formData: FormData,
): Promise<{ success: true; data: ImportOutcome } | { error: string }> {
  const rawPlan = formData.get("plan");
  if (typeof rawPlan !== "string") return { error: "Missing import plan" };

  let plan: ImportPlan;
  try {
    plan = JSON.parse(rawPlan) as ImportPlan;
  } catch {
    return { error: "The import plan could not be read" };
  }

  const access = await tryResourceAccess("project", plan.projectId, plan.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const file = formData.get("file");
  if (!(file instanceof File)) return { error: "No file was uploaded" };

  let table: ParsedTable;
  try {
    table = await parseTabularFile(file.name, await file.arrayBuffer());
  } catch (error) {
    if (error instanceof ImportParseError) return { error: error.message };
    return { error: "This file could not be read." };
  }

  if (table.rows.length === 0) return { error: "The file has no data rows." };
  if (table.rows.length > MAX_IMPORT_ROWS) {
    return { error: `The file exceeds the ${MAX_IMPORT_ROWS}-row import limit.` };
  }

  const idMapping = plan.mappings.find((m) => m.target === "id");
  if (!idMapping) return { error: "No column was chosen as the sample identifier." };

  const issues: string[] = [];

  // ── Resolve the workflow ────────────────────────────────────────────────────
  let workflowId: string;
  let workflowName: string;
  let stages: StageDefinition[];

  if (plan.workflowMode === "existing") {
    if (!plan.existingWorkflowId) return { error: "No workflow was selected." };

    const existing = await db.query.workflow.findFirst({
      where: and(
        eq(workflowTable.id, plan.existingWorkflowId),
        // Scoped to the caller's organization: a workflow id alone must not
        // grant access to another tenant's process definition.
        eq(workflowTable.organizationId, ctx.organizationId),
      ),
    });
    if (!existing) return { error: "Workflow not found" };

    workflowId = existing.id;
    workflowName = existing.name;
    stages = (existing.stages as StageDefinition[]) ?? [];
    if (stages.length === 0) return { error: "That workflow has no stages." };
  } else {
    stages = buildStages(plan.mappings);
    workflowName = (plan.workflowName ?? "").trim() || workflowNameFromFile(file.name);
    workflowId = crypto.randomUUID();

    try {
      await createWorkflow({
        id: workflowId,
        name: workflowName,
        description:
          (plan.workflowDescription ?? "").trim() ||
          `Generated from ${file.name} on ${new Date().toISOString().slice(0, 10)}.`,
        organizationId: ctx.organizationId,
        stages,
        createdBy: ctx.userId,
        createdAt: new Date(),
        updatedAt: new Date(),
      });
    } catch (error) {
      console.error("Failed to create workflow during import:", error);
      return { error: "Could not create the workflow for this import." };
    }

    await logAuditEvent({
      action: "CREATE",
      resourceType: "WORKFLOW",
      resourceId: workflowId,
      organizationId: ctx.organizationId,
      metadata: {
        name: workflowName,
        generatedFromImport: true,
        sourceFile: file.name,
        stageCount: stages.length,
      },
    });
  }

  const orderedStages = [...stages].sort((a, b) => a.order - b.order);
  const firstStage = orderedStages[0];

  // ── Map columns onto stage fields ───────────────────────────────────────────
  // Built once rather than per row: for a 5000-row import this is the
  // difference between one pass over the mapping and five thousand.
  const stageColumnPlan = buildStageColumnPlan(plan.mappings, orderedStages, issues);
  const metadataColumns = plan.mappings.filter((m) => m.target === "metadata");

  const importedStageKeys = new Set(
    [...stageColumnPlan.entries()].filter(([, cols]) => cols.length > 0).map(([key]) => key),
  );

  // ── Existing identifiers in this project ────────────────────────────────────
  const rowIds = table.rows.map((r) => (r[idMapping.columnIndex] ?? "").trim());
  const nonBlankIds = [...new Set(rowIds.filter((id) => !isBlank(id)))];

  const existingSamples =
    nonBlankIds.length > 0
      ? await db.query.sample.findMany({
          where: and(
            eq(sample.projectId, plan.projectId),
            inArray(sample.externalId, nonBlankIds),
          ),
          columns: { id: true, externalId: true, metadata: true },
        })
      : [];

  const existingByExternalId = new Map(existingSamples.map((s) => [s.externalId, s]));

  const importedAt = new Date();
  const provenance = {
    source: "file-import" as const,
    fileName: file.name,
    sheetName: table.sheetName ?? null,
    importedAt: importedAt.toISOString(),
    importedBy: ctx.userId,
    importedByName: ctx.userName,
  };

  const outcome: ImportOutcome = {
    created: 0,
    updated: 0,
    skipped: 0,
    failed: 0,
    workflowId,
    workflowName,
    stageCount: orderedStages.length,
    fieldCount: orderedStages.reduce((n, s) => n + s.fields.length, 0),
    issues,
  };

  const seenInFile = new Set<string>();

  for (let i = 0; i < table.rows.length; i++) {
    const row = table.rows[i];
    const lineNumber = i + 2; // header occupies line 1
    const externalId = (row[idMapping.columnIndex] ?? "").trim();

    if (isBlank(externalId)) {
      outcome.skipped++;
      issues.push(`Row ${lineNumber}: no sample identifier — skipped.`);
      continue;
    }

    if (seenInFile.has(externalId)) {
      outcome.skipped++;
      issues.push(`Row ${lineNumber}: “${externalId}” appears more than once in the file — only the first was imported.`);
      continue;
    }
    seenInFile.add(externalId);

    // Values for each stage, and the whole row preserved as metadata so nothing
    // in the source file is lost even where a column was not mapped to a field.
    const stageData = new Map<string, Record<string, unknown>>();
    for (const [stageKey, columns] of stageColumnPlan) {
      const data: Record<string, unknown> = {};
      for (const column of columns) {
        const value = coerceValue(row[column.columnIndex] ?? "", column.type);
        if (value !== null) data[column.fieldId] = value;
      }
      if (Object.keys(data).length > 0) stageData.set(stageKey, data);
    }

    const metadata: Record<string, unknown> = {};
    for (const column of metadataColumns) {
      const value = coerceValue(row[column.columnIndex] ?? "", column.type);
      if (value !== null) metadata[toFieldId(column.fieldName)] = value;
    }

    const sourceRow: Record<string, string> = {};
    table.headers.forEach((header, index) => {
      const cell = (row[index] ?? "").trim();
      if (cell !== "") sourceRow[header] = cell;
    });

    const existing = existingByExternalId.get(externalId);

    try {
      if (existing) {
        if (!plan.updateExisting) {
          outcome.skipped++;
          issues.push(`Row ${lineNumber}: “${externalId}” already exists in this project — skipped.`);
          continue;
        }

        await applyToExistingSample({
          sampleId: existing.id,
          previousMetadata: (existing.metadata as Record<string, unknown> | null) ?? {},
          metadata,
          sourceRow,
          provenance: { ...provenance, sourceRowNumber: lineNumber },
          stageData,
          markCompleted: plan.markImportedStagesCompleted,
          userId: ctx.userId,
        });

        outcome.updated++;
      } else {
        await createImportedSample({
          projectId: plan.projectId,
          workflowId,
          externalId,
          orderedStages,
          stageData,
          metadata,
          sourceRow,
          provenance: { ...provenance, sourceRowNumber: lineNumber },
          markCompleted: plan.markImportedStagesCompleted,
          importedStageKeys,
          firstStageKey: firstStage.key,
          userId: ctx.userId,
        });

        outcome.created++;
      }
    } catch (error) {
      outcome.failed++;
      const message = error instanceof Error ? error.message : "unknown error";
      issues.push(`Row ${lineNumber} (“${externalId}”): ${message}`);
    }
  }

  await logAuditEvent({
    action: "IMPORT_SAMPLES",
    resourceType: "SAMPLE",
    resourceId: plan.projectId,
    organizationId: ctx.organizationId,
    metadata: {
      fileName: file.name,
      sheetName: table.sheetName ?? null,
      rowsInFile: table.rows.length,
      created: outcome.created,
      updated: outcome.updated,
      skipped: outcome.skipped,
      failed: outcome.failed,
      workflowId,
      workflowName,
      workflowCreated: plan.workflowMode === "create",
      stagesMarkedCompleted: plan.markImportedStagesCompleted,
    },
  });

  if (outcome.created > 0 || outcome.updated > 0) {
    await fireWebhookEvent(ctx.organizationId, "sample.created", {
      source: "import",
      projectId: plan.projectId,
      workflowId,
      created: outcome.created,
      updated: outcome.updated,
      fileName: file.name,
    });
  }

  // Cap the issue list — a file where every row failed would otherwise return
  // thousands of strings to render.
  if (outcome.issues.length > 50) {
    const hidden = outcome.issues.length - 50;
    outcome.issues = outcome.issues.slice(0, 50);
    outcome.issues.push(`…and ${hidden} more.`);
  }

  revalidatePath(`/${plan.orgSlug}/samples`, "page");
  revalidatePath(`/${plan.orgSlug}`, "layout");

  return { success: true, data: outcome };
}

// ──────────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────────

interface StageColumn {
  columnIndex: number;
  fieldId: string;
  type: ColumnMapping["type"];
}

/**
 * Resolve each mapped column to a stage key and field id.
 *
 * When importing into an existing workflow the field must already exist on that
 * stage, matched on the slugged field name. Columns with no counterpart are
 * reported rather than dropped silently — a value that vanished without comment
 * is the kind of thing that is discovered months later during an audit.
 */
function buildStageColumnPlan(
  mappings: ColumnMapping[],
  stages: StageDefinition[],
  issues: string[],
): Map<string, StageColumn[]> {
  const plan = new Map<string, StageColumn[]>();
  for (const stage of stages) plan.set(stage.key, []);

  const stageByName = new Map(stages.map((s) => [s.name.toLowerCase(), s]));

  for (const mapping of mappings) {
    if (mapping.target !== "stage") continue;

    const stageName = (mapping.stageName ?? "").trim();
    const stage =
      stageByName.get(stageName.toLowerCase()) ??
      stages.find((s) => s.key === stageName.toLowerCase()) ??
      stages[0];

    if (!stage) continue;

    const wanted = toFieldId(mapping.fieldName);
    const field =
      stage.fields.find((f) => f.id === wanted) ??
      stage.fields.find((f) => f.name.toLowerCase() === mapping.fieldName.trim().toLowerCase());

    if (!field) {
      issues.push(
        `Column “${mapping.fieldName}” has no matching field on stage “${stage.name}” — its values were stored in the sample's source record but not as a stage field.`,
      );
      continue;
    }

    plan.get(stage.key)!.push({
      columnIndex: mapping.columnIndex,
      fieldId: field.id,
      type: mapping.type,
    });
  }

  return plan;
}

async function createImportedSample(params: {
  projectId: string;
  workflowId: string;
  externalId: string;
  orderedStages: StageDefinition[];
  stageData: Map<string, Record<string, unknown>>;
  metadata: Record<string, unknown>;
  sourceRow: Record<string, string>;
  provenance: Record<string, unknown>;
  markCompleted: boolean;
  importedStageKeys: Set<string>;
  firstStageKey: string;
  userId: string;
}) {
  const {
    projectId,
    workflowId,
    externalId,
    orderedStages,
    stageData,
    metadata,
    sourceRow,
    provenance,
    markCompleted,
    userId,
  } = params;

  const sampleId = crypto.randomUUID();
  const now = new Date();

  // When imported stages are treated as done, the sample starts at the first
  // stage that received no data — otherwise it starts at the beginning.
  const currentStage = markCompleted
    ? (orderedStages.find((s) => !stageData.has(s.key))?.key ??
      orderedStages[orderedStages.length - 1].key)
    : params.firstStageKey;

  const allCompleted = markCompleted && orderedStages.every((s) => stageData.has(s.key));

  await db.insert(sample).values({
    id: sampleId,
    externalId,
    projectId,
    workflowId,
    currentStage,
    status: allCompleted ? "COMPLETED" : "IN_PROGRESS",
    metadata: { ...metadata, _import: provenance, _sourceRow: sourceRow },
    createdBy: userId,
    createdAt: now,
    updatedAt: now,
  });

  await db.insert(sampleStage).values(
    orderedStages.map((stage) => {
      const data = stageData.get(stage.key);
      const hasData = !!data;
      return {
        id: crypto.randomUUID(),
        sampleId,
        stageKey: stage.key,
        status: hasData && markCompleted ? ("COMPLETED" as const) : hasData ? ("IN_PROGRESS" as const) : ("PENDING" as const),
        data: data ?? {},
        notes: hasData
          ? `Values imported from ${provenance.fileName} (row ${provenance.sourceRowNumber}).`
          : null,
        startedBy: hasData ? userId : null,
        startedAt: hasData ? now : null,
        completedBy: hasData && markCompleted ? userId : null,
        completedAt: hasData && markCompleted ? now : null,
        createdAt: now,
        updatedAt: now,
      };
    }),
  );
}

async function applyToExistingSample(params: {
  sampleId: string;
  previousMetadata: Record<string, unknown>;
  metadata: Record<string, unknown>;
  sourceRow: Record<string, string>;
  provenance: Record<string, unknown>;
  stageData: Map<string, Record<string, unknown>>;
  markCompleted: boolean;
  userId: string;
}) {
  const { sampleId, previousMetadata, metadata, sourceRow, provenance, stageData, markCompleted, userId } =
    params;
  const now = new Date();

  await db
    .update(sample)
    .set({
      metadata: { ...previousMetadata, ...metadata, _import: provenance, _sourceRow: sourceRow },
      updatedAt: now,
    })
    .where(eq(sample.id, sampleId));

  const rows = await db.query.sampleStage.findMany({
    where: eq(sampleStage.sampleId, sampleId),
  });

  for (const [stageKey, data] of stageData) {
    const row = rows.find((r) => r.stageKey === stageKey);
    if (!row) continue;

    // Merge rather than replace: a value already recorded by hand in Archon and
    // absent from the spreadsheet must not be erased by the import.
    const merged = { ...((row.data as Record<string, unknown> | null) ?? {}), ...data };

    await db
      .update(sampleStage)
      .set({
        data: merged,
        status: markCompleted ? "COMPLETED" : row.status === "PENDING" ? "IN_PROGRESS" : row.status,
        notes: `Values updated from ${provenance.fileName} (row ${provenance.sourceRowNumber}).`,
        startedBy: row.startedBy ?? userId,
        startedAt: row.startedAt ?? now,
        completedBy: markCompleted ? userId : row.completedBy,
        completedAt: markCompleted ? now : row.completedAt,
        updatedAt: now,
      })
      .where(eq(sampleStage.id, row.id));
  }
}
