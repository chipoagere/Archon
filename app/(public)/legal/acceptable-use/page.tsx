import type { Metadata } from "next";
import Link from "next/link";
import { LegalPage, LegalCallout, LegalEmail } from "@/src/components/legal/legal-shell";
import { COMPANY } from "@/src/lib/legal/company";

export const metadata: Metadata = {
  title: "Acceptable Use Policy",
  description: `The limited restrictions on how ${COMPANY.product} may be used.`,
};

export default function AcceptableUsePage() {
  return (
    <LegalPage
      title="Acceptable Use Policy"
      lede="A short list, because you run Archon on your own hardware and we are not in a position to police what you do with it — nor do we wish to be."
    >
      <h2 id="scope">1. What this policy is for</h2>
      <LegalCallout>
        <p>
          <strong>
            We cannot see inside your deployment, and this policy does not pretend otherwise.
          </strong>{" "}
          It is not a content moderation regime. It sets out the small number of things that would
          breach your licence, almost all of which concern the integrity of the licensing and
          audit mechanisms rather than what you record.
        </p>
      </LegalCallout>

      <h2 id="licensing">2. Licence integrity</h2>
      <p>You must not:</p>
      <ul>
        <li>
          Modify, patch, disable or work around licence verification or entitlement checks in order
          to use capabilities you have not licensed.
        </li>
        <li>Forge or alter a licence key, or attempt to.</li>
        <li>
          Use a licence key issued to a different organisation, or share your key outside the
          organisation it names.
        </li>
        <li>
          Redeem a pilot code on behalf of an organisation other than your own, or attempt to redeem
          more than one pilot code for the same laboratory.
        </li>
      </ul>
      <p>
        Where a licence covers a stated number of sites, running additional sites on it is a breach.
      </p>

      <h2 id="integrity">3. Record integrity</h2>
      <p>
        Archon&rsquo;s central claim is that its records are tamper-evident. That claim is worth
        something only if it is not undermined deliberately. You must not:
      </p>
      <ul>
        <li>
          Alter, delete or reorder audit trail entries directly in the database, or otherwise bypass
          the audit hash chain.
        </li>
        <li>
          Apply an electronic signature as, or on behalf of, another person, or share credentials so
          that signatures cannot be attributed to an individual.
        </li>
        <li>
          Backdate, alter or reconstruct finalised records outside the amendment mechanisms Archon
          provides.
        </li>
        <li>
          Represent records to an accreditation body, regulator, funder or customer as having been
          produced under controls that were in fact disabled or bypassed.
        </li>
      </ul>
      <p>
        The last of these is the one that matters most. If a laboratory does this, the damage lands
        on the credibility of every laboratory that did not.
      </p>

      <h2 id="misuse">4. Misuse of the software</h2>
      <p>You must not use Archon to:</p>
      <ul>
        <li>Break the law that applies to you, or to help someone else do so.</li>
        <li>
          Infringe intellectual property or breach confidentiality obligations you owe to a third
          party.
        </li>
        <li>
          Store or process personal data without a lawful basis, or in breach of your obligations to
          the people concerned.
        </li>
        <li>
          Attack, probe or gain unauthorised access to systems that are not yours, including by
          configuring outbound webhooks or integrations to do so.
        </li>
        <li>
          Distribute malware, or use an Archon deployment as infrastructure for unrelated activity.
        </li>
      </ul>

      <h2 id="resale">5. Resale and hosting for others</h2>
      <p>
        You may run Archon for your own laboratory or group of laboratories under your licence. You
        may not offer it to third parties as a hosted, managed or white-labelled service without a
        written agreement with us. Multi-site and network arrangements are what the Network tier
        exists for — talk to <LegalEmail fact={COMPANY.email.sales} />.
      </p>

      <h2 id="reporting">6. Security research</h2>
      <p>
        We welcome vulnerability reports. Test against your own deployment, not against ours or
        anyone else&rsquo;s, and report what you find to{" "}
        <LegalEmail fact={COMPANY.email.security} />. We will not pursue anyone who acts in good
        faith, gives us reasonable time to fix an issue, and does not access or destroy data
        belonging to others. See our <Link href="/legal/security">Security Statement</Link>.
      </p>

      <h2 id="enforcement">7. Enforcement</h2>
      <p>
        Where we become aware of a breach, our remedies are the ones available to a software
        licensor: we may suspend support, decline to renew, revoke a licence key, or terminate under
        the <Link href="/legal/terms">Terms of Service</Link>. We will normally raise the issue with
        you first and give you a chance to put it right.
      </p>
      <LegalCallout>
        <p>
          <strong>We will not disable your deployment or take away your records.</strong> We have no
          remote kill switch and will not build one. A revoked licence returns the laboratory to the
          Community tier; the records stay where they are, fully readable, on your server.
        </p>
      </LegalCallout>

      <h2 id="contact">8. Contact</h2>
      <p>
        Questions about this policy: <LegalEmail fact={COMPANY.email.legal} />.
      </p>
    </LegalPage>
  );
}
