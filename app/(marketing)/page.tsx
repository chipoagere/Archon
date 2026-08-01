import Link from "next/link";
import { ChainDemo } from "@/src/components/marketing/chain-demo";

export default function LandingPage() {
  return (
    <>
      {/* ── Hero ────────────────────────────────────────────────────────── */}
      <section className="mk-section mk-section-hero">
        <div className="mk-container">
          <span className="mk-clause">ISO/IEC 17025 §7.5 · 21 CFR Part 11 §11.10(e)</span>

          <h1 className="mk-h1">Prove your records have not been altered.</h1>

          <p className="mk-lede">
            Archon is an electronic lab notebook that keeps a tamper-evident trail of everything
            your laboratory records, scores you continuously against the standards you are assessed
            on, and hands your assessor a complete evidence pack in one click. It runs on your own
            server, so nothing leaves the building.
          </p>

          <div className="mk-cta-row">
            <Link href="/signup" className="mk-btn mk-btn-primary mk-btn-lg">
              Start free
            </Link>
            <Link href="/pricing" className="mk-btn mk-btn-ghost mk-btn-lg">
              See pricing
            </Link>
          </div>

          <ChainDemo />
        </div>
      </section>

      {/* ── The problem ─────────────────────────────────────────────────── */}
      <section className="mk-section" id="integrity">
        <div className="mk-container">
          <span className="mk-clause">§8.7 — Nonconforming work</span>
          <h2 className="mk-h2">A finding on data integrity is the expensive kind.</h2>
          <p className="mk-body">
            Assessors do not doubt that your laboratory did the work. They ask how you can show the
            record is the same one you wrote. Most systems answer with a log that any administrator
            can edit, which is why data integrity is among the most commonly raised findings — and
            among the hardest to close, because closing it means proving a negative about the past.
          </p>

          <div className="mk-grid-3">
            <div className="mk-cell">
              <span className="mk-clause">§11.10(e)</span>
              <h3 className="mk-h3">Chained, not just logged</h3>
              <p>
                Each entry is hashed with the one before it. Editing history breaks every link that
                follows, and the integrity report names the first entry that moved.
              </p>
            </div>
            <div className="mk-cell">
              <span className="mk-clause">§11.50</span>
              <h3 className="mk-h3">Signatures that mean something</h3>
              <p>
                Finalizing a record re-authenticates the signer, records what the signature means,
                and binds it to a digest of the exact content signed.
              </p>
            </div>
            <div className="mk-cell">
              <span className="mk-clause">§6.2 · §6.4</span>
              <h3 className="mk-h3">Competence and calibration</h3>
              <p>
                Authorisations expire on their own. A failed calibration takes the instrument out of
                service without waiting for someone to remember.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Evidence pack: the paper artefact ───────────────────────────── */}
      <section className="mk-section mk-paper" id="evidence">
        <div className="mk-container">
          <span className="mk-clause">§8.4 — Control of records</span>
          <h2 className="mk-h2">The week before an assessment, compressed into a click.</h2>
          <p className="mk-lede">
            Quality managers assemble audit evidence by hand: training records from one folder,
            calibration certificates from another, the deviation register from a spreadsheet.
            Archon generates the whole pack from live data, stamps it with a hash, and records the
            state of your audit trail at the moment it was produced.
          </p>

          <div className="mk-doc">
            <div className="mk-doc-head">
              <p className="mk-doc-title">ISO/IEC 17025 — Evidence Pack</p>
              <p className="mk-doc-sub">
                Malaria Reference Laboratory · period 2025-08-01 to 2026-08-01
              </p>
            </div>

            <div className="mk-doc-rows">
              <div className="mk-doc-row">
                <span>Record integrity statement</span>
                <span>4,182 entries · verified intact</span>
              </div>
              <div className="mk-doc-row">
                <span>Personnel competency register</span>
                <span>14 staff · 41 authorisations</span>
              </div>
              <div className="mk-doc-row">
                <span>Equipment and calibration status</span>
                <span>23 instruments · 0 overdue</span>
              </div>
              <div className="mk-doc-row">
                <span>Controlled document register</span>
                <span>58 SOPs</span>
              </div>
              <div className="mk-doc-row">
                <span>Nonconformity and CAPA register</span>
                <span>9 raised · 7 closed · 7 verified</span>
              </div>
              <div className="mk-doc-row">
                <span>Electronic signature register</span>
                <span>612 signatures</span>
              </div>
              <div className="mk-doc-row">
                <span>Clause-by-clause evidence</span>
                <span>8 clauses · readiness 94%</span>
              </div>
            </div>

            <span className="mk-seal">Sealed · sha256 4f2a…c918</span>
          </div>

          <p className="mk-note">
            Every figure is read from the database at the moment of generation. None of it is typed
            in for the document.
          </p>
        </div>
      </section>

      {/* ── Frameworks ──────────────────────────────────────────────────── */}
      <section className="mk-section" id="frameworks">
        <div className="mk-container">
          <span className="mk-clause">Assessed continuously</span>
          <h2 className="mk-h2">Eight frameworks, scored from your own data.</h2>
          <p className="mk-body">
            Not a questionnaire you fill in. Archon reads what is actually in your laboratory and
            reports where you stand. Requirements that are organisational commitments rather than
            system state are held back for your written attestation, and excluded from the score
            until you make it — so the percentage means something.
          </p>

          <div className="mk-table-wrap">
            <table className="mk-table">
              <thead>
                <tr>
                  <th scope="col">Framework</th>
                  <th scope="col">What Archon evidences</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>ISO/IEC 17025:2017</td>
                  <td>
                    Confidentiality, equipment management, metrological traceability, nonconforming
                    work and corrective action, personnel competence
                  </td>
                </tr>
                <tr>
                  <td>FDA 21 CFR Part 11</td>
                  <td>
                    Computer-generated audit trails, signature manifestations, access controls,
                    authority checks, training records, record copies
                  </td>
                </tr>
                <tr>
                  <td>WHO GLP · OECD GLP</td>
                  <td>Equipment calibration, SOPs, study plans, raw data integrity, archiving</td>
                </tr>
                <tr>
                  <td>ALCOA+</td>
                  <td>
                    All nine attributes — attributable, legible, contemporaneous, original,
                    accurate, complete, consistent, enduring, available
                  </td>
                </tr>
                <tr>
                  <td>ICH Q10</td>
                  <td>Corrective and preventive action, management review inputs</td>
                </tr>
                <tr>
                  <td>ICH E6(R2) GCP</td>
                  <td>Source data integrity and traceability</td>
                </tr>
                <tr>
                  <td>FAIR Data Principles</td>
                  <td>Persistent identifiers, rich metadata, retrievability, provenance</td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* ── Sovereignty ─────────────────────────────────────────────────── */}
      <section className="mk-section" id="sovereignty">
        <div className="mk-container">
          <span className="mk-clause">§4.2 — Confidentiality</span>
          <h2 className="mk-h2">Your data does not leave your server.</h2>
          <p className="mk-body">
            For national reference laboratories, public health programmes and government testing
            facilities, data residency is policy rather than preference — which rules out every
            cloud-only notebook before the conversation starts. Archon is self-hosted by design, and
            the restriction is enforced in the software rather than promised in a contract.
          </p>

          <div className="mk-sov">
            <div className="mk-sov-cell">
              <h3 className="mk-h3">The browser cannot call out</h3>
              <p className="mk-body">
                A content security policy restricts every connection to your own origin. No
                analytics, no fonts from a CDN, no error reporting.
              </p>
              <code>connect-src &apos;self&apos;</code>
            </div>
            <div className="mk-sov-cell">
              <h3 className="mk-h3">Encrypted before it is stored</h3>
              <p className="mk-body">
                Notebook content is encrypted with AES-256-GCM before it reaches PostgreSQL, so a
                database dump without your key is unreadable.
              </p>
              <code>openssl rand -hex 32</code>
            </div>
            <div className="mk-sov-cell">
              <h3 className="mk-h3">Licensing works offline</h3>
              <p className="mk-body">
                Licences are cryptographically signed and verified on your own server. An air-gapped
                deployment needs no connection to anything.
              </p>
            </div>
            <div className="mk-sov-cell">
              <h3 className="mk-h3">The AI assistant is off</h3>
              <p className="mk-body">
                Optional, disabled by default, and able to run against a model you host. If anyone
                turns on the cloud mode, it is reported as a failed control in your evidence pack.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* ── Close ───────────────────────────────────────────────────────── */}
      <section className="mk-section">
        <div className="mk-container">
          <h2 className="mk-h2">Start on the free tier. Upgrade when you have a deadline.</h2>
          <p className="mk-lede">
            The notebook, sample pipeline, inventory, audit trail and electronic signatures are free
            for any laboratory, with no limit on users. A licence adds the ability to assess and
            demonstrate compliance &mdash; which is what you need when an assessment date lands in
            the diary.
          </p>
          <div className="mk-cta-row">
            <Link href="/signup" className="mk-btn mk-btn-primary mk-btn-lg">
              Start free
            </Link>
            <Link href="/pricing" className="mk-btn mk-btn-ghost mk-btn-lg">
              Compare tiers
            </Link>
          </div>
          <p className="mk-note">
            Institutional buyers: we invoice against a purchase order and issue a licence key by
            email. No card required.
          </p>
        </div>
      </section>
    </>
  );
}
