import Link from "next/link";
import { LegalCallout } from "@/src/components/legal/legal-shell";

export default function Post() {
  return (
    <>
      <p>
        Ask a lab director why they haven&rsquo;t moved their electronic lab notebook to a cloud
        platform and you&rsquo;ll usually hear something that sounds like a preference: &ldquo;we&rsquo;d
        rather keep things in-house,&rdquo; or &ldquo;our IT policy is conservative.&rdquo; It rarely
        sounds like what it actually is, which is a constraint with a name and a clause number.
      </p>

      <h2 id="the-policy-is-not-a-suggestion">The policy is not a suggestion</h2>
      <p>
        A testing laboratory pursuing <strong>ISO/IEC 17025</strong> accreditation, a public-health
        lab operating under a national data-residency law, or a research group holding{" "}
        <strong>Gates Foundation</strong> or <strong>Global Fund</strong> grant funding is often
        contractually or legally barred from sending records to infrastructure it doesn&rsquo;t
        control. That isn&rsquo;t a soft preference an IT team can override with a good enough SLA —
        it&rsquo;s a precondition the lab has to satisfy before an assessor will even open the audit
        trail.
      </p>
      <p>
        This is the detail that gets lost when cloud ELN vendors pitch reliability, uptime, and
        automatic backups. Those are real advantages. They&rsquo;re also irrelevant to a lab that is
        disqualified from using the product before any of them come into play.
      </p>

      <h2 id="what-changes-when-you-self-host">What actually changes when you self-host</h2>
      <p>
        Self-hosting doesn&rsquo;t mean giving up the things a modern ELN is supposed to provide —
        it means the guarantees have to hold without a vendor&rsquo;s cloud backing them up:
      </p>
      <ul>
        <li>
          <strong>The audit trail has to be tamper-evident on its own.</strong> If records live on
          infrastructure the lab operates, &ldquo;trust us, nothing was altered&rdquo; isn&rsquo;t good
          enough — the notebook itself needs to prove it. That&rsquo;s why Archon chains every audit
          entry with SHA-256 hashes per organization: an assessor isn&rsquo;t asked to take anyone&rsquo;s
          word for it.
        </li>
        <li>
          <strong>Finalization has to be genuinely irreversible.</strong> A draft notebook entry can
          be edited freely; a finalized one is signed and locked. There is no admin override that
          quietly undoes that, because the entire point of finalization is that it means something.
        </li>
        <li>
          <strong>Compliance readiness has to be measured, not asserted.</strong> A checklist that
          says &ldquo;we have an audit trail&rdquo; is a claim. A readiness score computed live from the
          actual state of the database is evidence. The difference matters to an assessor who has
          seen plenty of checklists.
        </li>
        <li>
          <strong>It has to work with no internet connection at all.</strong> Some of the labs this
          matters most for — public-health labs in low-connectivity regions, field research
          stations — can&rsquo;t assume a network path to anywhere. Licence verification, offline
          mode, and the desktop app all exist because &ldquo;self-hosted&rdquo; should mean
          self-hosted, not &ldquo;cloud with extra steps.&rdquo;
        </li>
      </ul>

      <LegalCallout>
        <p>
          The honest comparison isn&rsquo;t Archon versus a cloud ELN — a lab that&rsquo;s disqualified
          from the cloud was never choosing between the two. It&rsquo;s Archon versus a spreadsheet,
          a paper notebook, or a free self-hosted tool that gets a lab through the door but not
          through the audit.
        </p>
      </LegalCallout>

      <h2 id="why-this-is-the-harder-product-to-build">Why this is the harder product to build</h2>
      <p>
        It would be simpler to build a cloud product. Multi-tenancy is easier when you control every
        deployment; shipping a fix is a deploy, not a version bump someone has to pull. Self-hosting
        trades that convenience for something a compliance officer actually needs: a laboratory that
        can point at its own server and say, correctly, that its records never left the building.
      </p>
      <p>
        That&rsquo;s the bet behind Archon &mdash; that for the labs this applies to, sovereignty
        isn&rsquo;t a feature to bullet-point next to dark mode. It&rsquo;s the reason the product gets
        to exist for them at all. If that&rsquo;s the constraint you&rsquo;re building around too,{" "}
        <Link href="/docs">the docs</Link> are a reasonable place to see how the pieces fit together,
        and <Link href="/pricing">pricing</Link> lays out what each tier is actually for.
      </p>
    </>
  );
}
