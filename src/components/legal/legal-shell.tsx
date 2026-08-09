import Link from "next/link";
import { IconAlertTriangle } from "@tabler/icons-react";
import {
  COMPANY,
  HAS_PLACEHOLDERS,
  LEGAL_PLACEHOLDERS,
  LEGAL_DOCUMENTS,
  PLACEHOLDER,
  type CompanyFact,
} from "@/src/lib/legal/company";

/**
 * The banner that admits what is still missing.
 *
 * Shown until every fact in `COMPANY` is filled in. It is deliberately loud and
 * deliberately not dismissible: a legal page with an unfilled company number is
 * a draft, and a draft that looks finished is the thing that gets relied on.
 */
export function LegalDraftNotice() {
  if (!HAS_PLACEHOLDERS) return null;

  return (
    <div className="not-prose my-8 rounded-lg border-2 border-amber-500/40 bg-amber-500/[0.06] p-5">
      <div className="flex items-start gap-3">
        <IconAlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-500" />
        <div className="min-w-0">
          <p className="text-sm font-semibold">
            Draft — not yet in force
          </p>
          <p className="mt-1 text-sm text-muted-foreground">
            This document is missing details that only {COMPANY.name} can supply, and it has not
            been reviewed by a qualified lawyer in {COMPANY.jurisdiction}. Do not rely on it, and do
            not present it to a customer, until both are done.
          </p>
          <p className="mt-3 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Outstanding
          </p>
          <ul className="mt-1.5 grid gap-x-6 gap-y-0.5 text-sm text-muted-foreground sm:grid-cols-2">
            {LEGAL_PLACEHOLDERS.map((item) => (
              <li key={item}>&middot; {item}</li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-muted-foreground">
            Edit <code className="font-mono">src/lib/legal/company.ts</code>. This banner disappears
            by itself once nothing is outstanding.
          </p>
        </div>
      </div>
    </div>
  );
}

/**
 * Chrome shared by every legal document: title, dates, the draft notice, and
 * prose styling.
 *
 * Typography is set here rather than per page so the six documents cannot drift
 * apart, and so that the reading measure stays near 70 characters — these are
 * long documents and a full-width line of legal text does not get read.
 */
export function LegalPage({
  title,
  lede,
  children,
}: {
  title: string;
  lede: string;
  children: React.ReactNode;
}) {
  return (
    <article className="mx-auto w-full max-w-[46rem] px-6 py-14">
      <nav className="mb-8 text-sm">
        <Link href="/legal" className="text-muted-foreground hover:text-foreground">
          &larr; All legal documents
        </Link>
      </nav>

      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {COMPANY.name} &middot; {COMPANY.product}
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted-foreground">{lede}</p>

      <dl className="mt-6 flex flex-wrap gap-x-8 gap-y-1 border-y py-3 text-sm">
        <div className="flex gap-2">
          <dt className="text-muted-foreground">Effective</dt>
          <dd className="font-medium">{COMPANY.effectiveDate}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="text-muted-foreground">Last updated</dt>
          <dd className="font-medium">{COMPANY.lastUpdated}</dd>
        </div>
      </dl>

      <LegalDraftNotice />

      <div
        className="
          mt-8 space-y-5 text-[0.95rem] leading-7
          [&_h2]:mt-11 [&_h2]:scroll-mt-24 [&_h2]:text-xl [&_h2]:font-semibold [&_h2]:tracking-tight
          [&_h3]:mt-8 [&_h3]:text-base [&_h3]:font-semibold
          [&_p]:text-muted-foreground
          [&_li]:text-muted-foreground
          [&_ul]:ml-5 [&_ul]:list-disc [&_ul]:space-y-1.5
          [&_ol]:ml-5 [&_ol]:list-decimal [&_ol]:space-y-1.5
          [&_strong]:font-semibold [&_strong]:text-foreground
          [&_a]:underline [&_a]:underline-offset-4 hover:[&_a]:text-foreground
          [&_table]:w-full [&_table]:text-sm
          [&_th]:border-b [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold
          [&_td]:border-b [&_td]:py-2 [&_td]:align-top [&_td]:text-muted-foreground
        "
      >
        {children}
      </div>

      <RelatedDocuments current={title} />
    </article>
  );
}

/**
 * An email address that may not exist yet.
 *
 * Renders a mailto link when the address is known and the visible placeholder
 * when it is not, so a document never silently drops a contact route the reader
 * is being told to use.
 */
export function LegalEmail({ fact }: { fact: CompanyFact }) {
  if (!fact.value) {
    return <span className="text-muted-foreground">{PLACEHOLDER}</span>;
  }
  return <a href={`mailto:${fact.value}`}>{fact.value}</a>;
}

/** A callout for the one or two statements in a document that actually matter. */
export function LegalCallout({ children }: { children: React.ReactNode }) {
  return (
    <div className="not-prose rounded-lg border-l-2 border-l-primary bg-muted/40 py-4 pl-5 pr-4 [&_p]:text-sm [&_p]:leading-relaxed [&_p:not(:first-child)]:mt-2">
      {children}
    </div>
  );
}

function RelatedDocuments({ current }: { current: string }) {
  const others = LEGAL_DOCUMENTS.filter((d) => d.title !== current);

  return (
    <nav className="mt-16 border-t pt-8">
      <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
        Other documents
      </p>
      <ul className="mt-3 grid gap-2 sm:grid-cols-2">
        {others.map((doc) => (
          <li key={doc.slug}>
            <Link
              href={`/legal/${doc.slug}`}
              className="text-sm underline underline-offset-4 hover:text-foreground"
            >
              {doc.title}
            </Link>
          </li>
        ))}
      </ul>
    </nav>
  );
}
