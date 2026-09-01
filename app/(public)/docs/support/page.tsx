import type { Metadata } from "next";
import Link from "next/link";
import { DocsPage } from "../docs-shell";
import { LegalCallout, LegalEmail } from "@/src/components/legal/legal-shell";
import { COMPANY } from "@/src/lib/legal/company";

export const metadata: Metadata = {
  title: "Support",
  description: "How to reach Quorin Technologies for help with Archon.",
};

export default function SupportPage() {
  return (
    <DocsPage
      title="Support"
      lede={`${COMPANY.name} builds and supports Archon. Here's how to reach us, and what to include so the first reply is useful.`}
    >
      <h2 id="channels">Support channels</h2>
      <table>
        <thead><tr><th>Need</th><th>Channel</th></tr></thead>
        <tbody>
          <tr>
            <td>General support — bugs, questions, help using Archon</td>
            <td><LegalEmail fact={COMPANY.email.support} /></td>
          </tr>
          <tr>
            <td>Sales &amp; quotations — new deployments, pricing, the pilot programme</td>
            <td><LegalEmail fact={COMPANY.email.sales} /></td>
          </tr>
          <tr>
            <td>Security vulnerability disclosure</td>
            <td><LegalEmail fact={COMPANY.email.security} /></td>
          </tr>
          <tr>
            <td>Contracts &amp; legal</td>
            <td><LegalEmail fact={COMPANY.email.legal} /></td>
          </tr>
          <tr>
            <td>Data protection / privacy requests</td>
            <td><LegalEmail fact={COMPANY.email.privacy} /></td>
          </tr>
        </tbody>
      </table>

      <LegalCallout>
        <p>
          <strong>Named support</strong> — a direct contact and assessment-preparation help — is
          included on the Accredited tier. Everyone else reaches the same team through the addresses
          above; a named contact just means you already know who&rsquo;s replying.
        </p>
      </LegalCallout>

      <h2 id="before-you-write">Before you write in</h2>
      <p>
        Archon is self-hosted, so the same symptom can have a different cause on every deployment.
        Two things speed up almost every reply:
      </p>
      <ul>
        <li>
          <strong>Your deployment&rsquo;s <code>/api/health</code> output.</strong> Visit{" "}
          <code>https://your-deployment/api/health</code> in a browser while signed in as an admin
          and paste the JSON it returns — it reports exactly which configuration checks are passing,
          without exposing any secret.
        </li>
        <li>
          <strong>What you expected vs. what happened</strong>, and whether it&rsquo;s reproducible.
        </li>
        <li>
          <strong>Your Archon version</strong> (visible in Settings) and whether you&rsquo;re using
          the browser or the desktop app.
        </li>
      </ul>

      <h2 id="security">Reporting a vulnerability</h2>
      <p>
        Please report security issues privately to <LegalEmail fact={COMPANY.email.security} /> rather
        than a public issue tracker — see the{" "}
        <Link href="/legal/security">Security Statement</Link> for the full disclosure policy.
      </p>

      <h2 id="self-serve">Self-serve first</h2>
      <p>
        Most day-to-day questions are answered faster by these than by waiting on a reply:
      </p>
      <ul>
        <li><Link href="/docs/faq">The FAQ</Link> — licensing, offline mode, the audit trail, roles.</li>
        <li><Link href="/docs/guide">The lab workflow guide</Link> — how each module works.</li>
        <li><Link href="/docs/api">The API reference</Link> and <Link href="/docs/webhooks">webhooks</Link> — for integrations.</li>
      </ul>
    </DocsPage>
  );
}
