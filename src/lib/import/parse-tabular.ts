/**
 * Tabular file parsing for sample import — CSV, TSV and Excel.
 *
 * Server-only. Both formats are normalised to the same shape (`headers` plus
 * rows of strings) so everything downstream — inference, preview, import — has
 * a single code path and cannot behave differently depending on which format
 * the laboratory happened to export.
 *
 * Values are carried as strings deliberately. Coercion happens later, once a
 * column's type has been inferred from all of its values; coercing cell by cell
 * makes a column of mostly-numbers with one "N/A" silently inconsistent.
 */

export interface ParsedTable {
  headers: string[];
  rows: string[][];
  /** Rows found in the file before empty ones were discarded. */
  totalRows: number;
  /** Sheet the data came from, for Excel files. */
  sheetName?: string;
  /** Other sheets present but not read. */
  otherSheets?: string[];
}

export class ImportParseError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ImportParseError";
  }
}

/** 10 MB — comfortably more than any plate map, far less than a memory problem. */
export const MAX_IMPORT_BYTES = 10 * 1024 * 1024;
/** Rows accepted in a single import. */
export const MAX_IMPORT_ROWS = 5000;

// ──────────────────────────────────────────────────────────────────────────────
// Delimited text
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Guess the delimiter from the header line.
 *
 * Counts candidates outside quoted regions, because a single quoted header such
 * as `"Site, District"` would otherwise make a comma-delimited file look
 * semicolon-delimited.
 */
function detectDelimiter(text: string): string {
  const firstLine = text.slice(0, text.indexOf("\n") === -1 ? text.length : text.indexOf("\n"));
  const candidates = [",", ";", "\t", "|"];

  let best = ",";
  let bestCount = 0;

  for (const candidate of candidates) {
    let count = 0;
    let inQuotes = false;
    for (let i = 0; i < firstLine.length; i++) {
      const ch = firstLine[i];
      if (ch === '"') inQuotes = !inQuotes;
      else if (ch === candidate && !inQuotes) count++;
    }
    if (count > bestCount) {
      bestCount = count;
      best = candidate;
    }
  }

  return best;
}

/**
 * RFC 4180 delimited-text parser.
 *
 * Handles quoted fields, embedded delimiters and newlines, and doubled quotes
 * as an escaped quote. Written out rather than split on the delimiter because
 * `line.split(",")` corrupts any field containing a comma — which for a
 * laboratory means addresses, free-text notes and reagent names.
 */
export function parseDelimitedText(input: string): ParsedTable {
  // Strip a UTF-8 BOM; Excel writes one and it otherwise becomes part of the
  // first header, so an "ID" column arrives named "﻿ID" and matches nothing.
  const text = input.replace(/^﻿/, "");
  if (!text.trim()) throw new ImportParseError("The file is empty.");

  const delimiter = detectDelimiter(text);

  const records: string[][] = [];
  let field = "";
  let record: string[] = [];
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];

    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      record.push(field);
      field = "";
    } else if (ch === "\r") {
      // Swallow; the \n that follows ends the record.
    } else if (ch === "\n") {
      record.push(field);
      records.push(record);
      record = [];
      field = "";
    } else {
      field += ch;
    }
  }

  // Final record, when the file does not end with a newline.
  if (field.length > 0 || record.length > 0) {
    record.push(field);
    records.push(record);
  }

  if (records.length === 0) throw new ImportParseError("No rows found in the file.");

  return normalise(records.map((r) => r.map((c) => c.trim())));
}

// ──────────────────────────────────────────────────────────────────────────────
// Excel
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Render one Excel cell as text.
 *
 * Excel cells arrive as rich objects — formulas carry both the expression and
 * its cached result, hyperlinks carry text and target, rich text is an array of
 * runs. Taking the displayed value is what the person who exported the file
 * expects to see imported.
 */
function excelCellToString(value: unknown): string {
  if (value === null || value === undefined) return "";

  if (value instanceof Date) {
    // Date-only cells land at midnight UTC; emitting the ISO date avoids an
    // off-by-one day when the server sits behind UTC.
    const hasTime =
      value.getUTCHours() !== 0 ||
      value.getUTCMinutes() !== 0 ||
      value.getUTCSeconds() !== 0;
    return hasTime ? value.toISOString() : value.toISOString().slice(0, 10);
  }

  if (typeof value === "object") {
    const v = value as Record<string, unknown>;

    // Formula cell — prefer the cached result over the expression.
    if ("result" in v) return excelCellToString(v.result);
    if ("error" in v) return "";
    // Hyperlink cell.
    if ("text" in v && typeof v.text === "string") return v.text.trim();
    // Rich text cell.
    if ("richText" in v && Array.isArray(v.richText)) {
      return v.richText.map((r) => (r as { text?: string }).text ?? "").join("").trim();
    }
    if ("hyperlink" in v && typeof v.hyperlink === "string") return v.hyperlink;

    return "";
  }

  return String(value).trim();
}

export async function parseExcel(buffer: ArrayBuffer): Promise<ParsedTable> {
  // Imported lazily: exceljs is a large dependency and only this path needs it.
  const ExcelJS = (await import("exceljs")).default;

  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.load(buffer);
  } catch {
    throw new ImportParseError(
      "This file could not be read as an Excel workbook. If it is an older .xls file, re-save it as .xlsx or export it as CSV.",
    );
  }

  const sheets = workbook.worksheets.filter((s) => s.rowCount > 0);
  if (sheets.length === 0) throw new ImportParseError("The workbook contains no data.");

  // The first non-empty sheet is the convention; the rest are reported so the
  // user is told what was ignored rather than silently losing data.
  const sheet = sheets[0];

  const records: string[][] = [];
  sheet.eachRow({ includeEmpty: false }, (row) => {
    const cells: string[] = [];
    // `values` is 1-indexed with a leading hole, hence the slice.
    const values = (row.values as unknown[]).slice(1);
    for (const value of values) cells.push(excelCellToString(value));
    records.push(cells);
  });

  if (records.length === 0) throw new ImportParseError("No rows found in the first sheet.");

  const table = normalise(records);
  table.sheetName = sheet.name;
  table.otherSheets = sheets.slice(1).map((s) => s.name);
  return table;
}

// ──────────────────────────────────────────────────────────────────────────────
// Shared normalisation
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Take the first record as headers, pad short rows, and drop blank ones.
 *
 * Rows are padded rather than rejected: a spreadsheet whose last columns are
 * empty on some rows is normal, and refusing the whole file over it would be
 * hostile.
 */
function normalise(records: string[][]): ParsedTable {
  const rawHeaders = records[0] ?? [];

  const seen = new Map<string, number>();
  const headers = rawHeaders.map((h, i) => {
    const base = (h ?? "").trim() || `Column ${i + 1}`;
    const count = seen.get(base) ?? 0;
    seen.set(base, count + 1);
    // Duplicate headers are common in exported sheets; suffix rather than
    // collide, or one column silently overwrites the other.
    return count === 0 ? base : `${base} (${count + 1})`;
  });

  const width = headers.length;
  if (width === 0) throw new ImportParseError("No column headers found in the first row.");

  const body = records.slice(1);
  const rows: string[][] = [];

  for (const record of body) {
    const padded: string[] = [];
    for (let i = 0; i < width; i++) padded.push((record[i] ?? "").trim());
    if (padded.some((c) => c !== "")) rows.push(padded);
  }

  return { headers, rows, totalRows: body.length };
}

/** Dispatch on file extension, falling back to content sniffing. */
export async function parseTabularFile(
  filename: string,
  buffer: ArrayBuffer,
): Promise<ParsedTable> {
  if (buffer.byteLength === 0) throw new ImportParseError("The file is empty.");
  if (buffer.byteLength > MAX_IMPORT_BYTES) {
    throw new ImportParseError(
      `The file is larger than ${Math.round(MAX_IMPORT_BYTES / 1024 / 1024)} MB. Split it or export a narrower range.`,
    );
  }

  const lower = filename.toLowerCase();

  if (lower.endsWith(".xlsx") || lower.endsWith(".xlsm")) {
    return parseExcel(buffer);
  }

  if (lower.endsWith(".xls")) {
    throw new ImportParseError(
      "The legacy .xls format is not supported. Open the file and save it as .xlsx, or export it as CSV.",
    );
  }

  // A zip local-file header — an .xlsx that arrived with the wrong extension.
  const head = new Uint8Array(buffer.slice(0, 4));
  if (head[0] === 0x50 && head[1] === 0x4b) {
    return parseExcel(buffer);
  }

  return parseDelimitedText(new TextDecoder("utf-8").decode(buffer));
}
