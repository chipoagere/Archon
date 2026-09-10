/** Shared by every CSV export action. Not `"use server"` — a Server Actions
 * file may only export async functions, and this one is deliberately sync. */
export function toCsv(headerRow: string[], rows: (string | number | null)[][]): string {
  const escape = (cell: string | number | null) =>
    `"${(cell ?? "").toString().replace(/"/g, '""')}"`;
  return [headerRow.map(escape).join(","), ...rows.map((r) => r.map(escape).join(","))].join("\r\n");
}
