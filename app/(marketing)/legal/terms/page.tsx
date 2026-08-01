import type { Metadata } from "next";
import Link from "next/link";
import { LegalPlaceholderNotice, LegalMeta } from "@/src/components/marketing/legal-notice";

export const metadata: Metadata = {
  title: "Terms of service — Archon",
  description: "The terms on which Archon is licensed and supported.",
};

export default function TermsPage() {
  return (
    <div className="mk-container mk-legal">
      <LegalMeta updated="1 August 2026" />
      <h1>Terms of service</h1>
      <p className="mk-lede">
        These terms govern your use of the Archon software and any licence you hold for it.
      </p>

      <LegalPlaceholderNotice />

      <h2>1. Parties</h2>
      <p>
        These terms are between <strong>[LEGAL ENTITY NAME]</strong>, [COMPANY NUMBER], of [ADDRESS]
        (&ldquo;we&rdquo;, &ldquo;us&rdquo;) and the organisation that installs or licenses Archon
        (&ldquo;you&rdquo;). By installing, running or licensing Archon you accept them.
      </p>

      <h2>2. What we supply, and what we do not</h2>
      <p>
        Archon is software you install and run on infrastructure you control. We supply the
        software and, where you hold a paid licence, the capabilities that licence unlocks and the
        support described in section 7.
      </p>
      <p>
        <strong>We do not host your deployment, hold your data, or operate your laboratory.</strong>{" "}
        You are responsible for the server, the database, backups, network security, access control,
        and everything recorded in it.
      </p>

      <h2>3. Licence grant</h2>
      <p>
        Subject to these terms, we grant you a non-exclusive, non-transferable licence to install
        and use Archon for your own laboratory operations, for the term of your licence key.
      </p>
      <p>
        The Community tier is provided free of charge and does not expire. Paid tiers unlock
        additional capabilities for the period stated in your licence key.
      </p>
      <p>You may not:</p>
      <ul>
        <li>Circumvent, disable or tamper with licence verification.</li>
        <li>Forge, alter or share a licence key, or use one issued to another organisation.</li>
        <li>Resell, sublicense or offer Archon as a hosted service to third parties without a written agreement with us.</li>
        <li>Remove or obscure attribution or licence notices in the software.</li>
      </ul>

      <h2>4. Your data</h2>
      <div className="mk-legal-callout">
        <p>
          <strong>Your records are yours, unconditionally.</strong> We claim no ownership or licence
          over anything recorded in your deployment, we cannot access it, and nothing in these terms
          gives us a right to it.
        </p>
      </div>
      <p>
        If your licence lapses, ends or is terminated, your data remains in your database, readable
        and exportable, and Archon continues to run at the Community tier. We do not delete, lock or
        withhold your records under any circumstances — we have no technical means to do so.
      </p>

      <h2>5. Fees</h2>
      <p>
        Paid licences are invoiced in advance for the term stated on the quotation or order.
        Invoices are payable within [PAYMENT TERMS, e.g. 30 days]. Fees exclude any tax due in your
        jurisdiction, which you are responsible for.
      </p>
      <p>
        Licences do not auto-renew unless a written agreement says otherwise. We will contact you
        before expiry.
      </p>

      <h2>6. Compliance — what Archon does and does not do</h2>
      <div className="mk-legal-callout">
        <p>
          <strong>Archon does not accredit or certify your laboratory.</strong> It helps you record,
          assess and evidence your practices. Accreditation is granted by an accreditation body
          against its own assessment, and no software can guarantee that outcome.
        </p>
      </div>
      <p>
        The readiness scores, clause assessments and evidence packs Archon produces are derived from
        the data in your deployment. They are only as accurate as that data. You remain responsible
        for the correctness of your records, for your quality management system, and for your
        regulatory obligations.
      </p>
      <p>
        Where Archon describes a requirement as satisfied, that statement reflects what the software
        can observe. It is not a legal opinion, and it does not bind any assessor or regulator.
      </p>

      <h2>7. Support</h2>
      <p>
        Community tier is provided as-is, without a support commitment. Paid tiers include support
        by email at <strong>[SUPPORT EMAIL]</strong> with a target first response of [RESPONSE TIME].
        Accredited tier includes a named contact and assistance preparing for assessment, as set out
        in your order.
      </p>
      <p>Support covers the software. It does not include writing your SOPs or your quality manual.</p>

      <h2>8. Availability and updates</h2>
      <p>
        Because you host Archon, its availability is in your hands, and we give no uptime commitment
        for your deployment. We publish updates from time to time; applying them is your decision
        and your responsibility, including testing them against your validated configuration.
      </p>

      <h2>9. Warranties</h2>
      <p>
        We warrant that we have the right to license Archon to you, and that it will perform
        substantially as described in our documentation. To the fullest extent permitted by law all
        other warranties are excluded, including fitness for a particular purpose.
      </p>
      <p>
        Nothing in these terms excludes liability that cannot lawfully be excluded, and if you are a
        consumer your statutory rights are unaffected.
      </p>

      <h2>10. Liability</h2>
      <p>
        Subject to the paragraph above, our total liability arising out of or in connection with
        these terms is limited to the fees you paid us in the twelve months before the event giving
        rise to the claim.
      </p>
      <p>
        We are not liable for loss of profit, loss of business, loss of data, or any indirect or
        consequential loss. In particular, and because you control the infrastructure,{" "}
        <strong>we are not liable for loss of your data</strong>. Maintaining tested backups is your
        responsibility, and it matters: a database backup taken without your encryption key cannot
        be recovered.
      </p>

      <h2>11. Termination</h2>
      <p>
        Either of us may terminate a paid licence on written notice if the other materially breaches
        these terms and does not remedy it within 30 days. We may suspend issuing new licences if
        fees are unpaid.
      </p>
      <p>
        On termination your paid capabilities stop at the end of the licence term. Your deployment,
        your data and the Community tier continue.
      </p>

      <h2>12. Changes to these terms</h2>
      <p>
        We may update these terms for new releases. Changes do not apply retrospectively to a
        licence term you have already paid for. We will notify licence holders of material changes.
      </p>

      <h2>13. Governing law</h2>
      <p>
        These terms are governed by the laws of [JURISDICTION], and the courts of [JURISDICTION]
        have exclusive jurisdiction.
      </p>

      <h2>14. Contact</h2>
      <p>
        <strong>[LEGAL ENTITY NAME]</strong>, [ADDRESS] &middot; [CONTACT EMAIL]
      </p>
      <p>
        See also the <Link href="/legal/privacy">privacy policy</Link>,{" "}
        <Link href="/legal/cookies">cookie policy</Link> and{" "}
        <Link href="/legal/dpa">data processing page</Link>.
      </p>
    </div>
  );
}
