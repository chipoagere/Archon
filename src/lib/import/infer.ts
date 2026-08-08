/**
 * Turning a spreadsheet into a workflow.
 *
 * The import is only worth having if it produces something a laboratory would
 * recognise as its own process. So rather than dumping every column into one
 * undifferentiated blob, this module reads the structure the exporter already
 * expressed in their headers — `Extraction: Volume`, `QC — Purity` — and
 * rebuilds it as workflow stages with typed fields.
 *
 * Everything here is a proposal. The wizard shows what was inferred and lets
 * the user correct it before anything is written, because a guess about which
 * column holds the sample ID is not a guess worth making silently.
 */

import type { StageDefinition, StageFieldDefinition } from "@/src/lib/db/schema";
import type { ParsedTable } from "./parse-tabular";

export type InferredType = "text" | "number" | "date" | "select";

export interface ColumnAnalysis {
  index: number;
  header: string;
  /** Stage this column was grouped into, from its header prefix. */
  stageName: string;
  /** The header with its stage prefix removed — the field's own name. */
  fieldName: string;
  type: InferredType;
  /** Distinct values, when the column looks like a controlled vocabulary. */
  options?: string[];
  /** Unit parsed out of a header such as "Volume (mL)". */
  unit?: string;
  filledCount: number;
  distinctCount: number;
  /** Every value is distinct and present — a candidate identifier. */
  isUnique: boolean;
  sampleValues: string[];
}

export interface ImportAnalysis {
  headers: string[];
  columns: ColumnAnalysis[];
  rowCount: number;
  totalRows: number;
  /** Index of the column proposed as the sample identifier. */
  idColumnIndex: number;
  /** Why that column was chosen, shown to the user. */
  idColumnReason: string;
  /** Stage names in the order their columns first appear. */
  stageNames: string[];
  /** True when stage prefixes were found rather than assumed. */
  stagesWereDetected: boolean;
  previewRows: string[][];
  duplicateIds: string[];
  blankIdRows: number[];
  sheetName?: string;
  otherSheets?: string[];
}

/** Separators a laboratory plausibly uses between a stage and a field name. */
const STAGE_SEPARATORS = [" :: ", "::", " — ", " – ", " - ", ": ", ":", " > ", ">", "__", " | ", "|"];

const ID_HEADER_PATTERNS = [
  /^(sample|specimen|external)[\s_-]*(id|no|number|code)$/i,
  /^(id|identifier|code|barcode|accession|lab[\s_-]*no)$/i,
  /(sample|specimen)[\s_-]*(id|code|barcode)/i,
  /^(subject|participant|patient)[\s_-]*(id|code)$/i,
];

/** Headers that carry no data and should never become a workflow field. */
const IGNORED_HEADER_PATTERNS = [/^unnamed/i, /^column\s*\d+$/i, /^#$/, /^index$/i];

// ──────────────────────────────────────────────────────────────────────────────
// Value classification
// ──────────────────────────────────────────────────────────────────────────────

const BLANK_VALUES = new Set(["", "-", "--", "n/a", "na", "n.a.", "null", "none", "nd", "n/d"]);

export function isBlank(value: string): boolean {
  return BLANK_VALUES.has(value.trim().toLowerCase());
}

function isNumeric(value: string): boolean {
  const cleaned = value.replace(/,/g, "").replace(/%$/, "").trim();
  if (cleaned === "") return false;
  // Reject bare "-" and values with stray characters; Number("") is 0, hence
  // the explicit empty check above.
  return !Number.isNaN(Number(cleaned)) && /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/.test(cleaned);
}

const DATE_PATTERNS = [
  /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?/, // ISO
  /^\d{1,2}\/\d{1,2}\/\d{2,4}$/, // 03/04/2024
  /^\d{1,2}-\d{1,2}-\d{2,4}$/,
  /^\d{1,2}\s+[A-Za-z]{3,9}\s+\d{2,4}$/, // 3 April 2024
  /^[A-Za-z]{3,9}\s+\d{1,2},?\s+\d{2,4}$/, // April 3, 2024
];

function isDateLike(value: string): boolean {
  const v = value.trim();
  if (!DATE_PATTERNS.some((p) => p.test(v))) return false;
  return !Number.isNaN(new Date(v).getTime());
}

/**
 * Classify a column from all of its non-blank values.
 *
 * A column is only a number or a date if *every* populated cell is one. Mixed
 * columns fall back to text, which loses nothing — the value is still stored
 * and displayed; it simply is not claimed to be something it isn't.
 */
function inferColumnType(values: string[]): { type: InferredType; options?: string[] } {
  const populated = values.filter((v) => !isBlank(v));
  if (populated.length === 0) return { type: "text" };

  if (populated.every(isNumeric)) return { type: "number" };
  if (populated.every(isDateLike)) return { type: "date" };

  const distinct = [...new Set(populated)];

  // A controlled vocabulary: few distinct values, each repeated. The row-count
  // guard stops a 5-row file turning every column into a dropdown.
  const looksCategorical =
    distinct.length >= 2 &&
    distinct.length <= 12 &&
    populated.length >= 6 &&
    distinct.length <= populated.length / 2 &&
    distinct.every((d) => d.length <= 60);

  if (looksCategorical) {
    return { type: "select", options: distinct.sort((a, b) => a.localeCompare(b)) };
  }

  return { type: "text" };
}

// ──────────────────────────────────────────────────────────────────────────────
// Header parsing
// ──────────────────────────────────────────────────────────────────────────────

/** Split `Extraction: Volume (mL)` into stage, field and unit. */
function parseHeader(header: string): { stage: string | null; field: string; unit?: string } {
  let working = header.trim();
  let unit: string | undefined;

  // Trailing unit in brackets — "(mL)", "[°C]".
  const unitMatch = working.match(/[([]([^)\]]{1,12})[)\]]\s*$/);
  if (unitMatch) {
    const candidate = unitMatch[1].trim();
    // Only treat it as a unit if it is short and not a sentence.
    if (candidate && !candidate.includes(" ") && candidate.length <= 12) {
      unit = candidate;
      working = working.slice(0, unitMatch.index).trim();
    }
  }

  for (const separator of STAGE_SEPARATORS) {
    const at = working.indexOf(separator);
    // Require something on both sides — a header starting with ":" is not a
    // stage prefix, and neither is a trailing colon.
    if (at > 0 && at + separator.length < working.length) {
      const stage = working.slice(0, at).trim();
      const field = working.slice(at + separator.length).trim();
      if (stage && field && stage.length <= 40) return { stage, field, unit };
    }
  }

  return { stage: null, field: working, unit };
}

/** camelCase identifier, stable and safe as a JSON key. */
export function toFieldId(name: string): string {
  const cleaned = name
    .replace(/[^a-zA-Z0-9\s_-]/g, " ")
    .trim()
    .split(/[\s_-]+/)
    .filter(Boolean);

  if (cleaned.length === 0) return "field";

  return cleaned
    .map((word, i) =>
      i === 0
        ? word.toLowerCase()
        : word.charAt(0).toUpperCase() + word.slice(1).toLowerCase(),
    )
    .join("");
}

/** snake_case key for a stage, matching the convention in existing workflows. */
export function toStageKey(name: string): string {
  return (
    name
      .replace(/[^a-zA-Z0-9\s_-]/g, " ")
      .trim()
      .split(/[\s_-]+/)
      .filter(Boolean)
      .join("_")
      .toLowerCase() || "stage"
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Analysis
// ──────────────────────────────────────────────────────────────────────────────

const DEFAULT_STAGE_NAME = "Imported Data";

export function analyseTable(table: ParsedTable, previewLimit = 8): ImportAnalysis {
  const { headers, rows } = table;

  const columns: ColumnAnalysis[] = headers.map((header, index) => {
    const values = rows.map((r) => r[index] ?? "");
    const populated = values.filter((v) => !isBlank(v));
    const distinct = new Set(populated);
    const { stage, field, unit } = parseHeader(header);
    const { type, options } = inferColumnType(values);

    return {
      index,
      header,
      stageName: stage ?? DEFAULT_STAGE_NAME,
      fieldName: field || header,
      type,
      options,
      unit,
      filledCount: populated.length,
      distinctCount: distinct.size,
      isUnique: populated.length === rows.length && distinct.size === rows.length && rows.length > 0,
      sampleValues: [...distinct].slice(0, 4),
    };
  });

  const stagesWereDetected = columns.some((c) => c.stageName !== DEFAULT_STAGE_NAME);

  // Columns with no prefix in a file that otherwise has them are sample-level
  // attributes, not part of a stage — group them under a leading stage so they
  // are still captured and still editable.
  const stageNames: string[] = [];
  for (const column of columns) {
    if (!stageNames.includes(column.stageName)) stageNames.push(column.stageName);
  }

  const { index: idColumnIndex, reason: idColumnReason } = pickIdColumn(columns, rows);

  const { duplicateIds, blankIdRows } = auditIdColumn(rows, idColumnIndex);

  return {
    headers,
    columns,
    rowCount: rows.length,
    totalRows: table.totalRows,
    idColumnIndex,
    idColumnReason,
    stageNames,
    stagesWereDetected,
    previewRows: rows.slice(0, previewLimit),
    duplicateIds,
    blankIdRows,
    sheetName: table.sheetName,
    otherSheets: table.otherSheets,
  };
}

/**
 * Choose the identifier column.
 *
 * Header name first — a column called "Sample ID" is what the laboratory calls
 * its identifier, whatever the data looks like. Uniqueness is the fallback, and
 * the reason is surfaced so the user can see the guess rather than discover it
 * after importing 400 rows.
 */
function pickIdColumn(
  columns: ColumnAnalysis[],
  rows: string[][],
): { index: number; reason: string } {
  for (const pattern of ID_HEADER_PATTERNS) {
    const match = columns.find(
      (c) => pattern.test(c.header.trim()) || pattern.test(c.fieldName.trim()),
    );
    if (match) {
      return {
        index: match.index,
        reason: `“${match.header}” looks like an identifier column.`,
      };
    }
  }

  const unique = columns.find((c) => c.isUnique && c.type !== "date");
  if (unique) {
    return {
      index: unique.index,
      reason: `“${unique.header}” has a distinct value in every row.`,
    };
  }

  const firstUsable = columns.find(
    (c) => c.filledCount === rows.length && !IGNORED_HEADER_PATTERNS.some((p) => p.test(c.header)),
  );
  if (firstUsable) {
    return {
      index: firstUsable.index,
      reason: `No obvious identifier column — using the first fully populated column, “${firstUsable.header}”.`,
    };
  }

  return {
    index: 0,
    reason: "No identifier column detected — check this before importing.",
  };
}

function auditIdColumn(rows: string[][], idColumnIndex: number) {
  const seen = new Map<string, number>();
  const duplicateIds: string[] = [];
  const blankIdRows: number[] = [];

  rows.forEach((row, i) => {
    const value = (row[idColumnIndex] ?? "").trim();
    if (isBlank(value)) {
      blankIdRows.push(i + 2); // +2: 1-indexed, plus the header row.
      return;
    }
    const count = seen.get(value) ?? 0;
    seen.set(value, count + 1);
    if (count === 1) duplicateIds.push(value);
  });

  return { duplicateIds, blankIdRows };
}

// ──────────────────────────────────────────────────────────────────────────────
// Workflow proposal
// ──────────────────────────────────────────────────────────────────────────────

export interface ColumnMapping {
  columnIndex: number;
  /** Where this column's values go. */
  target: "id" | "stage" | "metadata" | "ignore";
  /** Stage name, when target is "stage". */
  stageName?: string;
  fieldName: string;
  type: InferredType;
  options?: string[];
  unit?: string;
}

/** The default mapping: identifier, then every other column into its stage. */
export function proposeMapping(analysis: ImportAnalysis): ColumnMapping[] {
  return analysis.columns.map((column) => {
    if (column.index === analysis.idColumnIndex) {
      return {
        columnIndex: column.index,
        target: "id" as const,
        fieldName: column.fieldName,
        type: "text" as const,
      };
    }

    const ignorable =
      IGNORED_HEADER_PATTERNS.some((p) => p.test(column.header)) || column.filledCount === 0;

    return {
      columnIndex: column.index,
      target: ignorable ? ("ignore" as const) : ("stage" as const),
      stageName: column.stageName,
      fieldName: column.fieldName,
      type: column.type,
      options: column.options,
      unit: column.unit,
    };
  });
}

/**
 * Build workflow stages from a mapping.
 *
 * Field ids are deduplicated within a stage: two columns named "Notes" under
 * the same stage would otherwise share a key and one would overwrite the other
 * when the row is written.
 */
export function buildStages(mappings: ColumnMapping[]): StageDefinition[] {
  const byStage = new Map<string, ColumnMapping[]>();

  for (const mapping of mappings) {
    if (mapping.target !== "stage") continue;
    const name = mapping.stageName?.trim() || DEFAULT_STAGE_NAME;
    const list = byStage.get(name) ?? [];
    list.push(mapping);
    byStage.set(name, list);
  }

  const stages: StageDefinition[] = [];
  let order = 1;

  for (const [name, columnMappings] of byStage) {
    const usedIds = new Set<string>();
    const fields: StageFieldDefinition[] = columnMappings.map((mapping) => {
      let id = toFieldId(mapping.fieldName);
      let suffix = 2;
      while (usedIds.has(id)) id = `${toFieldId(mapping.fieldName)}${suffix++}`;
      usedIds.add(id);

      const field: StageFieldDefinition = {
        id,
        name: mapping.fieldName,
        type: mapping.type === "select" ? "select" : mapping.type,
      };
      if (mapping.unit) field.unit = mapping.unit;
      if (mapping.type === "select" && mapping.options?.length) field.options = mapping.options;
      return field;
    });

    stages.push({ key: toStageKey(name), name, order: order++, fields });
  }

  if (stages.length === 0) {
    // Every column was mapped to metadata or ignored. A workflow still needs at
    // least one stage for a sample to sit in.
    stages.push({ key: "imported", name: DEFAULT_STAGE_NAME, order: 1, fields: [] });
  }

  // Stage keys must be unique — two stages named "QC (1)" and "QC 1" would
  // otherwise collide after slugging.
  const usedKeys = new Set<string>();
  for (const stage of stages) {
    let key = stage.key;
    let suffix = 2;
    while (usedKeys.has(key)) key = `${stage.key}_${suffix++}`;
    usedKeys.add(key);
    stage.key = key;
  }

  return stages;
}

/**
 * Coerce a cell to the type its column was inferred as.
 *
 * Returns null for blanks so an unanswered field is absent rather than stored
 * as an empty string — the two mean different things in a laboratory record.
 */
export function coerceValue(raw: string, type: InferredType): string | number | null {
  const value = raw.trim();
  if (isBlank(value)) return null;

  if (type === "number") {
    const cleaned = value.replace(/,/g, "").replace(/%$/, "");
    const n = Number(cleaned);
    return Number.isNaN(n) ? value : n;
  }

  if (type === "date") {
    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    // Store as an ISO date string; the stage field renderer expects a string.
    return /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : parsed.toISOString().slice(0, 10);
  }

  return value;
}
