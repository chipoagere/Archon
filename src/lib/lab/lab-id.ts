/**
 * The lab ID template engine.
 *
 * A laboratory's sample numbering is institutional: it appears on the request
 * form, the specimen tube, the day book and the report, and it is often
 * mandated by a hospital's own conventions. So the format is a template the
 * administrator writes, not a format Archon chose.
 *
 * Pure functions only — the counter allocation that makes an ID unique lives in
 * `src/lib/actions/lab-id-templates.ts`, because it must touch the database.
 * Keeping rendering pure is what lets the admin page preview an ID without
 * burning an accession number, which it would otherwise do every keystroke.
 */

import type { AccessionReset, LabIdTemplate } from "@/src/lib/db/schema";

export type LabIdToken = {
  token: string;
  /** What it resolves to, for the token list in the builder. */
  resolves: string;
  example: string;
};

/** Exactly the tokens in the specification. Anything else is literal text. */
export const LAB_ID_TOKENS: LabIdToken[] = [
  { token: "{LabName}", resolves: "Short name of the laboratory", example: "AUCL" },
  { token: "{SampleType}", resolves: "Abbreviation of the sample type", example: "BLD" },
  {
    token: "{Date}",
    resolves: "Date of registration, in the chosen date format",
    example: "20261014",
  },
  { token: "{Year}", resolves: "Four-digit year", example: "2026" },
  {
    token: "{Accession}",
    resolves: "Auto-incrementing number, zero-padded",
    example: "00042",
  },
  { token: "{Custom}", resolves: "A fixed string the admin types", example: "PATH" },
];

export const DATE_FORMATS = ["YYYYMMDD", "DDMMYY", "YYYY-MM-DD", "DDMMYYYY"] as const;
export type LabIdDateFormat = (typeof DATE_FORMATS)[number];

const TOKEN_PATTERN = /\{(LabName|SampleType|Date|Year|Accession|Custom)\}/g;

/** The token names a pattern uses, in order of first appearance. */
export function tokensUsed(pattern: string): string[] {
  const found: string[] = [];
  for (const match of pattern.matchAll(TOKEN_PATTERN)) {
    if (!found.includes(match[1])) found.push(match[1]);
  }
  return found;
}

/**
 * Anything that looks like a token but is not one of the six.
 *
 * Reported rather than silently passed through: `{SampleTpe}` printed verbatim
 * on a thousand tubes is a worse outcome than refusing to save the template.
 */
export function unknownTokens(pattern: string): string[] {
  const all = pattern.match(/\{[^}]*\}/g) ?? [];
  const known = new Set(LAB_ID_TOKENS.map((t) => t.token));
  return all.filter((t) => !known.has(t));
}

export function formatIdDate(date: Date, format: string): string {
  const yyyy = String(date.getFullYear());
  const yy = yyyy.slice(2);
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  switch (format) {
    case "DDMMYY":
      return `${dd}${mm}${yy}`;
    case "DDMMYYYY":
      return `${dd}${mm}${yyyy}`;
    case "YYYY-MM-DD":
      return `${yyyy}-${mm}-${dd}`;
    case "YYYYMMDD":
    default:
      return `${yyyy}${mm}${dd}`;
  }
}

/**
 * Which counter a template draws from right now.
 *
 * The period is part of the key rather than a column that gets reset, so
 * "reset daily" needs no scheduled job and no night-time race: a new day is
 * simply a key that does not exist yet, and the first allocation creates it
 * at 1.
 */
export function accessionPeriodKey(reset: AccessionReset, date: Date): string {
  const yyyy = String(date.getFullYear());
  const mm = String(date.getMonth() + 1).padStart(2, "0");
  const dd = String(date.getDate()).padStart(2, "0");
  switch (reset) {
    case "DAILY":
      return `${yyyy}-${mm}-${dd}`;
    case "MONTHLY":
      return `${yyyy}-${mm}`;
    case "YEARLY":
      return yyyy;
    case "NEVER":
    default:
      return "";
  }
}

export function counterScopeKey(
  templateId: string,
  reset: AccessionReset,
  date: Date,
): string {
  return `${templateId}:${accessionPeriodKey(reset, date)}`;
}

/** Just the parts of a template this module needs — so a draft can be previewed. */
export type LabIdTemplateLike = Pick<
  LabIdTemplate,
  "pattern" | "labShortName" | "customText" | "dateFormat" | "accessionDigits"
>;

export type RenderLabIdInput = {
  template: LabIdTemplateLike;
  /** The sample type's abbreviation — resolves `{SampleType}`. */
  sampleTypeAbbreviation?: string | null;
  accession: number;
  at?: Date;
};

/**
 * Fill a template. Every token is resolved or replaced with an empty string;
 * the result is then tidied so a missing value cannot leave a doubled or
 * trailing separator behind (`AUCL__20261014` is not an ID anybody typed).
 */
export function renderLabId({
  template,
  sampleTypeAbbreviation,
  accession,
  at = new Date(),
}: RenderLabIdInput): string {
  const digits = Math.max(1, Math.min(12, template.accessionDigits));

  const raw = template.pattern.replace(TOKEN_PATTERN, (_whole, name: string) => {
    switch (name) {
      case "LabName":
        return template.labShortName?.trim() ?? "";
      case "SampleType":
        return sampleTypeAbbreviation?.trim() ?? "";
      case "Date":
        return formatIdDate(at, template.dateFormat);
      case "Year":
        return String(at.getFullYear());
      case "Accession":
        return String(accession).padStart(digits, "0");
      case "Custom":
        return template.customText?.trim() ?? "";
      default:
        return "";
    }
  });

  return tidySeparators(raw);
}

/** Collapse separators left stranded by an empty token, and trim the ends. */
function tidySeparators(value: string): string {
  return value
    .replace(/([_\-./])\1+/g, "$1")
    .replace(/^[_\-./]+/, "")
    .replace(/[_\-./]+$/, "")
    .trim();
}

/**
 * What the next ID would look like, for the admin to check before saving.
 *
 * Takes an illustrative accession rather than reading the live counter: a
 * preview must not consume a number, and an administrator comparing two
 * candidate templates should see the same accession in both so the difference
 * they are judging is the format.
 */
export function previewLabId(
  template: LabIdTemplateLike,
  sampleTypeAbbreviation = "BLD",
  accession = 42,
): string {
  return renderLabId({ template, sampleTypeAbbreviation, accession });
}

export type TemplateProblem = { field: "pattern" | "labShortName" | "customText"; message: string };

/**
 * Everything wrong with a template, for the builder to show inline.
 *
 * `{Accession}` is required and that is deliberate: it is the only token whose
 * value is guaranteed to differ between two samples registered in the same
 * second, so a pattern without it is a pattern that will issue duplicates.
 */
export function validateTemplate(template: LabIdTemplateLike): TemplateProblem[] {
  const problems: TemplateProblem[] = [];
  const pattern = template.pattern.trim();

  if (!pattern) {
    problems.push({ field: "pattern", message: "A template cannot be empty." });
    return problems;
  }

  const unknown = unknownTokens(pattern);
  if (unknown.length) {
    problems.push({
      field: "pattern",
      message: `Not a recognised token: ${unknown.join(", ")}. Use the token list below.`,
    });
  }

  const used = tokensUsed(pattern);

  if (!used.includes("Accession")) {
    problems.push({
      field: "pattern",
      message:
        "Include {Accession}. It is the only token that is guaranteed to differ between two samples registered at the same moment.",
    });
  }

  if (used.includes("LabName") && !template.labShortName?.trim()) {
    problems.push({
      field: "labShortName",
      message: "The template uses {LabName}, so give the laboratory a short name.",
    });
  }

  if (used.includes("Custom") && !template.customText?.trim()) {
    problems.push({
      field: "customText",
      message: "The template uses {Custom}, so give the fixed text it stands for.",
    });
  }

  if (template.accessionDigits < 1 || template.accessionDigits > 12) {
    problems.push({
      field: "pattern",
      message: "The accession must be between 1 and 12 digits.",
    });
  }

  return problems;
}

/** The highest accession a given digit count can express, for the admin's benefit. */
export function accessionCapacity(digits: number): number {
  return 10 ** Math.max(1, Math.min(12, digits)) - 1;
}
