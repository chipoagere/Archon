import type { Metadata } from "next";
import Link from "next/link";
import { DocsPage } from "./docs-shell";
import { LegalCallout } from "@/src/components/legal/legal-shell";

export const metadata: Metadata = {
  title: "Getting started",
  description: "How to sign in to Archon, find your organization, and where to go next.",
};

export default function DocsIndexPage() {
  return (
    <DocsPage
      title="Getting started"
      lede="Archon is the data-integrity and accreditation system for laboratories that cannot use the cloud — a self-hosted electronic lab notebook with a tamper-evident audit trail underneath everything."
    >
      <LegalCallout>
        <p>
          If your laboratory already runs Archon, your administrator will have given you a URL —
          something like <code>https://archon.yourlab.org</code>. Open it and sign in, or accept the
          invitation email if you were invited to a specific study. There is nothing to install to use
          Archon in a browser; the <Link href="/docs/desktop">desktop app</Link> is optional.
        </p>
      </LegalCallout>

      <h2 id="whats-here">What&rsquo;s in these docs</h2>
      <ul>
        <li>
          <strong><Link href="/docs/guide">The lab workflow</Link></strong> — how projects, the
          electronic lab notebook, samples, protocols and compliance fit together.
        </li>
        <li>
          <strong><Link href="/docs/desktop">Desktop app</Link></strong> — installing Archon as a
          native app on Windows, macOS or Linux, and what offline mode does and doesn&rsquo;t do.
        </li>
        <li>
          <strong><Link href="/docs/api">API reference</Link></strong> and{" "}
          <strong><Link href="/docs/webhooks">webhooks</Link></strong> — connecting instruments,
          scripts and other lab systems to Archon.
        </li>
        <li>
          <strong><Link href="/docs/faq">FAQ</Link></strong> and{" "}
          <strong><Link href="/docs/support">Support</Link></strong> — common questions, and how to
          reach us.
        </li>
      </ul>

      <h2 id="first-steps">First steps in a new organization</h2>
      <ol>
        <li>
          <strong>Sign in</strong> at your deployment&rsquo;s URL, or follow an invitation link sent
          by your lab administrator.
        </li>
        <li>
          <strong>Pick a project</strong> from the sidebar, or ask an owner/admin to create one — the
          electronic lab notebook, samples and protocols are all organized under projects.
        </li>
        <li>
          <strong>Open the ELN</strong> and create your first notebook entry. Entries stay editable as
          drafts; finalizing one is a deliberate, one-way action that captures an electronic signature
          — see <Link href="/docs/guide#eln">the lab workflow</Link>.
        </li>
        <li>
          <strong>Check Settings &rarr; Members</strong> if you&rsquo;re an owner or admin, to invite
          the rest of your team and set roles.
        </li>
      </ol>

      <h2 id="self-hosted">This is a self-hosted deployment</h2>
      <p>
        Unlike a cloud ELN, your laboratory&rsquo;s Archon instance runs on infrastructure your
        organization controls — by default, nothing leaves the server it runs on. That has one
        practical consequence worth knowing up front: <strong>there is no central Archon login</strong>.
        Every deployment has its own URL and its own accounts. If you work with more than one
        laboratory, you may need more than one URL bookmarked.
      </p>
    </DocsPage>
  );
}
