import type { Metadata } from "next";
import Link from "next/link";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { DocsPage } from "../docs-shell";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Common questions about self-hosting, licensing, the audit trail, and offline mode.",
};

const FAQS: { q: string; a: React.ReactNode }[] = [
  {
    q: "Where does our data live?",
    a: (
      <>
        On infrastructure your organization controls. By default, Archon makes no outbound network
        request at all — no telemetry, no analytics, no third-party CDN. The one optional exception
        is the AI assistant in <code>cloud</code> mode, which is off by default and, if enabled,
        clearly marked as a failed sovereignty control on the accreditation dashboard so it can never
        be silently on.
      </>
    ),
  },
  {
    q: "Does Archon work with no internet access at all?",
    a: (
      <>
        Yes, by design — this is who it&rsquo;s built for. Licence keys are verified with offline
        cryptography, never a server call. The application itself just needs to reach its own
        database; it doesn&rsquo;t need to reach the internet to function. See{" "}
        <Link href="/docs/desktop">the desktop app &amp; offline mode</Link> page for what stays
        available on a device with no connection at all.
      </>
    ),
  },
  {
    q: "What actually makes the audit trail \"tamper-evident\"?",
    a: (
      <>
        Every create, update and delete appends an entry to a per-organization SHA-256 hash chain —
        each entry carries the hash of the one before it. Altering or deleting a historical entry,
        even with direct database access, breaks every hash after it, and that break is detectable on
        demand. Appends are serialized by a database lock, so concurrent writes can&rsquo;t fork the
        chain. This runs on every tier, including the free one — it isn&rsquo;t a paid feature.
      </>
    ),
  },
  {
    q: "Can a finalized notebook entry be edited or deleted?",
    a: (
      <>
        No. Finalizing captures an electronic signature (password re-entry) and locks the content
        permanently — the update path refuses to write to a finalized entry regardless of who&rsquo;s
        asking. A correction after finalization is made as a new, separate amendment, so the original
        stays visible. This is deliberate: it&rsquo;s what ALCOA+ and 21&nbsp;CFR&nbsp;Part&nbsp;11
        expect, and weakening it would undermine the reason to trust the record at all.
      </>
    ),
  },
  {
    q: "What happens if our licence expires?",
    a: (
      <>
        Nothing is deleted and nobody is locked out. Archon gives a 14-day grace period past the
        stated expiry — enough to absorb a purchase order moving slowly through finance, not a free
        extension of the term — and after that the laboratory becomes read-only. Every record,
        signature and audit entry stays readable, searchable and exportable indefinitely, with no
        time limit; what stops is recording new work, along with the ability to{" "}
        <em>demonstrate</em> integrity to an assessor (readiness scoring, evidence packs, the API).
        Installing a licence resumes everything exactly where it was.
      </>
    ),
  },
  {
    q: "Is there a free tier?",
    a: (
      <>
        No. Every new laboratory gets 30 days of the top tier automatically — no card, nothing to
        enter, one per laboratory — and after that recording work requires a licence. What is free
        permanently is <em>reading</em>: a laboratory with no licence keeps every record,
        signature and audit entry it has written, readable, searchable and exportable, with no
        deletion and no time limit. We would rather charge for the product than run a free tier we
        cannot support, and rather be plain about it than discover it with you later.
      </>
    ),
  },
  {
    q: "How do I connect Archon to our LIMS, instruments, or other lab systems?",
    a: (
      <>
        Two directions, depending on what you need. To push data <em>into</em> Archon or pull it out
        programmatically, use the <Link href="/docs/api">REST API</Link> or subscribe to{" "}
        <Link href="/docs/webhooks">webhooks</Link>. To have Archon read a system&rsquo;s
        configuration for compliance checking — audit logging enabled, MFA enforced — connect it
        under Compliance &rarr; Connected Systems, which holds read-only credentials and checks
        outward on every sweep.
      </>
    ),
  },
  {
    q: "Do I need to install anything to use Archon?",
    a: (
      <>
        No — a browser is enough, and that continues to work exactly as before. The{" "}
        <Link href="/docs/desktop">desktop app</Link> is an optional native version of the same
        application, useful mainly for the offline capability it adds.
      </>
    ),
  },
  {
    q: "Who can see what inside a laboratory?",
    a: (
      <>
        Roles are per-organization, not global — your standing in one lab says nothing about another.
        Owners, admins and members see the whole laboratory by default; a collaborator sees only the
        specific studies they were invited into. See{" "}
        <Link href="/docs/guide#roles">roles, briefly</Link> in the workflow guide.
      </>
    ),
  },
];

export default function FaqPage() {
  return (
    <DocsPage title="FAQ" lede="The questions that come up most, answered plainly.">
      <Accordion type="single" collapsible className="not-prose">
        {FAQS.map((item, i) => (
          <AccordionItem key={i} value={`item-${i}`}>
            <AccordionTrigger className="text-left text-sm font-medium">{item.q}</AccordionTrigger>
            <AccordionContent className="text-sm leading-relaxed text-muted-foreground">
              {item.a}
            </AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </DocsPage>
  );
}
