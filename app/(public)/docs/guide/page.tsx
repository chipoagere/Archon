import type { Metadata } from "next";
import Link from "next/link";
import { DocsPage } from "../docs-shell";
import { LegalCallout } from "@/src/components/legal/legal-shell";

export const metadata: Metadata = {
  title: "The lab workflow",
  description: "How projects, the electronic lab notebook, samples, protocols and compliance fit together in Archon.",
};

export default function GuidePage() {
  return (
    <DocsPage
      title="The lab workflow"
      lede="Everything in Archon is organized under a project. This page walks through each module in the order most labs actually touch them."
    >
      <h2 id="projects">Projects</h2>
      <p>
        A project is the container for a piece of work — a study, an assay validation, a grant.
        Notebook entries, samples and protocol executions all belong to one. Who can see a project
        depends on your role: laboratory-wide staff (owner, admin, member) see every project by
        default, while a <strong>collaborator</strong> — someone added to a specific study only — sees
        just the projects they were invited into.
      </p>

      <h2 id="eln">Electronic Lab Notebook</h2>
      <p>
        The ELN is organized as folders and entries, with a rich-text editor for entries. Two things
        are worth knowing before you start writing:
      </p>
      <ul>
        <li>
          <strong>Entries autosave as drafts.</strong> A draft stays fully editable — retitle it, move
          it, rewrite it — for as long as you need.
        </li>
        <li>
          <strong>Finalizing is one-way.</strong> When an entry is complete, finalizing it captures an
          electronic signature (your password, re-entered) and locks the content. A finalized entry
          cannot be edited or returned to draft — corrections after that point are made as a new,
          separate amendment, so the original stays visible. This is deliberate: it is the same
          behaviour ALCOA+ and 21 CFR Part 11 expect from a paper notebook, and it is what makes the
          audit trail mean something.
        </li>
      </ul>
      <p>
        Every create, edit and finalization is written to a per-organization, tamper-evident hash
        chain — each entry cryptographically links to the one before it, so an alteration made even
        with direct database access is detectable. This runs on every tier, including the free one;
        it is not a paid feature.
      </p>

      <h2 id="samples">Samples</h2>
      <p>
        The sample pipeline tracks a physical or digital sample through a configurable set of stages
        — intake, processing, QC, storage, whatever your workflow needs. Each stage can require its
        own data capture, and stage transitions can be gated on that data being complete. Samples
        support bulk import from CSV/Excel and keep a full chain-of-custody history.
      </p>

      <h2 id="protocols">Protocols</h2>
      <p>
        Protocols are reusable procedure templates — a SOP turned into something executable. Running
        a protocol against a sample creates a tracked execution: each step is recorded as it&rsquo;s
        completed, and built-in calculators handle dilutions and master-mix scaling so the numbers in
        the record match what was actually pipetted.
      </p>

      <h2 id="compliance">Quality &amp; accreditation</h2>
      <p>
        Archon assesses your laboratory against several frameworks — ISO/IEC 17025, 21 CFR Part 11,
        WHO/OECD GLP, ALCOA+ and others, depending on your licence tier — and the readiness score is{" "}
        <strong>derived from your live data</strong>, not a checklist someone fills in once. Whether
        instruments are actually in calibration, whether analysts hold current authorizations, whether
        the audit trail actually verifies: the dashboard reads the real records to answer each of
        those, and requirements that can only be attested by a person (rather than measured) are
        excluded from the score until someone attests them, so the percentage means something.
      </p>
      <p>
        When an assessor arrives, <strong>evidence packs</strong> generate a complete, dated,
        hash-sealed document in one click — covering integrity, competency, calibration, controlled
        documents, nonconformities and clause-by-clause evidence.
      </p>

      <LegalCallout>
        <p>
          Connecting Archon to other systems your lab already runs — a LIMS, an SSO server, an
          instrument — lets the same compliance sweep check them too. See{" "}
          <Link href="/docs/api">the API reference</Link> for the write-side integration, or ask your
          administrator about Compliance &rarr; Connected Systems for the read-only monitoring side.
        </p>
      </LegalCallout>

      <h2 id="roles">Roles, briefly</h2>
      <p>
        Laboratory standing (<code>owner</code> / <code>admin</code> / <code>member</code> /{" "}
        <code>collaborator</code>) controls what you can see and do across the lab. A collaborator
        belongs only through the specific study they were invited to — no visibility into stock,
        settings, the audit trail, or other studies. Within a study you separately hold a research
        role (<code>lead</code> / <code>contributor</code> / <code>viewer</code>); a lead can invite
        others into that one study by email.
      </p>
    </DocsPage>
  );
}
