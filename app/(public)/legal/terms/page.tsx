import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalCallout, LegalEmail } from "@/src/components/legal/legal-shell";
import { COMPANY, show } from "@/src/lib/legal/company";
import { GRACE_PERIOD_NOTICE } from "@/src/lib/licence/types";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: `The terms on which ${COMPANY.name} licenses ${COMPANY.product}.`,
};

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      lede={`These terms govern your use of ${COMPANY.product} and any licence you hold for it.`}
    >
      <h2 id="parties">1. Who these terms are between</h2>
      <p>
        These terms are an agreement between{" "}
        <strong>{COMPANY.registeredName.value ?? COMPANY.name}</strong>
        {COMPANY.registrationNumber.value ? `, company number ${COMPANY.registrationNumber.value}` : ""},
        of {show(COMPANY.registeredAddress)} (&ldquo;{COMPANY.shortName}&rdquo;,
        &ldquo;we&rdquo;, &ldquo;us&rdquo;), and the organisation that installs, runs or licenses
        Archon (&ldquo;you&rdquo;, &ldquo;the laboratory&rdquo;).
      </p>
      <p>
        By installing, running or licensing Archon you accept these terms. If you are accepting them
        on behalf of an institution, you confirm you are authorised to bind it.
      </p>

      <h2 id="what-we-supply">2. What we supply, and what we do not</h2>
      <p>
        Archon is software that <strong>you</strong> install and run on infrastructure{" "}
        <strong>you</strong> control. We supply the software, the licence that unlocks paid
        capabilities, and the support described in section 8.
      </p>

      <LegalCallout>
        <p>
          <strong>We do not host your deployment, hold your records, or operate your laboratory.</strong>{" "}
          The server, the database, backups, network security, physical access, user account
          management and everything recorded in Archon are yours to run and yours to be responsible
          for. We cannot recover data we have never held.
        </p>
      </LegalCallout>

      <p>
        Where you choose to run Archon on infrastructure operated by a third party — a cloud
        provider, a hosting company, a managed database — your relationship with that provider is
        yours, not ours, and their terms apply to it alongside these.
      </p>

      <h2 id="licence">3. Licence grant</h2>
      <p>
        Subject to these terms and to payment of any applicable fees, we grant you a
        non-exclusive, non-transferable, non-sublicensable licence to install and use Archon for the
        internal operations of your own laboratory or laboratories, for the term of your licence
        key.
      </p>
      <p>
        <strong>
          Recording work in Archon requires a current licence — an evaluation, a pilot grant, or a
          paid key.
        </strong>{" "}
        A licence grants its capabilities for the period stated in the key.
      </p>
      <p>
        <strong>
          Read access to records you have already created is granted permanently and does not
          expire.
        </strong>{" "}
        Where you hold no current licence, your installation continues to run and every record in
        it stays readable, searchable and exportable, for as long as you keep the installation,
        with no further payment to us. This is a term of this agreement and not a courtesy.
      </p>
      <p>
        We make an evaluation licence available automatically to each new laboratory, at our
        discretion as to term and tier and currently thirty days at the highest tier. One
        evaluation per laboratory; it is for evaluating the software and not for production
        accreditation submissions.
      </p>
      <p>You may not:</p>
      <ul>
        <li>
          Circumvent, disable, patch out or otherwise tamper with licence verification, entitlement
          checks, the audit hash chain, or electronic signature capture.
        </li>
        <li>
          Forge or alter a licence key, share one outside the organisation it names, or use one
          issued to another organisation.
        </li>
        <li>
          Resell, sublicense, rent, or offer Archon to third parties as a hosted or managed service
          without a separate written agreement with us.
        </li>
        <li>Remove or obscure attribution, copyright or licence notices in the software.</li>
        <li>
          Use Archon to hold records you then represent to an accreditation body or regulator as
          having been produced under controls you have deliberately bypassed.
        </li>
      </ul>
      <p>
        Reverse engineering is permitted only to the extent that applicable law says it cannot be
        prohibited.
      </p>

      <h2 id="your-data">4. Your records are yours</h2>
      <LegalCallout>
        <p>
          <strong>We claim no ownership of, and no licence over, anything you record in Archon.</strong>{" "}
          Your notebook entries, samples, protocols, datasets, attachments, audit trail and
          signatures belong to your laboratory. In a normal self-hosted deployment they never leave
          your infrastructure, and we have no technical means of reading them.
        </p>
        <p>
          Archon does not phone home. Licences are verified offline against a public key that ships
          with the software, so an air-gapped deployment works exactly like a connected one.
        </p>
      </LegalCallout>

      <h2 id="tiers">5. Tiers, fees and payment</h2>
      <p>
        Current tiers and prices are published on our <Link href="/pricing">pricing page</Link>.
        Prices are quoted per laboratory per year in United States dollars, exclusive of any
        value-added tax, withholding tax, duty or bank charge, which are your responsibility.
      </p>
      <p>
        <strong>Users are unlimited at every tier, permanently.</strong> We do not charge per seat
        and we will not introduce seat caps, because seat caps push laboratories into shared logins,
        and shared logins destroy the attribution that makes a record defensible. The one metered
        dimension is the number of concurrently active research projects, which is stated for each
        tier on the pricing page and can always be resolved by archiving completed work rather than
        by paying more.
      </p>
      <p>
        Paid licences are issued for a fixed term, normally twelve months, and are invoiced annually
        in advance. Where you pay by card or mobile money through a payment provider, the provider&rsquo;s
        own terms govern the payment transaction itself. Where you pay by purchase order or bank
        transfer, invoices are due within 30 days of issue unless we agree otherwise in writing.
      </p>
      <p>
        Network tier pricing is by quotation only and is set out in a separate order form, which
        prevails over the published price where the two differ.
      </p>

      <h2 id="expiry">6. What happens when a licence expires</h2>
      <p>{GRACE_PERIOD_NOTICE}</p>
      <LegalCallout>
        <p>
          <strong>
            An expired licence makes your installation read-only. It never locks you out of your
            own records.
          </strong>{" "}
          Creating and changing records stops — notebook entries, samples, protocols, inventory
          movements, attendance — as do the licensed capabilities: audit trail verification,
          accreditation readiness, evidence packs, quality management, API access, the validation
          pack. Every notebook entry, sample, protocol, dataset, audit entry and electronic
          signature you have already created remains present, readable, searchable and exportable,
          indefinitely. We do not delete your records, impose a read-only time limit, or withhold
          an export.
        </p>
        <p>
          We consider any other design indefensible in a system of record. A laboratory should never
          face losing access to its own compliance history because an invoice was late.
        </p>
      </LegalCallout>
      <p>
        Reinstating a licence restores recording and the paid capabilities immediately, with the
        records exactly as they were. Nothing is deleted in the interim.
      </p>

      <h2 id="pilot">7. Pilot and evaluation licences</h2>
      <p>
        We may make a pilot code available that grants full capabilities for a fixed evaluation
        period. Pilot codes are limited in number, single-use per laboratory, and granted for
        evaluation of the software — not for production accreditation submissions.
      </p>
      <p>
        A pilot grant, like an evaluation licence, expires on its stated date and the installation
        then becomes read-only under section 6. We may withdraw an unredeemed pilot code at any
        time. Nothing in a pilot or an evaluation obliges either of us to enter a paid agreement.
      </p>

      <h2 id="support">8. Support</h2>
      <p>
        No current licence, or an evaluation: documentation and public issue reporting. No response
        time is committed.
      </p>
      <p>
        Professional tier: email support during our business hours, with a target first response of
        two business days.
      </p>
      <p>
        Accredited tier: a named support contact, a target first response of one business day, and
        assistance preparing for assessment. Network tier support is set out in the applicable order
        form.
      </p>
      <p>
        Support covers Archon itself. It does not extend to your server, operating system, database
        administration, network, or the scientific content of your records.
      </p>

      <h2 id="compliance">9. Accreditation and regulatory claims</h2>
      <LegalCallout>
        <p>
          <strong>
            Archon helps you demonstrate compliance. It does not confer it, and we do not certify
            you.
          </strong>{" "}
          Accreditation to ISO/IEC 17025, conformity with 21 CFR Part 11, GLP, ALCOA+ or any other
          standard is granted by your accreditation body or regulator on the basis of their own
          assessment of your laboratory — its people, methods, equipment and quality system, of
          which a records system is one part.
        </p>
      </LegalCallout>
      <p>
        The readiness scores, control assessments and evidence packs Archon produces are derived
        from your live data and are provided to help you prepare. They are not an audit opinion, a
        certification, or a warranty that any assessment will succeed.
      </p>
      <p>
        You remain responsible for validating Archon for your intended use. The validation pack
        supplied with the Accredited tier is documentation to support your qualification exercise;
        performing that exercise is yours.
      </p>

      <h2 id="ip">10. Intellectual property</h2>
      <p>
        Archon, its source code, design and documentation remain the property of {COMPANY.shortName}{" "}
        and its licensors. These terms grant you a licence to use the software, not any ownership of
        it. All rights not expressly granted are reserved.
      </p>
      <p>
        Third-party open-source components are licensed under their own terms, which are included
        with the software and prevail over these terms in respect of those components.
      </p>

      <h2 id="warranty">11. Warranties and disclaimers</h2>
      <p>
        We warrant that we have the right to license Archon to you, and that paid capabilities will
        materially perform as described in our documentation during your licence term. Your
        exclusive remedy for a breach of that warranty is that we correct the defect or, if we
        cannot within a reasonable period, refund the unused portion of your fee.
      </p>
      <p>
        Otherwise, and to the fullest extent permitted by law, Archon is provided{" "}
        <strong>&ldquo;as is&rdquo;</strong> without warranties of any kind, whether express,
        implied or statutory, including any implied warranty of merchantability, fitness for a
        particular purpose, or non-infringement. We do not warrant that the software will be
        uninterrupted or error-free.
      </p>

      <h2 id="liability">12. Limitation of liability</h2>
      <p>
        Neither party excludes liability for death or personal injury caused by negligence, for
        fraud or fraudulent misrepresentation, or for any other liability that cannot lawfully be
        excluded.
      </p>
      <p>Subject to that, and to the fullest extent permitted by law:</p>
      <ul>
        <li>
          Neither party is liable for indirect or consequential loss, loss of profit, loss of
          revenue, loss of anticipated savings, loss of business, or loss of goodwill.
        </li>
        <li>
          <strong>
            We are not liable for loss of or damage to your data, or for the cost of reconstituting
            it.
          </strong>{" "}
          Your data is held on infrastructure you control and we have no access to it. Backing it up
          is yours.
        </li>
        <li>
          Our total aggregate liability arising out of or in connection with these terms is limited
          to the fees you paid us in the twelve months preceding the event giving rise to the claim.
          Where you have paid us nothing — you hold no licence, or only an evaluation or pilot
          grant — that limit is nil.
        </li>
      </ul>

      <h2 id="term">13. Term and termination</h2>
      <p>
        These terms apply for as long as you use Archon. Either party may terminate a paid licence
        for material breach that the other has not remedied within 30 days of written notice.
      </p>
      <p>
        On termination, recording and the paid capabilities cease. Your access to your own records
        continues, read-only and permanently, because they are on your own infrastructure and we
        have no ability — and no wish — to take them away. Sections 4, 10, 11, 12 and 15 survive
        termination.
      </p>

      <h2 id="changes">14. Changes to these terms</h2>
      <p>
        We may update these terms. Where a change materially reduces your rights, we will give at
        least 30 days&rsquo; notice by email to the address on your account or licence record, and the
        change will not take effect for your current paid term. Continuing to use Archon after a
        change takes effect constitutes acceptance of it.
      </p>

      <h2 id="general">15. General</h2>
      <p>
        These terms, together with any order form and our{" "}
        <Link href="/legal/acceptable-use">Acceptable Use Policy</Link> and{" "}
        <Link href="/legal/privacy">Privacy Policy</Link>, are the entire agreement between us on
        this subject. An order form signed by both parties prevails where it conflicts with these
        terms.
      </p>
      <p>
        Neither party may assign this agreement without the other&rsquo;s consent, except to a successor
        of substantially the whole of its business. If any provision is held unenforceable, the rest
        continues in force. A failure to enforce a right is not a waiver of it.
      </p>
      <p>
        These terms are governed by the laws of {COMPANY.jurisdiction}, and the parties submit to
        the exclusive jurisdiction of {COMPANY.courts}.
      </p>

      <h2 id="contact">16. Contact</h2>
      <p>
        Questions about these terms: <LegalEmail fact={COMPANY.email.legal} />. General enquiries:{" "}
        <LegalEmail fact={COMPANY.email.general} />.
      </p>
    </LegalPage>
  );
}
