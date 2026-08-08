/**
 * Turning extracted rows into a file.
 *
 * Three formats, chosen for what a laboratory actually does next: CSV for
 * anything statistical, XLSX for colleagues who work in Excel, and JSON where
 * the dataset feeds another system.
 */

import type { DatasetRow } from "./sources";

export type DatasetFormat = "csv" | "xlsx" | "json";

export const FORMAT_META: Record<
  DatasetFormat,
  { extension: string; mimeType: string; label: string }
> = {
  csv: { extension: ".csv", mimeType: "text/csv", label: "CSV" },
  xlsx: {
    extension: ".xlsx",
    mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    label: "Excel",
  },
  json: { extension: ".json", mimeType: "application/json", label: "JSON" },
};

/**
 * Quote a CSV field per RFC 4180.
 *
 * The leading-character guard defends against formula injection: a cell
 * beginning `=`, `+`, `-` or `@` is executed as a formula when the file is
 * opened in Excel, which turns an exported sample name into a code-execution
 * vector on a colleague's machine. Prefixing a tab neutralises it while
 * remaining readable.
 */
function csvCell(value: string | number | boolean | null): string {
  if (value === null || value === undefined) return "";

  let text = String(value);
  if (/^[=+\-@\t\r]/.test(text)) text = `\t${text}`;

  if (/[",\n\r]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function toCsv(
  rows: DatasetRow[],
  columns: { key: string; label: string }[],
): string {
  const lines: string[] = [];
  lines.push(columns.map((c) => csvCell(c.label)).join(","));

  for (const row of rows) {
    lines.push(columns.map((c) => csvCell(row[c.key] ?? null)).join(","));
  }

  // A UTF-8 BOM so Excel opens accented characters correctly rather than as
  // mojibake — the single most common complaint about exported CSV.
  return "﻿" + lines.join("\r\n") + "\r\n";
}

export function toJson(
  rows: DatasetRow[],
  columns: { key: string; label: string }[],
  meta: Record<string, unknown>,
): string {
  const projected = rows.map((row) => {
    const out: Record<string, unknown> = {};
    for (const column of columns) out[column.key] = row[column.key] ?? null;
    return out;
  });

  return JSON.stringify(
    {
      // Provenance travels with the data: a JSON file that cannot say where it
      // came from is not evidence of anything.
      meta: { ...meta, rowCount: rows.length, columns },
      rows: projected,
    },
    null,
    2,
  );
}

export async function toXlsx(
  rows: DatasetRow[],
  columns: { key: string; label: string }[],
  sheetName: string,
  meta: Record<string, unknown>,
): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Archon";
  workbook.created = new Date();

  // Sheet names cannot exceed 31 characters or contain : \ / ? * [ ]
  const safeName = (sheetName || "Data").replace(/[:\\/?*[\]]/g, " ").slice(0, 31) || "Data";
  const sheet = workbook.addWorksheet(safeName);

  sheet.columns = columns.map((c) => ({
    header: c.label,
    key: c.key,
    width: Math.min(Math.max(c.label.length + 4, 12), 40),
  }));

  for (const row of rows) {
    const record: Record<string, unknown> = {};
    for (const column of columns) record[column.key] = row[column.key] ?? null;
    sheet.addRow(record);
  }

  sheet.getRow(1).font = { bold: true };
  sheet.views = [{ state: "frozen", ySplit: 1 }];
  if (rows.length > 0) {
    sheet.autoFilter = {
      from: { row: 1, column: 1 },
      to: { row: 1, column: columns.length },
    };
  }

  // A second sheet recording how the extraction was made, so the workbook is
  // self-describing when it is emailed on without its Archon record.
  const provenance = workbook.addWorksheet("Provenance");
  provenance.columns = [
    { header: "Property", key: "k", width: 28 },
    { header: "Value", key: "v", width: 70 },
  ];
  for (const [key, value] of Object.entries(meta)) {
    provenance.addRow({
      k: key,
      v: typeof value === "object" && value !== null ? JSON.stringify(value) : String(value ?? ""),
    });
  }
  provenance.addRow({ k: "rowCount", v: String(rows.length) });
  provenance.getRow(1).font = { bold: true };

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
}

export async function serialiseDataset(
  format: DatasetFormat,
  rows: DatasetRow[],
  columns: { key: string; label: string }[],
  sheetName: string,
  meta: Record<string, unknown>,
): Promise<Buffer> {
  if (format === "csv") return Buffer.from(toCsv(rows, columns), "utf8");
  if (format === "json") return Buffer.from(toJson(rows, columns, meta), "utf8");
  return toXlsx(rows, columns, sheetName, meta);
}

/** Filesystem-safe base name derived from the dataset's title. */
export function datasetFileBase(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "dataset"
  );
}
