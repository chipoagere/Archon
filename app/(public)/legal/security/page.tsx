import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalCallout, LegalEmail } from "@/src/components/legal/legal-shell";
import { COMPANY } from "@/src/lib/legal/company";

export const metadata: Metadata = {
  title: "Security Statement",
  description: `How ${COMPANY.product} protects laboratory records, and how to report a vulnerability.`,
};

export default function SecurityPage() {
  return (
    <LegalPage
      title="Security Statement"
      lede="What Archon does to protect your records, what it deliberately leaves to you, and how to tell us about a vulnerability."
    >
      <h2 id="model">1. The security model in one paragraph</h2>
      <LegalCallout>
        <p>
          Archon is designed on the assumption that{" "}
          <strong>possession of an identifier is never authorisation</strong>. Every read of a
          record by its ID resolves which organisation owns it and verifies the caller&rsquo;s membership
          before returning anything, through a single authorisation chokepoint rather than a check
          repeated per feature. Every mutation writes an audit entry. Records are protected by a
          per-organisation hash chain, so an alteration cannot be made silently.
        </p>
      </LegalCallout>

      <h2 id="integrity">2. Record integrity</h2>
      <h3>Tamper-evident audit trail</h3>
      <p>
        Every create, update and delete appends an entry to a per-organisation SHA-256 hash chain,
        each entry carrying the hash of the one before it. Altering or removing a historical entry
        breaks every hash after it, which is detectable and cannot be repaired without the whole
        chain being visibly rewritten. Appends are serialised by a database advisory lock, so
        concurrent writes cannot produce a forked chain.
      </p>
      <p>
        <strong>This runs on every tier, permanently, and after a licence lapses.</strong> We do
        not sell a weaker guarantee about a laboratory&rsquo;s own data, and an audit trail with
        gaps in it where a licence expired would be worth less than none. What the paid tiers add
        is the ability to <em>verify and demonstrate</em> the chain to an assessor — not the
        protection itself.
      </p>

      <h3>Electronic signatures</h3>
      <p>
        Finalising a notebook entry captures an electronic signature with password
        re-authentication, binding the act to an individual at a moment in time. Finalisation is
        one-way: a finalised entry cannot be returned to draft, and the update path refuses to write
        to one. Corrections are made by amendment, which leaves the original visible — the ALCOA+
        expectation.
      </p>

      <h2 id="access">3. Access control</h2>
      <ul>
        <li>
          Roles are per organisation — owner, administrator, member — not global. A person&rsquo;s rights
          in one laboratory say nothing about their rights in another.
        </li>
        <li>
          Every query is scoped to the owning organisation. Cross-tenant reads are blocked at the
          data layer, and that is checked by an automated isolation suite run against a live
          database before release.
        </li>
        <li>
          Sessions are carried in <code>HttpOnly</code>, <code>SameSite</code> cookies signed with a
          deployment-specific secret. Archon refuses to start in production with a weak or
          placeholder secret rather than running insecurely.
        </li>
        <li>
          Server actions and API routes re-authorise on every call. Nothing relies on the UI having
          hidden a button.
        </li>
      </ul>

      <h2 id="data-protection">4. Data protection</h2>
      <ul>
        <li>
          <strong>Field-level encryption at rest</strong> using AES-256-GCM for sensitive fields,
          when an encryption key is configured.
        </li>
        <li>
          <strong>Strict Content Security Policy.</strong> <code>connect-src</code> permits the
          application&rsquo;s own origin only, so a compromised or malicious script in the browser cannot
          exfiltrate laboratory data to a third-party host. Scripts, fonts and images are likewise
          same-origin.
        </li>
        <li>
          <strong>No outbound telemetry.</strong> Archon makes no call to us. Licences verify
          offline against a bundled public key, so an air-gapped deployment is fully functional.
        </li>
        <li>
          <strong>Outbound webhooks are constrained</strong> by an optional host allowlist and, by
          default, refuse to target private network addresses — so an integration cannot be turned
          into a probe of your internal network.
        </li>
        <li>
          <strong>The AI assistant is off by default.</strong> Cloud mode is reported as a failed
          control on the accreditation dashboard, so it cannot be enabled without the quality
          manager seeing it.
        </li>
      </ul>

      <h2 id="your-responsibilities">5. What remains yours</h2>
      <p>
        Archon is self-hosted, so the perimeter around it is yours. We cannot do these for you, and
        an assessor will ask about them:
      </p>
      <ul>
        <li>Server and operating system hardening and patching.</li>
        <li>TLS termination and certificate management.</li>
        <li>Database access control, network isolation and encryption at rest at the volume level.</li>
        <li>
          <strong>Backups, and testing that they restore.</strong> We hold no copy of your data and
          cannot recover it.
        </li>
        <li>Physical security of the server.</li>
        <li>
          Assigning roles to the right people, and removing them when someone leaves. Archon
          enforces the roles; only you know who should hold them.
        </li>
      </ul>
      <p>
        Archon reports on several of these in its deployment readiness view, so gaps are visible
        before an assessment rather than during one.
      </p>

      <h2 id="development">6. How the software is built</h2>
      <ul>
        <li>
          Type and lint errors fail the build. A green build means the code compiles — this was not
          always true, and the change was made after a runtime crash that a suppressed type error
          had allowed to ship.
        </li>
        <li>
          Automated verification suites cover licence verification, cross-tenant isolation,
          entitlement enforcement, query scoping and audit chain behaviour, and are run before
          release.
        </li>
        <li>
          Licences are Ed25519-signed tokens, deliberately not JWTs — there is no caller-supplied
          algorithm field to negotiate, which removes an entire family of signature-bypass bugs.
        </li>
      </ul>

      <h2 id="disclosure">7. Reporting a vulnerability</h2>
      <LegalCallout>
        <p>
          Report to <LegalEmail fact={COMPANY.email.security} />. Please include enough detail to
          reproduce the issue. We aim to acknowledge within 2 business days and to give you an
          assessment and a remediation timeline within 10.
        </p>
      </LegalCallout>
      <p>
        We will not take legal action against anyone who reports in good faith, tests only against
        their own deployment, does not access, alter or destroy data belonging to others, and gives
        us a reasonable period to fix an issue before disclosing it publicly. We are happy to credit
        you when we publish the fix, unless you would rather we did not.
      </p>
      <p>
        Please do not test against deployments you do not operate, and please do not run
        denial-of-service or spam testing. See our{" "}
        <Link href="/legal/acceptable-use">Acceptable Use Policy</Link>.
      </p>

      <h2 id="incidents">8. If something goes wrong</h2>
      <p>
        Where we become aware of a vulnerability affecting deployments in the field, we will publish
        a fix and notify licensed customers by email at the address on their licence record, with
        enough information to judge their own exposure. Because we hold no customer data, a breach
        of our systems cannot expose your records — but it could expose the limited billing data
        described in our <Link href="/legal/privacy">Privacy Policy</Link>, and we would notify you
        of that within 72 hours.
      </p>
    </LegalPage>
  );
}
