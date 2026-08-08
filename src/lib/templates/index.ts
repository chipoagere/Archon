/**
 * The standardized document template library.
 *
 * These forms are modelled on the standards a laboratory is assessed against
 * — the wording is Archon's own, not a reproduction of any standard's
 * copyrighted text. Adding a template is a data change: append it to the
 * relevant catalog file and it appears in the gallery, in search, and in the
 * category counts with no other edit.
 */

import { COMPLIANCE_TEMPLATES } from "./catalog/compliance";
import { PROTOCOL_TEMPLATES } from "./catalog/protocols";
import { PROCEDURE_TEMPLATES } from "./catalog/procedures";
import { VALIDATION_TEMPLATES } from "./catalog/validation";
import { REPORT_TEMPLATES } from "./catalog/reports";
import { templateHaystack, type LibraryTemplate, type TemplateCategory } from "./types";

export * from "./types";
export { templateToEditorState, blankEditorState } from "./to-lexical";

export const TEMPLATE_LIBRARY: LibraryTemplate[] = [
  ...COMPLIANCE_TEMPLATES,
  ...PROTOCOL_TEMPLATES,
  ...PROCEDURE_TEMPLATES,
  ...VALIDATION_TEMPLATES,
  ...REPORT_TEMPLATES,
];

const BY_ID = new Map(TEMPLATE_LIBRARY.map((t) => [t.id, t]));

export function getLibraryTemplate(id: string): LibraryTemplate | undefined {
  return BY_ID.get(id);
}

/** Every framework named in the library, for the gallery's filter row. */
export function listFrameworks(): string[] {
  const set = new Set<string>();
  for (const t of TEMPLATE_LIBRARY) if (t.framework) set.add(t.framework);
  return [...set].sort();
}

export function countByCategory(): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const t of TEMPLATE_LIBRARY) counts[t.category] = (counts[t.category] ?? 0) + 1;
  return counts;
}

/**
 * Rank templates against a free-text query.
 *
 * Scored rather than filtered: a title hit should outrank a body hit, or
 * searching "audit" buries the audit report under every template that merely
 * mentions auditors. Returns everything when the query is empty so the caller
 * can use one code path for browsing and searching.
 */
export function searchTemplates(
  query: string,
  opts: { category?: TemplateCategory | "All"; framework?: string } = {},
): LibraryTemplate[] {
  const { category = "All", framework } = opts;

  let pool = TEMPLATE_LIBRARY;
  if (category !== "All") pool = pool.filter((t) => t.category === category);
  if (framework) pool = pool.filter((t) => t.framework === framework);

  const q = query.trim().toLowerCase();
  if (!q) return pool;

  const terms = q.split(/\s+/).filter(Boolean);

  const scored = pool
    .map((t) => {
      const title = t.title.toLowerCase();
      const tags = t.tags.join(" ").toLowerCase();
      const haystack = templateHaystack(t);

      let score = 0;
      for (const term of terms) {
        // Every term must appear somewhere, or the template is not a match.
        if (!haystack.includes(term)) return { t, score: -1 };
        if (title.startsWith(term)) score += 12;
        else if (title.includes(term)) score += 8;
        if (tags.includes(term)) score += 4;
        if ((t.framework ?? "").toLowerCase().includes(term)) score += 3;
        score += 1;
      }
      return { t, score };
    })
    .filter((r) => r.score >= 0);

  scored.sort((a, b) => b.score - a.score || a.t.title.localeCompare(b.t.title));
  return scored.map((r) => r.t);
}
