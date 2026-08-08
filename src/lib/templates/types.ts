/**
 * Standardized document template library — shared types.
 *
 * Templates are declared as data, never as pre-serialized editor JSON. The
 * Lexical representation is derived at the moment a document is created
 * (see `to-lexical.ts`), so upgrading the editor's node format is a change in
 * one file rather than a migration across the whole catalog.
 */

export type TemplateCategory =
  | "Compliance & Quality"
  | "Protocols"
  | "Procedures (SOP)"
  | "Validation & Qualification"
  | "Reports & Records";

export const TEMPLATE_CATEGORIES: TemplateCategory[] = [
  "Compliance & Quality",
  "Protocols",
  "Procedures (SOP)",
  "Validation & Qualification",
  "Reports & Records",
];

/**
 * One block of a template.
 *
 * `fields` render as labelled fill-in lines — the parts a scientist completes.
 * `bullets` render as a list — guidance or enumerated steps.
 * `note` renders as a blockquote, used for regulatory citations and warnings.
 */
export interface TemplateSection {
  heading: string;
  intro?: string;
  fields?: string[];
  bullets?: string[];
  numbered?: boolean;
  note?: string;
}

export interface LibraryTemplate {
  /** Stable identifier — referenced by created documents, never reused. */
  id: string;
  title: string;
  description: string;
  category: TemplateCategory;
  /** The standard this form is modelled on, e.g. "ISO/IEC 17025:2017". */
  framework?: string;
  /** The clause or section of that standard the form satisfies. */
  clause?: string;
  tags: string[];
  sections: TemplateSection[];
}

/** Free-text haystack for a template — every searchable field, lowercased. */
export function templateHaystack(t: LibraryTemplate): string {
  return [
    t.title,
    t.description,
    t.category,
    t.framework ?? "",
    t.clause ?? "",
    t.tags.join(" "),
    t.sections.map((s) => s.heading).join(" "),
  ]
    .join(" ")
    .toLowerCase();
}
