"use server";

import { revalidatePath } from "next/cache";
import path from "path";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  dataSet,
  project as projectTable,
  workflow as workflowTable,
  sampleFolder as sampleFolderTable,
} from "@/src/lib/db/schema";
import { tryOrgAccess, tryResourceAccess, tryResourceWrite, tryWriteAccess } from "@/src/lib/auth/access";
import { putObject, getObject } from "@/src/lib/storage";
import {
  getDatasetSource,
  listSourceDescriptors,
  type DatasetColumnDefinition,
  type DatasetFilters,
  type DatasetRow,
} from "@/src/lib/datasets/sources";
import {
  serialiseDataset,
  datasetFileBase,
  FORMAT_META,
  type DatasetFormat,
} from "@/src/lib/datasets/serialise";
import { logAuditEvent } from "./audit";

/**
 * Generating datasets from Archon's own records.
 *
 * The application holds the data, so it — not the scientist with a spreadsheet
 * and a fortnight — should be the thing that assembles an extraction. Each
 * generated dataset stores the source, filters and columns that produced it, so
 * the same extraction can be run again and shown to match.
 */

/** Rows returned by the live preview. Kept small — this runs on every change. */
const PREVIEW_ROWS = 25;

/** Hard ceiling on a generated dataset. */
const MAX_ROWS = 50_000;

export async function listDatasetSourcesAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const [projects, workflows, folders] = await Promise.all([
    db.query.project.findMany({
      where: eq(projectTable.organizationId, access.ctx.organizationId),
      columns: { id: true, name: true },
    }),
    db.query.workflow.findMany({
      where: eq(workflowTable.organizationId, access.ctx.organizationId),
      columns: { id: true, name: true },
    }),
    db.query.sampleFolder.findMany({
      where: eq(sampleFolderTable.organizationId, access.ctx.organizationId),
      columns: { id: true, name: true, projectId: true },
    }),
  ]);

  return {
    success: true as const,
    data: {
      sources: listSourceDescriptors(),
      projects: projects.map((p) => ({ value: p.id, label: p.name })),
      workflows: workflows.map((w) => ({ value: w.id, label: w.name })),
      // Every folder in the laboratory, tagged with the research it belongs to.
      // The builder narrows them to the chosen research rather than asking the
      // server again on each change — two studies may both have a "Blood"
      // folder, and offering both unqualified would be a coin flip.
      sampleFolders: folders.map((f) => ({
        value: f.id,
        label: f.name,
        projectId: f.projectId,
      })),
    },
  };
}

export interface DatasetPreview {
  columns: DatasetColumnDefinition[];
  rows: DatasetRow[];
  totalRows: number;
  truncated: boolean;
}

/**
 * Run the extraction without writing anything.
 *
 * Returns the full column set (static plus any discovered from the
 * organization's workflows) alongside a slice of rows, so the builder can show
 * what the dataset will contain before it is committed to disk.
 */
export async function previewDatasetAction(params: {
  orgSlug: string;
  source: string;
  filters: DatasetFilters;
}): Promise<{ success: true; data: DatasetPreview } | { error: string }> {
  const access = await tryOrgAccess(params.orgSlug);
  if (!access.ok) return { error: access.error };

  const source = getDatasetSource(params.source);
  if (!source) return { error: "Unknown data source" };

  try {
    const [dynamic, rows] = await Promise.all([
      source.dynamicColumns?.(access.ctx.organizationId, params.filters) ?? Promise.resolve([]),
      source.fetch(access.ctx.organizationId, params.filters, MAX_ROWS),
    ]);

    return {
      success: true,
      data: {
        columns: [...source.columns, ...dynamic],
        rows: rows.slice(0, PREVIEW_ROWS),
        totalRows: rows.length,
        truncated: rows.length > PREVIEW_ROWS,
      },
    };
  } catch (error) {
    console.error("Dataset preview failed:", error);
    return { error: "Could not read that data source." };
  }
}

export interface GenerateDatasetInput {
  orgSlug: string;
  name: string;
  description?: string;
  source: string;
  filters: DatasetFilters;
  /** Column keys to include, in order. Empty means every available column. */
  columns: string[];
  format: DatasetFormat;
  projectId?: string | null;
  tags?: string[];
}

export async function generateDatasetAction(
  input: GenerateDatasetInput,
): Promise<{ success: true; data: { id: string; rowCount: number; fileName: string } } | { error: string }> {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const source = getDatasetSource(input.source);
  if (!source) return { error: "Unknown data source" };

  const name = input.name.trim();
  if (!name) return { error: "Give the dataset a name." };

  // A project filter must belong to this organization; the source queries scope
  // by org already, but an unchecked id here would be recorded as provenance.
  if (input.projectId) {
    const projectAccess = await tryResourceWrite("project", input.projectId, input.orgSlug);
    if (!projectAccess.ok) return { error: "Project not found" };
  }

  let rows: DatasetRow[];
  let allColumns: DatasetColumnDefinition[];

  try {
    const [dynamic, fetched] = await Promise.all([
      source.dynamicColumns?.(ctx.organizationId, input.filters) ?? Promise.resolve([]),
      source.fetch(ctx.organizationId, input.filters, MAX_ROWS),
    ]);
    allColumns = [...source.columns, ...dynamic];
    rows = fetched;
  } catch (error) {
    console.error("Dataset generation query failed:", error);
    return { error: "Could not read that data source." };
  }

  if (rows.length === 0) {
    return { error: "That combination of filters matched no records. Nothing was generated." };
  }

  // Resolve the requested columns against what the source can actually emit, so
  // a stale column key from the builder cannot produce a column of blanks.
  const byKey = new Map(allColumns.map((c) => [c.key, c]));
  const selected =
    input.columns.length > 0
      ? input.columns.map((key) => byKey.get(key)).filter((c): c is DatasetColumnDefinition => !!c)
      : allColumns.filter((c) => c.default);

  const columns = (selected.length > 0 ? selected : allColumns).map((c) => ({
    key: c.key,
    label: c.label,
  }));

  const generatedAt = new Date();
  const meta = {
    dataset: name,
    source: source.id,
    sourceLabel: source.label,
    organization: ctx.organizationName,
    generatedBy: ctx.userName,
    generatedAt: generatedAt.toISOString(),
    filters: input.filters,
    application: "Archon",
  };

  let buffer: Buffer;
  try {
    buffer = await serialiseDataset(input.format, rows, columns, source.label, meta);
  } catch (error) {
    console.error("Dataset serialisation failed:", error);
    return { error: "Could not write the dataset file." };
  }

  // ── Write to the same partitioned store the upload route uses ───────────────
  const { extension, mimeType } = FORMAT_META[input.format];
  const uniqueName = `${crypto.randomUUID()}${extension}`;
  const relativeDir = path.posix.join("datasets", ctx.organizationId);

  const storagePath = path.posix.join(relativeDir, uniqueName);
  const downloadName = `${datasetFileBase(name)}${extension}`;

  try {
    await putObject(storagePath, buffer, mimeType);
  } catch (error) {
    console.error("Failed to write dataset file:", error);
    return {
      error:
        "Could not save the dataset file. The file store is not writable — " +
        "check the storage configuration for this deployment.",
    };
  }

  const id = crypto.randomUUID();

  try {
    await db.insert(dataSet).values({
      id,
      name,
      description: input.description?.trim() || null,
      fileName: uniqueName,
      originalName: downloadName,
      mimeType,
      size: buffer.byteLength,
      storagePath,
      category: source.group,
      tags: input.tags ?? [],
      projectId: input.projectId || null,
      organizationId: ctx.organizationId,
      uploadedBy: ctx.userId,
      origin: "generated",
      source: source.id,
      filters: input.filters as Record<string, unknown>,
      columns: columns.map((c) => c.key),
      rowCount: rows.length,
      format: input.format,
      generatedAt,
      createdAt: generatedAt,
      updatedAt: generatedAt,
    });
  } catch (error) {
    console.error("Failed to record dataset:", error);
    return { error: "The file was written but could not be recorded." };
  }

  await logAuditEvent({
    action: "GENERATE_DATASET",
    resourceType: "DATASET",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: {
      name,
      source: source.id,
      filters: input.filters,
      columns: columns.map((c) => c.key),
      rowCount: rows.length,
      format: input.format,
      bytes: buffer.byteLength,
    },
  });

  revalidatePath(`/${input.orgSlug}/research/datasets`);

  return { success: true, data: { id, rowCount: rows.length, fileName: downloadName } };
}

// ──────────────────────────────────────────────────────────────────────────────
// Reading a stored dataset back for in-app viewing
// ──────────────────────────────────────────────────────────────────────────────

export interface DatasetContents {
  columns: string[];
  rows: (string | number | boolean | null)[][];
  totalRows: number;
  truncated: boolean;
  format: string | null;
  meta: {
    name: string;
    description: string | null;
    origin: string;
    source: string | null;
    filters: Record<string, unknown> | null;
    rowCount: number | null;
    generatedAt: string | null;
    createdAt: string;
    uploadedByName: string | null;
    sizeBytes: number;
    downloadUrl: string;
    originalName: string;
  };
}

/** Rows returned to the in-app table viewer. */
const VIEW_ROW_LIMIT = 2000;

/**
 * Read a stored dataset for display in the application.
 *
 * CSV and JSON are parsed here; XLSX is read through the same workbook reader
 * the sample import uses. A format that cannot be tabulated returns its
 * metadata with no rows rather than an error — the download still works, and
 * saying "no preview" is more useful than failing.
 */
export async function readDatasetAction(
  datasetId: string,
  orgSlug: string,
): Promise<{ success: true; data: DatasetContents } | { error: string }> {
  const access = await tryResourceAccess("dataset", datasetId, orgSlug);
  if (!access.ok) return { error: access.error };

  const record = await db.query.dataSet.findFirst({
    where: eq(dataSet.id, datasetId),
    with: { uploader: { columns: { name: true } } },
  });
  if (!record) return { error: "Dataset not found" };

  const meta: DatasetContents["meta"] = {
    name: record.name,
    description: record.description,
    origin: record.origin,
    source: record.source,
    filters: (record.filters as Record<string, unknown> | null) ?? null,
    rowCount: record.rowCount,
    generatedAt: record.generatedAt ? record.generatedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    uploadedByName: record.uploader?.name ?? null,
    sizeBytes: record.size,
    downloadUrl: `/api/files/${record.storagePath}`,
    originalName: record.originalName,
  };

  const buffer = await getObject(record.storagePath);
  if (!buffer) {
    return { error: "The dataset file is missing from storage." };
  }

  await logAuditEvent({
    action: "VIEW",
    resourceType: "DATASET",
    resourceId: datasetId,
    organizationId: access.ctx.organizationId,
    metadata: { name: record.name },
  });

  const empty = { columns: [], rows: [], totalRows: 0, truncated: false };

  try {
    const lower = record.originalName.toLowerCase();

    if (lower.endsWith(".json") || record.mimeType === "application/json") {
      const parsed = JSON.parse(buffer.toString("utf8")) as unknown;
      const table = jsonToTable(parsed);
      return { success: true, data: { ...table, format: record.format, meta } };
    }

    if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm")) {
      const { parseExcel } = await import("@/src/lib/import/parse-tabular");
      const arrayBuffer = buffer.buffer.slice(
        buffer.byteOffset,
        buffer.byteOffset + buffer.byteLength,
      ) as ArrayBuffer;
      const table = await parseExcel(arrayBuffer);
      return {
        success: true,
        data: {
          columns: table.headers,
          rows: table.rows.slice(0, VIEW_ROW_LIMIT),
          totalRows: table.rows.length,
          truncated: table.rows.length > VIEW_ROW_LIMIT,
          format: record.format,
          meta,
        },
      };
    }

    if (lower.endsWith(".csv") || lower.endsWith(".tsv") || record.mimeType.startsWith("text/")) {
      const { parseDelimitedText } = await import("@/src/lib/import/parse-tabular");
      const table = parseDelimitedText(buffer.toString("utf8"));
      return {
        success: true,
        data: {
          columns: table.headers,
          rows: table.rows.slice(0, VIEW_ROW_LIMIT),
          totalRows: table.rows.length,
          truncated: table.rows.length > VIEW_ROW_LIMIT,
          format: record.format,
          meta,
        },
      };
    }

    return { success: true, data: { ...empty, format: record.format, meta } };
  } catch (error) {
    console.error("Failed to read dataset for viewing:", error);
    return { success: true, data: { ...empty, format: record.format, meta } };
  }
}

/** Coerce a generated or uploaded JSON document into a table. */
function jsonToTable(parsed: unknown): {
  columns: string[];
  rows: (string | number | boolean | null)[][];
  totalRows: number;
  truncated: boolean;
} {
  const records: Record<string, unknown>[] = Array.isArray(parsed)
    ? (parsed as Record<string, unknown>[])
    : Array.isArray((parsed as { rows?: unknown }).rows)
      ? ((parsed as { rows: Record<string, unknown>[] }).rows)
      : [];

  if (records.length === 0) return { columns: [], rows: [], totalRows: 0, truncated: false };

  // Union of keys across all records — a row missing an optional field must not
  // shorten the header.
  const columns: string[] = [];
  for (const record of records) {
    for (const key of Object.keys(record ?? {})) {
      if (!columns.includes(key)) columns.push(key);
    }
  }

  const rows = records.slice(0, VIEW_ROW_LIMIT).map((record) =>
    columns.map((key) => {
      const value = record?.[key];
      if (value === null || value === undefined) return null;
      if (typeof value === "object") return JSON.stringify(value);
      return value as string | number | boolean;
    }),
  );

  return {
    columns,
    rows,
    totalRows: records.length,
    truncated: records.length > VIEW_ROW_LIMIT,
  };
}
