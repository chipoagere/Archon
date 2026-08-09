import type { Metadata } from "next";
import Link from "next/link";
import { COMPANY, LEGAL_DOCUMENTS, show, mailto } from "@/src/lib/legal/company";
import { LegalDraftNotice } from "@/src/components/legal/legal-shell";

export const metadata: Metadata = {
  title: "Legal",
  description: `The terms, policies and agreements governing ${COMPANY.product}.`,
};

export default function LegalIndexPage() {
  return (
    <div className="mx-auto w-full max-w-[46rem] px-6 py-14">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {COMPANY.name}
      </p>
      <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Legal</h1>
      <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
        The terms, policies and agreements that govern {COMPANY.product}. They are written to be
        read, and the summaries below are accurate — you should not have to open a document to find
        out whether it concerns you.
      </p>

      <LegalDraftNotice />

      <ul className="mt-10 divide-y border-y">
        {LEGAL_DOCUMENTS.map((doc) => (
          <li key={doc.slug}>
            <Link href={`/legal/${doc.slug}`} className="group block py-5">
              <p className="font-medium group-hover:underline">{doc.title}</p>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{doc.summary}</p>
            </Link>
          </li>
        ))}
      </ul>

      <section className="mt-12">
        <h2 className="text-xl font-semibold tracking-tight">Contacting us</h2>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
          <ContactRow label="Contracts and licensing" fact={COMPANY.email.legal} />
          <ContactRow label="Data protection" fact={COMPANY.email.privacy} />
          <ContactRow label="Security disclosure" fact={COMPANY.email.security} />
          <ContactRow label="Support" fact={COMPANY.email.support} />
        </dl>

        <div className="mt-6 rounded-lg border bg-muted/30 p-4 text-sm">
          <p className="font-medium">{COMPANY.registeredName.value ?? COMPANY.name}</p>
          <p className="mt-1 text-muted-foreground">
            {show(COMPANY.registeredAddress)}
            <br />
            Registered in {COMPANY.jurisdiction}
            {COMPANY.registrationNumber.value
              ? `, number ${COMPANY.registrationNumber.value}`
              : ""}
          </p>
        </div>
      </section>
    </div>
  );
}

function ContactRow({
  label,
  fact,
}: {
  label: string;
  fact: (typeof COMPANY.email)[keyof typeof COMPANY.email];
}) {
  const href = mailto(fact);
  return (
    <div>
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 font-medium">
        {href ? (
          <a href={href} className="underline underline-offset-4">
            {fact.value}
          </a>
        ) : (
          <span className="text-muted-foreground">{show(fact)}</span>
        )}
      </dd>
    </div>
  );
}
