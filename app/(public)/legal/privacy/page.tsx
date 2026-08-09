import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalCallout, LegalEmail } from "@/src/components/legal/legal-shell";
import { COMPANY, show } from "@/src/lib/legal/company";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: `What personal data ${COMPANY.name} holds, and what it does not.`,
};

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      lede={`What personal data ${COMPANY.name} holds about you, why, and for how long. For a self-hosted deployment the answer is much shorter than you are used to.`}
    >
      <h2 id="two-roles">1. The distinction that governs everything below</h2>
      <LegalCallout>
        <p>
          <strong>
            Your Archon deployment is yours. The personal data inside it never reaches us.
          </strong>{" "}
          Archon runs on infrastructure you control. Your users&rsquo; names and email addresses, your
          notebook entries, your samples, your audit trail and your electronic signatures are stored
          in your database, on your server. We have no access to them, no copy of them, and no
          technical means of obtaining them. Archon makes no outbound connection to us — not to
          verify a licence, not to check for updates, not to report usage.
        </p>
        <p>
          For that data, <strong>you are the controller and we are not a processor</strong>, because
          we do not process it at all. This policy therefore covers only the small amount of data we
          hold about you as a customer or enquirer.
        </p>
      </LegalCallout>
      <p>
        If your own compliance framework requires a processor agreement on file regardless, see our{" "}
        <Link href="/legal/dpa">Data Processing Agreement</Link>, which sets out the position
        formally and covers the narrow cases where we do process data on your behalf.
      </p>

      <h2 id="who">2. Who we are</h2>
      <p>
        The controller of the personal data described in this policy is{" "}
        <strong>{COMPANY.registeredName.value ?? COMPANY.name}</strong>
        {COMPANY.registrationNumber.value
          ? `, company number ${COMPANY.registrationNumber.value}`
          : ""}
        , of {show(COMPANY.registeredAddress)}.
      </p>
      <p>
        Data protection enquiries: <LegalEmail fact={COMPANY.email.privacy} />.
      </p>

      <h2 id="what-we-collect">3. What we collect, and why</h2>
      <p>We hold personal data in four narrow circumstances.</p>

      <h3>3.1 When you contact us</h3>
      <p>
        If you email us about pricing, support, a quotation or a security issue, we hold your name,
        email address, organisation and whatever you chose to tell us, so that we can reply and keep
        a record of the exchange. Lawful basis: our legitimate interest in responding to people who
        contact us.
      </p>

      <h3>3.2 When you buy a licence</h3>
      <p>
        We hold the billing contact&rsquo;s name and email address, your organisation&rsquo;s name, its Archon
        organisation identifier, the invoice or purchase order reference, and the licence records we
        issued. Lawful basis: performance of our contract with you, and our legal obligation to keep
        accounting records.
      </p>
      <p>
        <strong>We never see your card or mobile money details.</strong> Card and mobile money
        payments are handled entirely by our payment providers, who send us confirmation that a
        payment succeeded and a reference — never the instrument itself.
      </p>

      <h3>3.3 When you redeem a pilot code</h3>
      <p>
        We record that a specific pilot code was redeemed, by which organisation, and when, because
        pilot codes are limited in number and each may be used once. This does not give us access to
        anything inside that deployment.
      </p>

      <h3>3.4 When you visit this website</h3>
      <p>
        Our web server records the request — IP address, page requested, timestamp, user agent — in
        ordinary server logs, for security and to keep the site working. We run no advertising
        network, no analytics product, no session recording and no third-party trackers. See our{" "}
        <Link href="/legal/cookies">Cookie Notice</Link>.
      </p>

      <h2 id="not-collected">4. What we do not collect</h2>
      <p>To be explicit, because in this market it matters:</p>
      <ul>
        <li>Your laboratory records, of any kind, in any form.</li>
        <li>Your users, their accounts, their credentials or their activity.</li>
        <li>Your audit trail or your electronic signatures.</li>
        <li>Telemetry, usage statistics or feature analytics from your deployment.</li>
        <li>Payment card numbers or mobile money credentials.</li>
      </ul>

      <h2 id="sharing">5. Who we share it with</h2>
      <p>
        We do not sell personal data and we do not share it for advertising. We disclose the limited
        data described above only to:
      </p>
      <ul>
        <li>
          <strong>Payment providers</strong>, to take and reconcile a payment you initiated. Each
          provider is an independent controller of the payment data it collects, under its own
          privacy policy.
        </li>
        <li>
          <strong>Our email provider</strong>, to deliver correspondence and invoices to you.
        </li>
        <li>
          <strong>Our accountants and, where required, tax authorities</strong>, to meet accounting
          and tax obligations.
        </li>
        <li>
          <strong>Law enforcement or a court</strong>, where we are legally compelled. We will tell
          you unless we are prohibited from doing so.
        </li>
      </ul>

      <h2 id="transfers">6. International transfers</h2>
      <p>
        We operate from {COMPANY.jurisdiction}. Where a supplier listed above processes data in
        another country, we rely on appropriate safeguards — standard contractual clauses or an
        equivalent mechanism — for that transfer.
      </p>
      <p>
        This does not apply to your laboratory data, which is not transferred anywhere, because it
        stays on your infrastructure. That is the point of the product.
      </p>

      <h2 id="retention">7. How long we keep it</h2>
      <table>
        <thead>
          <tr>
            <th>Data</th>
            <th>Retained for</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Enquiry and support correspondence</td>
            <td>Three years from the last message</td>
          </tr>
          <tr>
            <td>Licence and billing records</td>
            <td>Seven years, or as tax law requires</td>
          </tr>
          <tr>
            <td>Pilot code redemption records</td>
            <td>Three years from redemption</td>
          </tr>
          <tr>
            <td>Web server logs</td>
            <td>90 days</td>
          </tr>
        </tbody>
      </table>

      <h2 id="rights">8. Your rights</h2>
      <p>
        Subject to the law that applies to you, you may ask us to give you a copy of the personal
        data we hold about you, correct it if it is wrong, delete it, restrict or object to how we
        use it, or provide it in a portable form. You may also withdraw consent where we relied on
        it.
      </p>
      <p>
        Write to <LegalEmail fact={COMPANY.email.privacy} />. We will respond within one month. We
        do not charge for this unless a request is manifestly excessive.
      </p>
      <LegalCallout>
        <p>
          <strong>
            If your request concerns data inside an Archon deployment, we cannot action it — ask the
            laboratory that runs it.
          </strong>{" "}
          They are the controller of that data and they are the only party with access to it. Archon
          gives them the tools to find and export it.
        </p>
      </LegalCallout>
      <p>
        You also have the right to complain to your data protection supervisory authority.
      </p>

      <h2 id="security">9. Security</h2>
      <p>
        We protect the data we hold with access control, encryption in transit, and encryption at
        rest for our own systems. For how Archon protects the data <em>you</em> hold, see our{" "}
        <Link href="/legal/security">Security Statement</Link>.
      </p>

      <h2 id="children">10. Children</h2>
      <p>
        Archon is professional laboratory software and is not directed at children. We do not
        knowingly collect personal data from anyone under 16.
      </p>

      <h2 id="changes">11. Changes</h2>
      <p>
        We will update this policy when our practices change, and will change the &ldquo;last
        updated&rdquo; date at the top. Where a change is material we will notify customers by
        email.
      </p>

      <h2 id="contact">12. Contact</h2>
      <p>
        <LegalEmail fact={COMPANY.email.privacy} />, or write to{" "}
        {COMPANY.registeredName.value ?? COMPANY.name}, {show(COMPANY.registeredAddress)}.
      </p>
    </LegalPage>
  );
}
