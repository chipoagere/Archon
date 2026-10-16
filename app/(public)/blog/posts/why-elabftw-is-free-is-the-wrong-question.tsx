import Link from "next/link";
import { LegalCallout } from "@/src/components/legal/legal-shell";

export default function Post() {
  return (
    <>
      <p>
        Sooner or later, someone evaluating Archon asks the fair question: &ldquo;eLabFTW is free
        and self-hosted too — why would we pay for this?&rdquo; It&rsquo;s a good question, and the
        honest answer isn&rsquo;t a feature comparison. It&rsquo;s that &ldquo;free&rdquo; is the wrong axis
        to compare on for the specific decision most labs are actually facing.
      </p>

      <h2 id="the-free-tools-are-good">The free tools are good — that&rsquo;s not in question</h2>
      <p>
        eLabFTW and the other open-source, self-hostable electronic lab notebooks are legitimately
        good software, built by people who understand what a lab needs. If your laboratory just
        needs a notebook — a place to record experiments, attach files, and keep a history — one of
        them is very likely the right choice, and there&rsquo;s no shame in not paying for something
        you don&rsquo;t need. If a notebook is all your laboratory needs, use one of theirs &mdash;
        we are not going to pretend otherwise, and <Link href="/pricing">Archon is paid</Link>: 30
        days of everything to evaluate it, then a licence per laboratory. What stays free here, for
        good, is reading and exporting what you have already recorded, because records you wrote
        are not a thing we are willing to hold over you.
      </p>

      <h2 id="the-question-changes">The question changes the day an assessor is coming</h2>
      <p>
        The comparison stops being about notebooks the moment a laboratory has an actual
        accreditation obligation on the calendar — an ISO/IEC 17025 surveillance visit, a funder
        requiring ALCOA+ data integrity, a sponsor asking about 21 CFR Part 11. At that point the
        requirement isn&rsquo;t &ldquo;do we have a notebook.&rdquo; It&rsquo;s: can we show an external
        assessor, on a specific day, that our records are complete and unaltered — and can we do
        that without a week of someone&rsquo;s time spent manually assembling evidence from
        screenshots and exported PDFs?
      </p>
      <p>That&rsquo;s a narrower, harder problem, and it&rsquo;s the one the paid tiers exist to solve:</p>
      <ul>
        <li>
          <strong>Readiness computed from live data, not a checklist.</strong> A percentage someone
          filled in from memory the week before a visit is a claim. A score derived on demand from
          what&rsquo;s actually in the database is evidence.
        </li>
        <li>
          <strong>One-click evidence packs and chain verification.</strong> The tamper-evident audit
          chain (see <Link href="/blog/what-makes-an-audit-trail-tamper-evident">the previous
          post</Link>) is free on every tier — what&rsquo;s paid is the tooling that turns it into
          something an assessor can pick up and check in the room, instead of a compliance officer
          querying a database by hand.
        </li>
        <li>
          <strong>A named support contact who knows the deployment</strong>, for laboratories whose
          software is itself under qualification and can&rsquo;t afford to be debugging a support
          ticket while an assessor waits.
        </li>
      </ul>

      <h2 id="what-youre-paying-for">What you&rsquo;re actually paying for</h2>
      <p>
        Access to your own records. Those are permanent and free to read, search and export,
        licence or no licence, and the audit chain and signatures protect them on identical terms
        at every tier. What&rsquo;s priced is recording work, and the machinery that turns
        &ldquo;we have records&rdquo; into
        &ldquo;here is the evidence, already assembled, ready for an assessor.&rdquo; That&rsquo;s a
        narrow, specific thing to sell, and it shows up in how it&rsquo;s priced:{" "}
        <strong>Professional is $3,000 per laboratory per year, fixed</strong> — small enough, on
        purpose, to buy without three rounds of procurement, and priced per laboratory rather than
        per person, because rationing who gets a login before an audit is exactly the wrong
        incentive. Accredited starts from $12,000/year for the labs whose software, not just their
        procedures, is what&rsquo;s being qualified. The full breakdown is on{" "}
        <Link href="/pricing">the pricing page</Link>, along with the sentence that actually decides
        which tier is yours: Professional is for when your laboratory is assessed, Accredited is
        for when your software is assessed.
      </p>

      <LegalCallout>
        <p>
          If none of that describes your laboratory right now, the honest recommendation is: don&rsquo;t
          buy anything. Stay on whatever free, self-hosted tool works for you — eLabFTW or another
          — until the day a funder, a regulator, or a data-residency policy hands you a deadline.
          Archon is a paid product and we are not going to dress a 30-day evaluation up as a free
          tier to get you in the door. A pricing page that only makes sense to read on the day you
          have a deadline is one you can trust the rest of the time.
        </p>
      </LegalCallout>
    </>
  );
}
