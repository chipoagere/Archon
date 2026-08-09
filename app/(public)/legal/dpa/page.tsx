import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalCallout, LegalEmail } from "@/src/components/legal/legal-shell";
import { COMPANY, show } from "@/src/lib/legal/company";

export const metadata: Metadata = {
  title: "Data Processing Agreement",
  description: `Controller and processor terms between ${COMPANY.name} and laboratories running ${COMPANY.product}.`,
};

export default function DpaPage() {
  return (
    <LegalPage
      title="Data Processing Agreement"
      lede="Processor terms for customers whose own compliance framework requires one on file — including the reason why, in a normal deployment, there is nothing for us to process."
    >
      <h2 id="position">1. The starting position</h2>
      <LegalCallout>
        <p>
          <strong>
            In a standard self-hosted Archon deployment, {COMPANY.shortName} is neither a controller
            nor a processor of your personal data.
          </strong>{" "}
          The software runs on your infrastructure and writes to your database. We receive no copy
          of your records, no user directory, no audit trail, and no telemetry. A processor
          agreement normally describes what a processor may do with data it holds; here we hold
          none.
        </p>
        <p>
          This agreement exists anyway, because quality managers and procurement officers are
          routinely required to produce a signed DPA for every supplier, and &ldquo;there is nothing
          to process&rdquo; is not something an assessor can file. It records that position
          formally, and it governs the narrow, optional circumstances in section 3 where we do
          process data on your behalf.
        </p>
      </LegalCallout>

      <h2 id="parties">2. Parties and scope</h2>
      <p>
        This agreement is between <strong>{COMPANY.registeredName.value ?? COMPANY.name}</strong> of{" "}
        {show(COMPANY.registeredAddress)} (&ldquo;{COMPANY.shortName}&rdquo;) and the laboratory
        licensing Archon (&ldquo;the Customer&rdquo;). It supplements our{" "}
        <Link href="/legal/terms">Terms of Service</Link> and takes effect when the Customer accepts
        those terms.
      </p>
      <p>
        The Customer is the <strong>controller</strong> of all personal data in its Archon
        deployment. {COMPANY.shortName} is a <strong>processor</strong> only in respect of the
        processing described in section 3, and only while the Customer has elected to use the
        relevant service.
      </p>

      <h2 id="processing">3. Where we do process data for you</h2>
      <p>
        There are three, all optional, and all off unless you turn them on or ask for them.
      </p>

      <h3>3.1 Support access</h3>
      <table>
        <thead>
          <tr>
            <th>Subject matter</th>
            <th>Diagnosing a fault you have reported</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Duration</td>
            <td>The duration of the support case</td>
          </tr>
          <tr>
            <td>Nature and purpose</td>
            <td>
              Reading logs, screenshots, exports or database extracts that you send us, solely to
              diagnose and fix the issue
            </td>
          </tr>
          <tr>
            <td>Types of data</td>
            <td>Whatever the material you send us happens to contain</td>
          </tr>
          <tr>
            <td>Categories of subject</td>
            <td>Your personnel; potentially your subjects, if your records concern people</td>
          </tr>
        </tbody>
      </table>
      <p>
        We do not have standing access to your deployment. We can only see what you actively send
        us. We ask you to redact before sending, and we delete support material within 90 days of a
        case closing.
      </p>

      <h3>3.2 Cloud AI mode</h3>
      <p>
        Archon&rsquo;s AI assistant is <strong>disabled by default</strong>. If an administrator sets it
        to cloud mode, the content submitted to it is sent to a third-party model provider. This
        contradicts the data-sovereignty position of the product, which is why Archon reports cloud
        AI mode as a <em>failed</em> control on the accreditation dashboard rather than letting it be
        switched on quietly.
      </p>
      <p>
        In that configuration, the model provider is a sub-processor and the Customer is responsible
        for deciding whether that is lawful for its data. Local AI mode sends nothing outside the
        Customer&rsquo;s network.
      </p>

      <h3>3.3 Hosted deployment</h3>
      <p>
        Where {COMPANY.shortName} operates a deployment on the Customer&rsquo;s behalf under a separate
        written agreement, that agreement&rsquo;s terms apply and this section 3.3 is superseded by it.
      </p>

      <h2 id="obligations">4. Our obligations as processor</h2>
      <p>Where we act as a processor under section 3, we will:</p>
      <ul>
        <li>
          Process personal data only on the Customer&rsquo;s documented instructions, including as to
          international transfers, unless required otherwise by law — in which case we will tell the
          Customer first, unless the law forbids it.
        </li>
        <li>
          Ensure that people authorised to process the data are bound by confidentiality
          obligations.
        </li>
        <li>
          Implement appropriate technical and organisational security measures, having regard to the
          state of the art and the risk to data subjects.
        </li>
        <li>
          Engage sub-processors only under section 5, and remain liable for their performance.
        </li>
        <li>
          Assist the Customer, so far as reasonably possible, with data subject requests, security
          breach notification, data protection impact assessments and prior consultation.
        </li>
        <li>
          Notify the Customer without undue delay, and in any event within 72 hours, on becoming
          aware of a personal data breach affecting the Customer&rsquo;s data.
        </li>
        <li>
          Delete or return the data at the end of the service, and delete existing copies unless
          required by law to keep them.
        </li>
        <li>
          Make available the information necessary to demonstrate compliance with this agreement,
          and allow and contribute to audits by the Customer or its auditor, no more than once a year
          unless a breach or a regulator requires otherwise, on reasonable notice and subject to
          confidentiality.
        </li>
      </ul>

      <h2 id="subprocessors">5. Sub-processors</h2>
      <p>
        The Customer gives general authorisation for {COMPANY.shortName} to engage sub-processors.
        We will maintain a current list, and give at least 30 days&rsquo; notice before adding or
        replacing one. The Customer may object on reasonable data protection grounds within that
        period; if we cannot resolve the objection, the Customer may terminate the affected service.
      </p>
      <p>
        <strong>Current sub-processors:</strong> our email provider, for correspondence; our payment
        providers, for payments the Customer initiates; and, only where cloud AI mode has been
        explicitly enabled by the Customer, the configured model provider. There are no others,
        because there is no hosted service to have any.
      </p>

      <h2 id="transfers">6. International transfers</h2>
      <p>
        Where processing under section 3 involves transferring personal data to another country, we
        will do so only under an appropriate transfer mechanism — standard contractual clauses,
        adequacy, or an equivalent safeguard recognised by the Customer&rsquo;s applicable law.
      </p>

      <h2 id="security">7. Security measures</h2>
      <p>
        The technical and organisational measures built into Archon — the per-organisation audit
        hash chain, electronic signature capture with re-authentication, role-based access control
        enforced at a single authorisation chokepoint, field-level AES-256-GCM encryption, and
        organisation-scoped data isolation — are described in our{" "}
        <Link href="/legal/security">Security Statement</Link> and form part of this agreement.
      </p>
      <p>
        The Customer is responsible for the measures around them: server hardening, transport
        security, database access, backup, physical security, and the correct assignment of roles to
        people.
      </p>

      <h2 id="liability">8. Liability</h2>
      <p>
        Liability under this agreement is subject to the limitations and exclusions in our{" "}
        <Link href="/legal/terms">Terms of Service</Link>.
      </p>

      <h2 id="signing">9. Executing this agreement</h2>
      <p>
        This agreement is effective without signature once the Customer accepts our Terms of
        Service. If your quality system requires a countersigned copy, request one from{" "}
        <LegalEmail fact={COMPANY.email.legal} /> and we will return an executed PDF.
      </p>
    </LegalPage>
  );
}
