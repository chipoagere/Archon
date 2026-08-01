import type { Metadata } from "next";
import Link from "next/link";
import { LegalPlaceholderNotice, LegalMeta } from "@/src/components/marketing/legal-notice";

export const metadata: Metadata = {
  title: "Data processing — Archon",
  description:
    "Why a self-hosted deployment usually needs no data processing agreement with us, and what to do if your procurement asks for one.",
};

export default function DpaPage() {
  return (
    <div className="mk-container mk-legal">
      <LegalMeta updated="1 August 2026" />
      <h1>Data processing</h1>
      <p className="mk-lede">
        Procurement will usually ask for a data processing agreement. For a self-hosted Archon
        deployment the honest answer is that there is almost nothing to process — and this page
        explains why, in terms you can hand to a reviewer.
      </p>

      <LegalPlaceholderNotice />

      <h2>1. The roles</h2>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Where it lives</th>
            <th>Controller</th>
            <th>Our role</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>All laboratory records — samples, notebooks, results, staff, attachments</td>
            <td>Your server, your database</td>
            <td>Your organisation</td>
            <td>
              <strong>None.</strong> We have no access.
            </td>
          </tr>
          <tr>
            <td>Enquiry and licence-holder contact details</td>
            <td>Our business systems</td>
            <td>Us</td>
            <td>Controller</td>
          </tr>
          <tr>
            <td>Support correspondence you send us</td>
            <td>Our email system</td>
            <td>You, for anything you include</td>
            <td>Processor, for what you choose to send</td>
          </tr>
        </tbody>
      </table>

      <h2>2. Why there is usually no processing</h2>
      <p>
        A processor is a party that processes personal data on the controller&rsquo;s behalf. Archon
        installs on infrastructure you control and writes to a database you control. We do not
        receive a copy, we do not have credentials, and there is no telemetry or licence check-in
        that could carry data to us.
      </p>
      <div className="mk-legal-callout">
        <p>
          This is verifiable rather than promised. Run Archon and inspect outbound network
          connections: you will see your own database and your own SMTP relay, and nothing else. The
          browser content security policy sets <code>connect-src &apos;self&apos;</code>, which
          blocks connections to any third-party origin.
        </p>
      </div>

      <h2>3. When a processing agreement is needed</h2>
      <p>You should put an agreement in place with us if:</p>
      <ul>
        <li>
          You send us laboratory data in support correspondence — a database export, a screenshot
          containing patient or staff details, or a log file.
        </li>
        <li>
          You engage us for implementation or validation work that involves access to your live
          system.
        </li>
        <li>
          You take a hosted deployment from us, if we offer one in your region.
        </li>
      </ul>
      <p>
        Request our standard agreement from <strong>[PRIVACY CONTACT EMAIL]</strong>. It covers the
        Article 28 requirements: subject matter and duration, nature and purpose, categories of data
        subject, our obligations, sub-processors, security measures, assistance with data subject
        rights, breach notification, and deletion or return at the end.
      </p>

      <h2>4. Sub-processors</h2>
      <p>
        For the limited data described in the <Link href="/legal/privacy">privacy policy</Link> we
        use:
      </p>
      <table>
        <thead>
          <tr>
            <th>Sub-processor</th>
            <th>Purpose</th>
            <th>Location</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>[PAYMENT PROVIDER]</td>
            <td>Payment processing and invoicing</td>
            <td>[LOCATION]</td>
          </tr>
          <tr>
            <td>[EMAIL PROVIDER]</td>
            <td>Transactional and support email</td>
            <td>[LOCATION]</td>
          </tr>
          <tr>
            <td>[HOSTING PROVIDER]</td>
            <td>This website</td>
            <td>[LOCATION]</td>
          </tr>
        </tbody>
      </table>
      <p>None of these touch your laboratory data.</p>

      <h2>5. Security measures in the software</h2>
      <p>
        These are the technical measures Archon implements in the deployment you run. Reviewers
        frequently ask for this list.
      </p>
      <ul>
        <li>Tenant isolation enforced at a single authorisation layer; a record is only reachable by members of the organisation that owns it.</li>
        <li>Tamper-evident audit trail — every entry SHA-256 chained to its predecessor, verifiable on demand.</li>
        <li>Electronic signatures with re-authentication at signing and a digest binding the signature to the signed content.</li>
        <li>AES-256-GCM authenticated encryption of sensitive fields before they reach the database.</li>
        <li>Passwords hashed; sessions signed, HttpOnly, SameSite=Lax and Secure in production.</li>
        <li>File downloads authorised against the owning record, with active content forced to download.</li>
        <li>Content Security Policy restricting all connections to the deployment&rsquo;s own origin; HSTS; clickjacking and MIME-sniffing protections.</li>
        <li>Rate limiting on authentication, password reset, uploads, signing and report generation.</li>
        <li>Outbound webhook targets resolved and checked against private address ranges on every delivery.</li>
        <li>Configuration validated at start-up; the application refuses to run with a placeholder secret.</li>
      </ul>
      <p>
        Measures outside the software — physical security, network segmentation, backup regime, key
        custody, patching — are yours, because the infrastructure is yours.
      </p>

      <h2>6. Breach notification</h2>
      <p>
        If we become aware of a breach affecting personal data we hold, we will notify affected
        parties without undue delay and within 72 hours where required.
      </p>
      <p>
        A breach of <em>your</em> deployment is yours to detect and report, and we cannot detect it
        for you. The audit trail integrity report is designed to help: it will tell you whether
        records were altered, and identify the first entry that changed.
      </p>

      <h2>7. Contact</h2>
      <p>
        <strong>[PRIVACY CONTACT EMAIL]</strong> &middot; <strong>[SECURITY CONTACT EMAIL]</strong>
      </p>
    </div>
  );
}
