import Link from "next/link";
import { LegalCallout } from "@/src/components/legal/legal-shell";

export default function Post() {
  return (
    <>
      <p>
        The intuitive assumption is that a growing market gets easier to enter — more competitors,
        more precedent, more well-worn paths to follow. In laboratory accreditation, growth tends
        to run the other way. As more testing labs, public-health labs and research groups chase
        the same ISO/IEC 17025 certificate, the same GLP compliance, the same grant funder&rsquo;s
        approval, the boards and bodies granting all of it don&rsquo;t lower the bar to keep up
        with volume. They raise it — because the bar is the only thing that keeps the credential
        worth having.
      </p>

      <h2 id="more-labs-chasing-the-same-accreditation">
        More labs chasing the same accreditation
      </h2>
      <p>
        Testing and public-health laboratory capacity has been expanding for years, driven by
        growth in manufacturing and export markets that require independent testing, by
        donor-funded public-health programmes standing up new diagnostic and reference labs, and
        by research funding that increasingly requires formal data-integrity compliance as a
        condition of the grant rather than a nice-to-have. That&rsquo;s a genuinely good thing for
        the industry — more capacity, more labs able to participate in supply chains and research
        programmes that were previously closed to them.
      </p>
      <p>
        It also means every accreditation body, every national board, every funder&rsquo;s
        compliance office is reviewing a larger volume of applicants than it was five years ago,
        with review capacity that hasn&rsquo;t grown at the same rate. Something has to give, and
        it&rsquo;s rarely the standard itself — a certificate that gets easier to obtain as more
        labs seek it stops meaning what it&rsquo;s supposed to mean to the customer, regulator or
        publication that relies on it downstream.
      </p>

      <h2 id="why-the-criteria-keep-getting-more-specific">
        Why the criteria keep getting more specific
      </h2>
      <p>
        What actually happens instead is that the criteria get more precise, and the evidence
        required to satisfy them gets harder to fake convincingly at scale:
      </p>
      <ul>
        <li>
          <strong>Self-attestation gives way to derived evidence.</strong> A checklist someone
          filled in from memory the week before a visit doesn&rsquo;t scale to a reviewer looking
          at hundreds of applicants a year, and it&rsquo;s the easiest kind of evidence to get
          wrong without noticing. A readiness score computed live from a lab&rsquo;s actual records
          scales, and it&rsquo;s much harder to accidentally misrepresent.
        </li>
        <li>
          <strong>Narrative reports give way to structured submissions.</strong> Funders managing
          a growing portfolio of grantees are moving toward standardized digital evidence rather
          than PDF binders assembled by hand, for the same reason: a binder doesn&rsquo;t scale to
          review, however good the lab behind it actually is.
        </li>
        <li>
          <strong>Spot checks give way to continuous verification.</strong> A board that
          can&rsquo;t site-visit every applicant as often as it used to leans harder on evidence
          that proves itself between visits — a tamper-evident record rather than a document that
          only demonstrates integrity for as long as no one has quietly edited it since.
        </li>
      </ul>

      <LegalCallout>
        <p>
          Growth doesn&rsquo;t dilute a standard. It professionalizes it — the bodies granting
          accreditation raise what counts as evidence precisely because more organizations are
          asking to be judged against it.
        </p>
      </LegalCallout>

      <h2 id="what-this-means-for-the-labs-in-the-middle">
        What this means for the labs in the middle
      </h2>
      <p>
        The lab this squeezes hardest is the one that would have cleared the bar comfortably five
        years ago with a spreadsheet and a paper trail, and hasn&rsquo;t changed anything since.
        The bar moved under it. It&rsquo;s now competing for the same accreditation slot, the same
        grant renewal, against labs that produce structured, independently verifiable evidence as
        a byproduct of how they already work — not as a scramble assembled in the weeks before a
        visit.
      </p>
      <p>
        That&rsquo;s the trend Archon&rsquo;s{" "}
        <Link href="/docs/guide">compliance readiness</Link> and evidence-pack generation are
        built for: not because a checklist is worthless, but because a checklist is exactly the
        kind of evidence that stops being sufficient once a board is reviewing enough applicants
        that it has to be able to tell the real ones apart quickly. <Link href="/pricing">
          Pricing
        </Link>{" "}
        breaks down which tier fits a lab being assessed versus a lab whose software itself is
        part of what&rsquo;s under review.
      </p>
    </>
  );
}
