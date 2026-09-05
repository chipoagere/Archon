/**
 * Who we are, in one place.
 *
 * Every legal page, footer and contact link reads from this file rather than
 * hard-coding the entity. There are two reasons for that, and the second is the
 * important one:
 *
 *  1. A company detail that appears in six documents gets changed in four.
 *  2. Some of these facts are not knowable from the code — a registration
 *     number, a registered office, the address a data-protection request must
 *     be sent to. Publishing a legal document with an invented company number
 *     is worse than publishing one with a visible gap, because a reader cannot
 *     tell the invention from the fact. So the unknowns are `null`, they render
 *     as an obvious placeholder, and `LEGAL_PLACEHOLDERS` reports exactly which
 *     ones are still outstanding.
 *
 * Fill in the nulls below, and the placeholder banner disappears on its own.
 */

/** Rendered in place of a fact that has not been supplied yet. */
export const PLACEHOLDER = "[TO BE COMPLETED]";

export interface CompanyFact {
  /** The value, or null if it still needs to be supplied. */
  value: string | null;
  /** Shown in the outstanding-items list when the value is null. */
  label: string;
}

function fact(label: string, value: string | null): CompanyFact {
  return { label, value };
}

export const COMPANY = {
  /**
   * The trading name. Confirmed.
   *
   * If Quorin is incorporated, the full registered name (including the
   * "(Private) Limited" or equivalent suffix) belongs in `registeredName`
   * below — contracts are made with the registered entity, not the brand.
   */
  name: "Quorin Technologies",
  shortName: "Quorin",
  product: "Archon",

  /** Full registered name including legal suffix, e.g. "… (Private) Limited". */
  registeredName: fact("Full registered company name", null),
  registrationNumber: fact("Company registration number", null),
  registeredAddress: fact("Registered office address", null),

  /**
   * Governing law. Set to Zimbabwe on the basis that Quorin operates from
   * there; change it if the contracting entity is incorporated elsewhere.
   */
  jurisdiction: "Zimbabwe",
  courts: "the courts of Zimbabwe",

  /** First publication date of this set of documents. */
  effectiveDate: "9 August 2026",
  lastUpdated: "9 August 2026",

  /**
   * Contact addresses. One domain, several mailboxes — a privacy request and a
   * support ticket should not land in the same inbox, because one of them has a
   * statutory response deadline.
   */
  /**
   * Contact addresses.
   *
   * All six currently point at one mailbox, which is honest for a company of
   * this size — a separate address that nobody monitors is worse than a shared
   * one that somebody reads. Split them when there is a person behind each.
   *
   * Replace with addresses on Quorin's own domain when there is one: an invoice
   * for $3,000 from a free-mail address is a harder sell to a procurement
   * officer than the same invoice from a company domain.
   */
  email: {
    general: fact("General contact email", "quorinstartup@proton.me"),
    legal: fact("Legal / contracts email", "quorinstartup@proton.me"),
    privacy: fact("Data protection email", "quorinstartup@proton.me"),
    security: fact("Security disclosure email", "quorinstartup@proton.me"),
    support: fact("Support email", "quorinstartup@proton.me"),
    sales: fact("Sales / quotations email", "quorinstartup@proton.me"),
  },
} as const;

/** Render a fact, falling back to a visible placeholder. */
export function show(f: CompanyFact): string {
  return f.value ?? PLACEHOLDER;
}

/** Render an email as a mailto link target, or null when not yet supplied. */
export function mailto(f: CompanyFact): string | null {
  return f.value ? `mailto:${f.value}` : null;
}

/**
 * Everything still missing, for the banner at the top of each legal page.
 *
 * Deliberately computed rather than maintained by hand: a document that quietly
 * stops warning about a gap it still has is the failure mode worth designing
 * out.
 */
export const LEGAL_PLACEHOLDERS: readonly string[] = [
  COMPANY.registeredName,
  COMPANY.registrationNumber,
  COMPANY.registeredAddress,
  ...Object.values(COMPANY.email),
]
  .filter((f) => f.value === null)
  .map((f) => f.label);

export const HAS_PLACEHOLDERS = LEGAL_PLACEHOLDERS.length > 0;

/**
 * The legal documents, in the order they are listed.
 *
 * `summary` is shown on the index and in search results. It is written to be
 * read by somebody deciding whether they need to open the document, which is
 * the only reason anybody reads a legal index.
 */
export const LEGAL_DOCUMENTS = [
  {
    slug: "terms",
    title: "Terms of Service",
    summary:
      "The terms on which Archon is licensed to you, what Quorin supplies, and what remains your responsibility as the operator of your own deployment.",
  },
  {
    slug: "privacy",
    title: "Privacy Policy",
    summary:
      "What personal data Quorin holds about you — which, for a self-hosted deployment, is far less than you might expect, because your laboratory records never reach us.",
  },
  {
    slug: "dpa",
    title: "Data Processing Agreement",
    summary:
      "The controller/processor terms for customers who need one on file for their own compliance, including the position that Quorin is normally neither.",
  },
  {
    slug: "acceptable-use",
    title: "Acceptable Use Policy",
    summary:
      "The small number of things you may not do with Archon, principally around licence circumvention and misrepresenting compliance status.",
  },
  {
    slug: "cookies",
    title: "Cookie Notice",
    summary:
      "The cookies Archon sets. There are no advertising or analytics cookies, and no third-party trackers.",
  },
  {
    slug: "security",
    title: "Security Statement",
    summary:
      "How Archon protects records — the audit hash chain, electronic signatures, encryption and access control — and how to report a vulnerability.",
  },
] as const;

export type LegalSlug = (typeof LEGAL_DOCUMENTS)[number]["slug"];
