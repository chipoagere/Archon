/**
 * Assessor evidence pack.
 *
 * When an assessor arrives, the laboratory's quality manager needs to hand over
 * a single, coherent, dated body of evidence: what the system is, who used it,
 * what it recorded, whether the record is intact, and how each clause of the
 * standard is met. Assembling that by hand takes days.
 *
 * This module produces it in one pass as a self-contained HTML document that
 * prints cleanly to PDF. It is deliberately dependency-free — no template
 * engine, no headless browser — so it runs anywhere Archon runs, including an
 * air-gapped server.
 *
 * The document is hashed on generation and the hash stored, so a pack presented
 * later can be proven to be the one that was produced.
 */

import { createHash } from "crypto";
import { and, asc, desc, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  auditLog,
  calibrationRecord,
  competency,
  competencyRecord,
  electronicSignature,
  equipment,
  instrumentCheck,
  instrumentCheckResult,
  labSampleType,
  labTest,
  nonconformity,
  capaAction,
  organization,
  project,
  sample,
  sampleResult,
  sampleStage,
  sop,
  user as userTable,
  workflow,
  type StageDefinition,
  type TestReferenceRange,
} from "@/src/lib/db/schema";
import { verifyAuditChain, type ChainVerification } from "@/src/lib/audit/chain";
import {
  anchorChainHead,
  formatFingerprint,
  publicKeyPem,
  type ChainAnchorResult,
} from "@/src/lib/audit/anchor";
import { getCheckAdherence } from "@/src/lib/db/queries/instrument-checks";
import {
  assessReadiness,
  noExternalTransmissionCheck,
  requirementCredit,
  requirementLabel,
  type FrameworkReadiness,
  type OrgReadiness,
  type RequirementState,
} from "./readiness";

export interface EvidencePackOptions {
  organizationId: string;
  /** Framework code, or "ALL" for a combined pack. */
  frameworkCode: string;
  periodStart?: Date;
  periodEnd?: Date;
  /** Whoever clicked "generate" — recorded for accountability, not shown as a contact. */
  generatedByName: string;
  /** Null only for tooling that has no real user context (e.g. a self-check script). */
  generatedByUserId: string | null;
  /** Included on the cover page when supplied. */
  assessorName?: string;
  scopeStatement?: string;
}

export interface GeneratedPack {
  html: string;
  contentHash: string;
  readinessScore: number;
  frameworkName: string;
  title: string;
  summary: Record<string, unknown>;
  chain: ChainVerification;
}

// ──────────────────────────────────────────────────────────────────────────────
// Rendering helpers
// ──────────────────────────────────────────────────────────────────────────────

function esc(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtDate(d: Date | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toISOString().slice(0, 10);
}

function fmtDateTime(d: Date | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toISOString().replace("T", " ").slice(0, 19) + " UTC";
}

/**
 * The badge on one requirement card.
 *
 * `badgeLabel` (see `SYSTEM_CANNOT_FULLY_SATISFY` and the attestation path in
 * `readiness.ts`) overrides the default per-state word precisely where a
 * plain "Satisfied" would claim more than the software actually observed —
 * impartiality, accuracy, consistency, and any other requirement a human
 * attested rather than the system evidencing directly. The colour still
 * follows the underlying state, since a qualified "Satisfied" is still good
 * news; only the word changes.
 */
const STATE_BADGE_CLASS: Record<RequirementState, string> = {
  SATISFIED: "ok",
  PARTIAL: "warn",
  NOT_SATISFIED: "bad",
  MANUAL: "neutral",
};

/**
 * The exact label and colour class a requirement's badge renders as — the
 * single definition the per-card badge, the framework's summary tally, and
 * `requirementCredit`'s scoring all read, so a card's word, its place in the
 * tally, and the percentage it contributed to can never disagree. The label
 * itself comes from `requirementLabel` in readiness.ts — the same function
 * `evidencedScore` uses to decide what credit that label earns.
 */
function badgeFor(req: Pick<FrameworkReadiness["requirements"][number], "state" | "badgeLabel">): {
  cls: string;
  label: string;
} {
  return { cls: STATE_BADGE_CLASS[req.state], label: requirementLabel(req) };
}

function stateBadge(req: Pick<FrameworkReadiness["requirements"][number], "state" | "badgeLabel">): string {
  const { cls, label } = badgeFor(req);
  return `<span class="badge ${cls}">${esc(label)}</span>`;
}

/**
 * The clause tag on a requirement card: the standard's own numbered clause
 * when one is confidently known, or an honest "Theme summary" when the
 * grouping is thematic rather than a single citable clause — never a
 * clause number borrowed from a different standard, and never an invented one.
 */
function clauseTag(clause: string | undefined): string {
  return clause
    ? `<span class="clause-tag">${esc(clause)}</span>`
    : `<span class="badge neutral">Theme summary</span>`;
}

/**
 * A table whose denominator can genuinely be zero — nothing was ever there
 * to evaluate, as distinct from "evaluated, found none". The two read
 * identically as an empty table ("no X in the period") and an assessor
 * cannot tell them apart from that sentence alone; a laboratory that has
 * never used e-signing and a laboratory with a flawless release record both
 * produce an empty amendments table, but only one of them has actually
 * demonstrated anything. Call out the former explicitly as N/A rather than
 * let it read as a clean finding.
 */
function tableOrVacuous(
  denominatorIsZero: boolean,
  vacuousReason: string,
  headers: string[],
  rows: string[][],
  emptyMessage: string,
): string {
  if (denominatorIsZero) {
    return `<p class="empty"><strong>N/A — nothing to evaluate.</strong> ${esc(vacuousReason)}</p>`;
  }
  return table(headers, rows, emptyMessage);
}

function table(headers: string[], rows: string[][], emptyMessage: string): string {
  if (rows.length === 0) {
    return `<p class="empty">${esc(emptyMessage)}</p>`;
  }
  return `<table>
  <thead><tr>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr></thead>
  <tbody>${rows.map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`).join("")}</tbody>
</table>`;
}

// ──────────────────────────────────────────────────────────────────────────────
// Clause citations for the cross-cutting sections (personnel, equipment, …)
//
// These sections are not generated per-framework — they cover the whole
// laboratory's record once. Before this table existed they carried a single
// hardcoded citation each, written for ISO/IEC 17025 and 21 CFR Part 11
// specifically, regardless of which framework the pack actually covered: an
// ISO 15189-only pack still said "ISO/IEC 17025 §6.2" under Personnel. That
// was not a stylistic shortcut, it was a wrong citation in an assessor-facing
// document. The citation shown now depends on which framework(s) this pack
// actually includes, and falls back to an explicit "Theme summary" rather than
// naming a standard that is not part of this pack.
// ──────────────────────────────────────────────────────────────────────────────

type CitationTopic =
  | "personnel"
  | "equipment"
  | "dailyChecks"
  | "capa"
  | "signatures"
  | "receipt"
  | "resultRelease"
  | "criticalResults"
  | "amendments"
  | "internalQc"
  | "externalQc"
  | "dataIntegrity";

// TODO: every §6.4.x citation below (equipment generally, as distinct from
// §6.5's calibration/traceability) is reconstructed from the standard's known
// structure, not read off a licensed copy of ISO 15189:2022. Verify the exact
// sub-clause split before an assessor is handed a pack that cites it.
const TOPIC_CLAUSES: Record<CitationTopic, Partial<Record<string, string>>> = {
  personnel: {
    "ISO-15189": "ISO 15189:2022 §6.2.2",
    "ISO-17025": "ISO/IEC 17025:2017 §6.2",
  },
  equipment: {
    "ISO-15189": "ISO 15189:2022 §6.4, §6.5",
    "ISO-17025": "ISO/IEC 17025:2017 §6.4",
  },
  dailyChecks: {
    "ISO-15189": "ISO 15189:2022 §6.5",
    "ISO-17025": "ISO/IEC 17025:2017 §6.4.10",
  },
  capa: {
    "ISO-15189": "ISO 15189:2022 §7.5, §8.7",
    "ISO-17025": "ISO/IEC 17025:2017 §7.10, §8.7",
  },
  signatures: {
    "FDA-21-CFR-11": "21 CFR Part 11 §11.50, §11.70",
    "ISO-15189": "ISO 15189:2022 §7.4",
  },
  receipt: {
    "ISO-15189": "ISO 15189:2022 §7.2.6",
    "ISO-17025": "ISO/IEC 17025:2017 §7.4",
  },
  resultRelease: {
    "ISO-15189": "ISO 15189:2022 §7.4.1.2",
  },
  criticalResults: {
    "ISO-15189": "ISO 15189:2022 §7.4.1.3",
  },
  amendments: {
    "ISO-15189": "ISO 15189:2022 §7.4.1.8",
  },
  internalQc: {
    "ISO-15189": "ISO 15189:2022 §7.3.7.2",
  },
  externalQc: {
    "ISO-15189": "ISO 15189:2022 §7.3.7.3",
  },
  dataIntegrity: {
    "ISO-15189": "ISO 15189:2022 §7.6, §8.4",
  },
};

/**
 * The citation line under a cross-cutting section heading, for exactly the
 * framework(s) this pack covers. Never falls back to a different standard's
 * clause, and is honest — "Theme summary" — when none of the packed
 * frameworks has a confidently-known clause for this topic.
 */
function topicCitation(frameworkCodes: string[], topic: CitationTopic): string {
  const table = TOPIC_CLAUSES[topic];
  const matches = frameworkCodes
    .map((code) => table[code])
    .filter((v): v is string => !!v);

  if (matches.length === 0) {
    return `<span class="badge neutral">Theme summary</span> — not a numbered clause of the framework(s) covered by this pack.`;
  }
  return matches.join(" · ");
}

const STYLES = `
:root {
  --ink: #111827; --muted: #6b7280; --line: #e5e7eb; --accent: #1d4ed8;
  --ok-bg: #dcfce7; --ok-fg: #14532d;
  --warn-bg: #fef3c7; --warn-fg: #78350f;
  --bad-bg: #fee2e2; --bad-fg: #7f1d1d;
  --neutral-bg: #f1f5f9; --neutral-fg: #334155;
}
* { box-sizing: border-box; }
body {
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: var(--ink); margin: 0; padding: 0; line-height: 1.55; font-size: 13px;
  background: #fff;
}
.page { max-width: 900px; margin: 0 auto; padding: 40px 44px 72px; }
h1 { font-size: 26px; margin: 0 0 6px; letter-spacing: -0.02em; }
h2 {
  font-size: 17px; margin: 40px 0 12px; padding-bottom: 7px;
  border-bottom: 2px solid var(--ink); letter-spacing: -0.01em;
}
h3 { font-size: 14px; margin: 22px 0 8px; }
p { margin: 0 0 10px; }
.sub { color: var(--muted); font-size: 13px; }
.cover { border: 1px solid var(--line); border-radius: 10px; padding: 26px 28px; margin-bottom: 8px; }
.cover-grid { display: grid; grid-template-columns: 180px 1fr; gap: 6px 18px; margin-top: 18px; font-size: 12.5px; }
.cover-grid dt { color: var(--muted); }
.cover-grid dd { margin: 0; font-weight: 500; }
.score-row { display: flex; align-items: baseline; gap: 14px; margin: 22px 0 4px; }
.score { font-size: 46px; font-weight: 700; letter-spacing: -0.03em; line-height: 1; }
.score-label { color: var(--muted); font-size: 13px; }
.meter { height: 8px; border-radius: 4px; background: var(--neutral-bg); overflow: hidden; margin-top: 10px; }
.meter > i { display: block; height: 100%; background: var(--accent); }
table { width: 100%; border-collapse: collapse; margin: 10px 0 16px; font-size: 12px; }
th, td { text-align: left; padding: 7px 9px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { background: #f8fafc; font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
tbody tr:last-child td { border-bottom: none; }
.badge {
  display: inline-block; padding: 2px 9px; border-radius: 999px;
  font-size: 10.5px; font-weight: 600; white-space: nowrap;
}
.badge.ok { background: var(--ok-bg); color: var(--ok-fg); }
.badge.warn { background: var(--warn-bg); color: var(--warn-fg); }
.badge.bad { background: var(--bad-bg); color: var(--bad-fg); }
.badge.neutral { background: var(--neutral-bg); color: var(--neutral-fg); }
.req { border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; margin-bottom: 10px; }
.req-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.req-title { font-weight: 600; font-size: 13.5px; }
.req-section { color: var(--muted); font-size: 11px; text-transform: uppercase; letter-spacing: 0.05em; }
.clause-tag { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-weight: 700; color: var(--accent); letter-spacing: 0; text-transform: none; }
.anchor-box { background: #f8fafc; border: 1px solid var(--line); border-radius: 8px; padding: 14px 16px; margin-top: 14px; }
.anchor-box h4 { margin: 0 0 8px; font-size: 12.5px; }
.contact-box { border: 1px dashed var(--line); border-radius: 8px; padding: 10px 14px; font-size: 12px; color: var(--muted); }
.req-desc { color: var(--muted); margin: 7px 0 9px; font-size: 12px; }
.evidence { background: #f8fafc; border-left: 3px solid var(--accent); padding: 9px 12px; border-radius: 0 5px 5px 0; font-size: 12px; }
.remediation { background: #fffbeb; border-left: 3px solid #d97706; padding: 9px 12px; border-radius: 0 5px 5px 0; font-size: 12px; margin-top: 7px; }
.integrity { border: 2px solid; border-radius: 10px; padding: 18px 20px; margin: 12px 0 18px; }
.integrity.valid { border-color: #16a34a; background: #f0fdf4; }
.integrity.invalid { border-color: #dc2626; background: #fef2f2; }
.integrity h3 { margin: 0 0 8px; font-size: 15px; }
.hash { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10.5px; word-break: break-all; color: var(--muted); }
.empty { color: var(--muted); font-style: italic; font-size: 12px; padding: 10px 0; }
.stat-grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 10px; margin: 12px 0 18px; }
.stat { border: 1px solid var(--line); border-radius: 8px; padding: 12px 14px; }
.stat b { display: block; font-size: 21px; font-weight: 700; letter-spacing: -0.02em; }
.stat span { color: var(--muted); font-size: 11px; }
.foot { margin-top: 44px; padding-top: 14px; border-top: 1px solid var(--line); color: var(--muted); font-size: 11px; }
.toc { columns: 2; column-gap: 32px; font-size: 12.5px; margin: 10px 0 0; padding-left: 18px; }
.toc li { margin-bottom: 3px; }
@media print {
  .page { max-width: none; padding: 0 12mm; }
  h2 { break-after: avoid; }
  /* Deliberately NOT "table { break-inside: avoid }": forcing a table that
     is taller than one page to move in its entirety onto the next page
     leaves most of the preceding page blank. Rows are kept intact instead,
     so a long table (calibration history, audit extract) flows across pages
     the way text does. */
  .req, .integrity { break-inside: avoid; }
  tr { break-inside: avoid; }
  a { text-decoration: none; color: inherit; }
}
`;

/**
 * Evidence text already used once earlier in this pack. Several requirement
 * keys across different standards resolve through the same probe — personnel
 * competency is evidenced the same way whichever standard asks for it — and
 * two cards reading word-for-word identical sentences looks copy-pasted to an
 * assessor even when each citation is individually true. The first
 * requirement to use a given sentence keeps it as written; every later one
 * gets a clause-specific preface appended so the rendered text is never
 * byte-identical between two cards in the same document.
 */
function renderRequirement(
  req: FrameworkReadiness["requirements"][number],
  frameworkName: string,
  seenEvidence: Map<string, number>,
): string {
  const priorUses = seenEvidence.get(req.evidence) ?? 0;
  seenEvidence.set(req.evidence, priorUses + 1);

  const evidenceText =
    priorUses === 0
      ? req.evidence
      : `Assessed here against ${frameworkName} ${req.clause ?? req.section}. ${req.evidence}`;

  return `<div class="req">
  <div class="req-head">
    <div>
      <div class="req-section">${clauseTag(req.clause)} ${esc(req.section)}</div>
      <div class="req-title">${esc(req.title)}</div>
    </div>
    ${stateBadge(req)}
  </div>
  <div class="req-desc">${esc(req.description)}</div>
  <div class="evidence"><strong>Evidence:</strong> ${esc(evidenceText)}${
    req.attestationNote ? ` <em>(${esc(req.attestationNote)})</em>` : ""
  }</div>
  ${
    req.remediation
      ? `<div class="remediation"><strong>Action required:</strong> ${esc(req.remediation)}</div>`
      : ""
  }
</div>`;
}

/**
 * A framework's headline number in the pack is `fw.evidencedScore`, not
 * `fw.score` — see that field's doc comment on `FrameworkReadiness`. An item
 * still awaiting laboratory attestation is, from an assessor's seat, simply
 * not yet evidenced, and the denominator here says so rather than quietly
 * excusing it. `assessReadiness` computes this once, which is also what the
 * live accreditation dashboard reads — the two can never disagree.
 */
/** How a scoring weight reads in one short, assessor-facing phrase. */
function weightPhrase(weight: number): string {
  if (weight === 1) return "full credit";
  if (weight === 0) return "no credit";
  return `${Math.round(weight * 100)}% credit`;
}

function renderFramework(
  fw: FrameworkReadiness,
  seenEvidence: Map<string, number>,
): string {
  const score = fw.evidencedScore;

  // Tally by the exact label each card's badge actually shows — never by the
  // underlying state alone — and credit it exactly as `requirementCredit`
  // (readiness.ts) scores it. A qualifying label like "Supported by system
  // controls" must cost the same credit here as it costs the percentage
  // above; crediting by the underlying SATISFIED state instead is exactly
  // how a tally and a score used to disagree. `reconciles` is asserted, not
  // assumed: see the test of the same name.
  const tally = new Map<string, { count: number; weight: number }>();
  for (const req of fw.requirements) {
    const label = requirementLabel(req);
    const weight = requirementCredit(req);
    const existing = tally.get(label);
    if (existing) existing.count += 1;
    else tally.set(label, { count: 1, weight });
  }

  const tallyLine = [...tally.entries()]
    .map(([label, { count, weight }]) => `${count} “${esc(label)}” (${weightPhrase(weight)})`)
    .join(" · ");

  return `<h2>${esc(fw.name)} — clause-by-clause evidence</h2>
<div class="score-row">
  <div class="score">${score}%</div>
  <div class="score-label">
    ${tallyLine}
  </div>
</div>
<div class="meter"><i style="width:${score}%"></i></div>
<p class="sub">
  Scored against all ${fw.total} requirements of this standard, credited by the exact label shown on each
  card below — not by a state hidden underneath it: "Satisfied" earns full credit, "Partial" and "Supported
  by system controls" each earn 50% credit (part of the claim is not system-evidenced, so it cannot earn
  full credit just for carrying an otherwise-passing state), "Not satisfied" and an unattested "Laboratory
  attestation" earn no credit until the laboratory records one. The tally above states each label's credit
  so the percentage and the tally can never disagree.
</p>
${fw.requirements.map((req) => renderRequirement(req, fw.name, seenEvidence)).join("\n")}`;
}

/**
 * The contact line on the cover page.
 *
 * Deliberately never the account email of whoever clicked "generate" — see
 * `EvidencePackOptions`. This pack is a record of the laboratory, and the
 * laboratory's own declared contact is what belongs on it; an assessor
 * following up on this document should reach the institution, not happen to
 * reach whichever staff member was at the keyboard that day. When the
 * laboratory has not yet set one (Settings → General), the cover says so
 * plainly rather than silently falling back to a personal address.
 */
function labContactLine(org: { contactEmail: string | null; contactAddress: string | null } | undefined): string {
  if (!org || (!org.contactEmail && !org.contactAddress)) {
    return `<span class="sub">Not configured — set one under Settings → General</span>`;
  }
  return [org.contactEmail, org.contactAddress].filter(Boolean).map((v) => esc(v)).join(" · ");
}

/**
 * The external anchor: a signature over the chain head produced at generation
 * time, using a keypair whose public half is meant to leave the system. The
 * instruction here is addressed to the human holding the pack, not to the
 * software — it is what makes the anchor actually external rather than just
 * another row in the same database the chain lives in.
 */
function renderAnchorBox(anchor: ChainAnchorResult | null): string {
  if (!anchor) {
    return `<div class="anchor-box"><p class="sub" style="margin:0">No audit entries exist yet, so there is nothing to anchor.</p></div>`;
  }
  const fingerprint = formatFingerprint(anchor.publicKeyFingerprint);
  const pem = publicKeyPem(anchor.publicKeyB64);
  return `<div class="anchor-box">
  <h4>External anchor</h4>
  <p class="sub" style="margin-bottom:8px">
    The chain head above is signed with this laboratory's own anchor key, generated and held by this
    deployment. The chain head and the signature below are, together, the actual evidence that this trail
    was not altered after this pack was produced — so the thing to keep outside this system is <strong>this
    pack itself</strong> (a copy of this document, as downloaded, including the chain head and signature
    on this page), not a single field copied out of it. Store that copy somewhere this deployment's
    database cannot reach it — your quality file, a printed record, an auditor's own storage, or lodged
    with your accreditation body — so that this attestation can be verified independently even if this
    database were later compromised.
  </p>
  <p class="hash" style="margin-bottom:4px"><strong>Anchored:</strong> ${esc(fmtDateTime(anchor.anchoredAt))}</p>
  <p class="hash" style="margin-bottom:4px"><strong>Public key fingerprint:</strong> ${esc(fingerprint)}</p>
  <p class="hash" style="margin-bottom:8px"><strong>Signature (Ed25519, base64):</strong> ${esc(anchor.signature)}</p>
  <p class="hash" style="margin-bottom:4px"><strong>Exact bytes signed:</strong> ${esc(anchor.message)}</p>
  <p class="hash" style="margin-bottom:8px; white-space:pre-wrap"><strong>Public key (PEM):</strong><br>${esc(pem)}</p>
  <p class="sub" style="margin-bottom:4px"><strong>How to verify independently</strong> (no Archon, no database access — only
    the text of this page and a tool that can check an Ed25519 signature, e.g. OpenSSL 3.0+):</p>
  <p class="hash" style="margin-bottom:0; white-space:pre-wrap">1. Save the public key PEM above, exactly as printed, to anchor_public_key.pem
2. Save the exact bytes signed above to message.txt with NO trailing newline:
   printf '%s' "&lt;paste the exact bytes signed&gt;" &gt; message.txt
3. Base64-decode the signature above to signature.bin (OpenSSL's own base64
   decoder needs -A here to treat the whole value as one blob rather than
   expecting 64-column-wrapped lines; the Unix "base64" tool shown below does
   not need the equivalent flag):
   echo "&lt;paste the signature (base64)&gt;" | base64 -d &gt; signature.bin
   (or: openssl base64 -d -A -in signature.b64 -out signature.bin)
4. Verify:
   openssl pkeyutl -verify -rawin \
     -in message.txt \
     -sigfile signature.bin \
     -pubin -inkey anchor_public_key.pem
   → "Signature Verified Successfully" confirms this exact message was signed by this exact key.</p>
</div>`;
}

// ──────────────────────────────────────────────────────────────────────────────
// Generation
// ──────────────────────────────────────────────────────────────────────────────

export async function generateEvidencePack(opts: EvidencePackOptions): Promise<GeneratedPack> {
  const { organizationId, frameworkCode } = opts;
  const periodEnd = opts.periodEnd ?? new Date();
  const periodStart = opts.periodStart ?? new Date(periodEnd.getTime() - 365 * 24 * 60 * 60 * 1000);

  const [org] = await db
    .select({
      name: organization.name,
      slug: organization.slug,
      createdAt: organization.createdAt,
      contactEmail: organization.contactEmail,
      contactAddress: organization.contactAddress,
    })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1);

  const [
    readiness,
    chain,
    sops,
    equipmentRows,
    calibrations,
    dailyChecks,
    checkAdherence,
    competencies,
    competencyRecords,
    ncs,
    signatures,
    auditExtract,
    auditTotals,
    sampleRejections,
    sampleReceiptTotals,
    criticalResults,
    orgWorkflows,
    gateStageRows,
    orgLabTests,
  ] = await Promise.all([
      assessReadiness(organizationId),
      verifyAuditChain(organizationId),

      db
        .select({
          title: sop.title,
          category: sop.category,
          version: sop.version,
          updatedAt: sop.updatedAt,
        })
        .from(sop)
        .where(eq(sop.organizationId, organizationId))
        .orderBy(asc(sop.title)),

      db
        .select({
          name: equipment.name,
          model: equipment.model,
          serialNumber: equipment.serialNumber,
          status: equipment.status,
          requiresCalibration: equipment.requiresCalibration,
          lastCalibrationDate: equipment.lastCalibrationDate,
          nextCalibrationDate: equipment.nextCalibrationDate,
        })
        .from(equipment)
        .where(eq(equipment.organizationId, organizationId))
        .orderBy(asc(equipment.name)),

      db
        .select({
          equipmentName: equipment.name,
          performedAt: calibrationRecord.performedAt,
          nextDueAt: calibrationRecord.nextDueAt,
          result: calibrationRecord.result,
          certificateNumber: calibrationRecord.certificateNumber,
          traceableTo: calibrationRecord.traceableTo,
          performedByExternal: calibrationRecord.performedByExternal,
          uncertainty: calibrationRecord.measurementUncertainty,
        })
        .from(calibrationRecord)
        .innerJoin(equipment, eq(calibrationRecord.equipmentId, equipment.id))
        .where(eq(calibrationRecord.organizationId, organizationId))
        .orderBy(desc(calibrationRecord.performedAt))
        .limit(200),

      // Intermediate checks — ISO/IEC 17025 6.4.10. The assessor wants the
      // daily record, not just the annual certificate, so the pack carries a
      // window of actual readings.
      db
        .select({
          equipmentName: equipment.name,
          checkName: instrumentCheck.name,
          unit: instrumentCheck.unit,
          targetValue: instrumentCheck.targetValue,
          tolerance: instrumentCheck.tolerance,
          referenceStandard: instrumentCheck.referenceStandard,
          checkDate: instrumentCheckResult.checkDate,
          value: instrumentCheckResult.value,
          deviation: instrumentCheckResult.deviation,
          outcome: instrumentCheckResult.outcome,
          correctiveAction: instrumentCheckResult.correctiveAction,
          performedByName: userTable.name,
        })
        .from(instrumentCheckResult)
        .innerJoin(instrumentCheck, eq(instrumentCheckResult.checkId, instrumentCheck.id))
        .innerJoin(equipment, eq(instrumentCheckResult.equipmentId, equipment.id))
        .leftJoin(userTable, eq(instrumentCheckResult.performedBy, userTable.id))
        .where(eq(instrumentCheckResult.organizationId, organizationId))
        .orderBy(desc(instrumentCheckResult.checkDate), asc(equipment.name))
        .limit(200),

      getCheckAdherence(organizationId, 30),

      db
        .select({ id: competency.id, name: competency.name, category: competency.category })
        .from(competency)
        .where(eq(competency.organizationId, organizationId))
        .orderBy(asc(competency.name)),

      db
        .select({
          competencyName: competency.name,
          holderName: userTable.name,
          holderEmail: userTable.email,
          status: competencyRecord.status,
          assessedAt: competencyRecord.assessedAt,
          validUntil: competencyRecord.validUntil,
          assessedById: competencyRecord.assessedBy,
        })
        .from(competencyRecord)
        .innerJoin(competency, eq(competencyRecord.competencyId, competency.id))
        .innerJoin(userTable, eq(competencyRecord.userId, userTable.id))
        .where(eq(competencyRecord.organizationId, organizationId))
        .orderBy(asc(userTable.name)),

      // Corrective actions are counted with a real left join and GROUP BY.
      // Written as an inline `sql` subquery, the interpolated columns emitted
      // unqualified names — `WHERE "nonconformity_id" = "id"` bound "id" to
      // capa_action's own id rather than the outer nonconformity, so the count
      // was silently always zero.
      db
        .select({
          reference: nonconformity.reference,
          title: nonconformity.title,
          severity: nonconformity.severity,
          status: nonconformity.status,
          source: nonconformity.source,
          detectedAt: nonconformity.detectedAt,
          dueAt: nonconformity.dueAt,
          closedAt: nonconformity.closedAt,
          rootCause: nonconformity.rootCause,
          effectivenessVerified: nonconformity.effectivenessVerified,
          actionCount: sql<number>`COUNT(${capaAction.id})::int`,
        })
        .from(nonconformity)
        .leftJoin(capaAction, eq(capaAction.nonconformityId, nonconformity.id))
        .where(eq(nonconformity.organizationId, organizationId))
        .groupBy(nonconformity.id)
        .orderBy(desc(nonconformity.detectedAt)),

      db
        .select({
          signerName: electronicSignature.signerName,
          signerRole: electronicSignature.signerRole,
          meaning: electronicSignature.meaning,
          resourceType: electronicSignature.resourceType,
          resourceId: electronicSignature.resourceId,
          statement: electronicSignature.statement,
          signedAt: electronicSignature.signedAt,
          contentHash: electronicSignature.contentHash,
          invalidatedAt: electronicSignature.invalidatedAt,
          invalidatedBy: electronicSignature.invalidatedBy,
          invalidationReason: electronicSignature.invalidationReason,
        })
        .from(electronicSignature)
        .where(eq(electronicSignature.organizationId, organizationId))
        .orderBy(desc(electronicSignature.signedAt))
        .limit(500),

      db
        .select({
          chainIndex: auditLog.chainIndex,
          timestamp: auditLog.timestamp,
          userName: userTable.name,
          action: auditLog.action,
          resourceType: auditLog.resourceType,
          entryHash: auditLog.entryHash,
        })
        .from(auditLog)
        .leftJoin(userTable, eq(auditLog.userId, userTable.id))
        .where(
          and(
            eq(auditLog.organizationId, organizationId),
            gte(auditLog.timestamp, periodStart),
            lte(auditLog.timestamp, periodEnd),
            // Record-changing events only — a VIEW generates no durable
            // change for an assessor to inspect, and at real usage volumes
            // VIEW rows otherwise crowd every mutation out of the 100-row
            // extract. Views are summarised as a count below instead.
            sql`${auditLog.action} <> 'VIEW'`,
          ),
        )
        .orderBy(desc(auditLog.timestamp))
        .limit(100),

      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          mutations: sql<number>`COUNT(*) FILTER (WHERE ${auditLog.action} <> 'VIEW')::int`,
        })
        .from(auditLog)
        .where(
          and(
            eq(auditLog.organizationId, organizationId),
            gte(auditLog.timestamp, periodStart),
            lte(auditLog.timestamp, periodEnd),
          ),
        ),

      // Sample receipt and rejection — the laboratory's own accept/reject
      // quality gate (see `rejectSampleAction`), not a module built for this
      // pack. A sample stopped here never received a result, which is exactly
      // what an assessor asking about specimen acceptance criteria wants shown.
      db
        .select({
          externalId: sample.externalId,
          sampleTypeName: labSampleType.name,
          stageKey: sampleStage.stageKey,
          reason: sampleStage.notes,
          rejectedAt: sampleStage.completedAt,
          rejectedByName: userTable.name,
          receivedAt: sample.createdAt,
        })
        .from(sample)
        .innerJoin(project, eq(sample.projectId, project.id))
        .innerJoin(
          sampleStage,
          and(eq(sampleStage.sampleId, sample.id), eq(sampleStage.status, "REJECTED")),
        )
        .leftJoin(labSampleType, eq(sample.sampleTypeId, labSampleType.id))
        .leftJoin(userTable, eq(sampleStage.completedBy, userTable.id))
        .where(
          and(
            eq(project.organizationId, organizationId),
            gte(sample.createdAt, periodStart),
            lte(sample.createdAt, periodEnd),
          ),
        )
        .orderBy(desc(sampleStage.completedAt))
        .limit(200),

      db
        .select({
          total: sql<number>`COUNT(*)::int`,
          rejected: sql<number>`COUNT(*) FILTER (WHERE ${sample.status} = 'REJECTED')::int`,
        })
        .from(sample)
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(
          and(
            eq(project.organizationId, organizationId),
            gte(sample.createdAt, periodStart),
            lte(sample.createdAt, periodEnd),
          ),
        ),

      // Critical results — ISO 15189 §7.4.1.3. Archon flags a value as
      // CRITICAL_LOW/CRITICAL_HIGH against the range applied at entry, but
      // has no separate module for recording that a clinician was actually
      // telephoned; the table below is the honest record of what the system
      // can attest (the flag and when the value was entered), not proof of
      // notification.
      db
        .select({
          externalId: sample.externalId,
          testName: sampleResult.testName,
          flag: sampleResult.flag,
          valueNumeric: sampleResult.valueNumeric,
          valueText: sampleResult.valueText,
          unit: sampleResult.unit,
          enteredAt: sampleResult.enteredAt,
        })
        .from(sampleResult)
        .innerJoin(sample, eq(sampleResult.sampleId, sample.id))
        .where(
          and(
            eq(sampleResult.organizationId, organizationId),
            inArray(sampleResult.flag, ["CRITICAL_LOW", "CRITICAL_HIGH"]),
            gte(sampleResult.enteredAt, periodStart),
            lte(sampleResult.enteredAt, periodEnd),
          ),
        )
        .orderBy(desc(sampleResult.enteredAt))
        .limit(200),

      // Which stages are a quality gate (`allowReject`) is a property of the
      // workflow, not the sample — fetched once per org and matched against
      // actual stage rows in JS rather than attempted as a jsonb predicate.
      db
        .select({ id: workflow.id, stages: workflow.stages })
        .from(workflow)
        .where(eq(workflow.organizationId, organizationId)),

      // A sample "received and checked" is one whose workflow actually ran it
      // through a gate stage to a decision (COMPLETED = passed, REJECTED =
      // stopped) — not merely imported or sitting pre-gate. Distinct from
      // `sampleRejections`/`sampleReceiptTotals` above, which count every
      // sample row regardless of whether a gate exists or was reached.
      db
        .select({
          sampleId: sample.id,
          workflowId: sample.workflowId,
          stageKey: sampleStage.stageKey,
          status: sampleStage.status,
        })
        .from(sampleStage)
        .innerJoin(sample, eq(sampleStage.sampleId, sample.id))
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(
          and(
            eq(project.organizationId, organizationId),
            inArray(sampleStage.status, ["COMPLETED", "REJECTED"]),
            gte(sample.createdAt, periodStart),
            lte(sample.createdAt, periodEnd),
          ),
        ),

      // Whether this laboratory has configured any critical range at all —
      // section 11 is honestly N/A, not a clean "none found", for a lab that
      // has never defined one.
      db
        .select({ referenceRanges: labTest.referenceRanges })
        .from(labTest)
        .where(and(eq(labTest.organizationId, organizationId), eq(labTest.active, true))),
    ]);

  // Which lab id a SAMPLE_REPORT signature's resourceId refers to — fetched
  // separately because it depends on which signatures came back above.
  const reportSampleIds = [
    ...new Set(
      signatures
        .filter((s) => s.resourceType === "SAMPLE_REPORT")
        .map((s) => s.resourceId),
    ),
  ];
  const reportSamples = reportSampleIds.length
    ? await db
        .select({ id: sample.id, externalId: sample.externalId })
        .from(sample)
        .where(inArray(sample.id, reportSampleIds))
    : [];
  const sampleExternalIdById = new Map(reportSamples.map((s) => [s.id, s.externalId]));

  const resultAuthorisations = signatures.filter(
    (s) => s.meaning === "VERIFICATION" && !s.invalidatedAt,
  );
  const reportAmendments = signatures.filter((s) => !!s.invalidatedAt);

  const invalidatorIds = [
    ...new Set(reportAmendments.map((s) => s.invalidatedBy).filter((id): id is string => !!id)),
  ];
  const invalidators = invalidatorIds.length
    ? await db
        .select({ id: userTable.id, name: userTable.name })
        .from(userTable)
        .where(inArray(userTable.id, invalidatorIds))
    : [];
  const invalidatorNameById = new Map(invalidators.map((u) => [u.id, u.name]));

  // Which (workflowId, stageKey) pairs are an actual accept/reject quality
  // gate — a property of the workflow's stage definitions, not of any one
  // sample. See `gateStageRows`'s own comment for why this can't be a SQL
  // predicate against the jsonb column directly.
  const gateStageKeysByWorkflow = new Map<string, Set<string>>(
    orgWorkflows.map((w) => [
      w.id,
      new Set((w.stages as StageDefinition[]).filter((s) => s.allowReject).map((s) => s.key)),
    ]),
  );
  const gateCheckedSampleIds = new Set(
    gateStageRows
      .filter((r) => r.workflowId != null && gateStageKeysByWorkflow.get(r.workflowId)?.has(r.stageKey))
      .map((r) => r.sampleId),
  );
  const gateRejectedSampleIds = new Set(
    gateStageRows
      .filter(
        (r) =>
          r.status === "REJECTED" &&
          r.workflowId != null &&
          gateStageKeysByWorkflow.get(r.workflowId)?.has(r.stageKey),
      )
      .map((r) => r.sampleId),
  );
  const gateCheckedCount = gateCheckedSampleIds.size;
  const gateRejectedCount = gateRejectedSampleIds.size;

  const anyCriticalRangeConfigured = orgLabTests.some((t) =>
    (t.referenceRanges as TestReferenceRange[]).some(
      (rr) => rr.criticalLow != null || rr.criticalHigh != null,
    ),
  );

  // The anchor is produced as part of generating the pack — it is the pack's
  // own timestamp on the chain, not a standing record checked on every page
  // load. A chain with no entries yet has nothing to anchor.
  const anchor = await anchorChainHead(organizationId, chain, opts.generatedByUserId);

  const frameworks =
    frameworkCode === "ALL"
      ? readiness.frameworks
      : readiness.frameworks.filter((f) => f.code === frameworkCode);

  const frameworkCodes = frameworks.map((fw) => fw.code);
  const frameworkName = frameworkCode === "ALL" ? "All frameworks" : (frameworks[0]?.name ?? frameworkCode);

  // The headline is the weakest of the frameworks this pack actually covers —
  // never a mean, and never a number any single included framework exceeds.
  // Averaging would let a laboratory that is strong on one adopted standard
  // and weak on another present a blended figure that overstates the weak
  // one, which is precisely what an assessor reading "the" readiness number
  // should not be shown. For an "ALL frameworks" pack this is exactly
  // `readiness.lowestFramework` — the same figure, the same label, that the
  // live dashboard shows, computed once in `assessReadiness` so the two can
  // never disagree. A pack scoped to one framework is trivially its own
  // lowest, which is also its only, framework.
  let lowestInPack: { code: string; name: string; score: number } | null = null;
  for (const fw of frameworks) {
    if (lowestInPack === null || fw.evidencedScore < lowestInPack.score) {
      lowestInPack = { code: fw.code, name: fw.name, score: fw.evidencedScore };
    }
  }
  const readinessScore = lowestInPack?.score ?? 0;

  const title = `${frameworkName} — Evidence Pack`;
  const generatedAt = new Date();
  const f = readiness.facts;

  // ── Sections ────────────────────────────────────────────────────────────────

  const integritySection = `<h2>1. Record integrity statement</h2>
<p class="sub">${topicCitation(frameworkCodes, "dataIntegrity")} — control of data and information management, and control of records.</p>
<div class="integrity ${chain.valid ? "valid" : "invalid"}">
  <h3>${chain.valid ? "The audit trail is intact." : "The audit trail integrity check FAILED."}</h3>
  <p>${
    chain.valid
      ? `All ${chain.verifiedEntries.toLocaleString()} chained audit entries were re-hashed at the time this pack was generated and every entry links correctly to its predecessor. No record has been altered, back-dated or removed since it was written.`
      : `${chain.breaks.length} break(s) were detected in the audit chain. Records may have been altered or removed outside the application. Each break is listed below and must be investigated before this pack is relied upon.`
  }</p>
  <p class="sub" style="margin-bottom:0">
    Entries examined: <strong>${chain.totalEntries.toLocaleString()}</strong> ·
    Verified: <strong>${chain.verifiedEntries.toLocaleString()}</strong> ·
    Period covered: <strong>${fmtDate(chain.firstEntryAt)} to ${fmtDate(chain.lastEntryAt)}</strong>
  </p>
  <p class="hash" style="margin-top:10px;margin-bottom:0">
    Chain head (entry #${chain.headIndex ?? "—"}): ${esc(chain.head ?? "no chained entries")}
  </p>
</div>
${
  chain.breaks.length > 0
    ? table(
        ["Chain #", "Type", "Timestamp", "Detail"],
        chain.breaks.map((b) => [
          esc(b.chainIndex ?? "—"),
          `<span class="badge bad">${esc(b.kind)}</span>`,
          esc(fmtDateTime(b.timestamp)),
          esc(b.detail),
        ]),
        "",
      )
    : ""
}
<p class="sub">
  Verification method: each entry stores <code>SHA-256(previous entry hash || canonical entry content)</code>.
  Recomputing the chain detects any modification, deletion or insertion. The chain head above pins the state of
  the record at generation time — retain it to prove this pack was produced against this trail.
</p>
${renderAnchorBox(anchor)}`;

  // Computed once, from the facts already collected, and read by name below —
  // see `noExternalTransmissionCheck`'s doc comment for exactly what it
  // checks. The claim is only ever printed as a positive statement when this
  // passes; when it does not, the row names what is actually transmitting.
  const noExitTransmission = noExternalTransmissionCheck(f);

  const overviewSection = `<h2>2. Scope and system overview</h2>
<div class="stat-grid">
  <div class="stat"><b>${f.memberCount}</b><span>Authorised users</span></div>
  <div class="stat"><b>${f.notebookCount.toLocaleString()}</b><span>Notebook records</span></div>
  <div class="stat"><b>${f.sampleCount.toLocaleString()}</b><span>Sample records</span></div>
  <div class="stat"><b>${f.projectCount}</b><span>Projects</span></div>
  <div class="stat"><b>${f.sopCount}</b><span>Controlled SOPs</span></div>
  <div class="stat"><b>${f.equipmentCount}</b><span>Registered instruments</span></div>
  <div class="stat"><b>${f.signatureCount}</b><span>Electronic signatures</span></div>
  <div class="stat"><b>${(auditTotals[0]?.total ?? 0).toLocaleString()}</b><span>Audit entries in period</span></div>
</div>
<p>
  ${esc(opts.scopeStatement ?? `This pack covers all laboratory records held in Archon for ${org?.name ?? "the organisation"} for the period stated on the cover.`)}
</p>
<h3>Technical controls in force</h3>
${table(
  ["Control", "State"],
  [
    ["Tamper-evident audit trail (SHA-256 chained)", chain.valid ? `<span class="badge ok">Active and verified</span>` : `<span class="badge bad">Verification failed</span>`],
    ["Immutable record finalization", `<span class="badge ok">Enforced</span>`],
    ["Role-based access control", `<span class="badge ok">Enforced (${f.adminCount} administrator(s))</span>`],
    ["Tenant isolation on every query", `<span class="badge ok">Enforced</span>`],
    ["Field-level encryption at rest (AES-256-GCM)", f.encryptionEnabled ? `<span class="badge ok">Enabled</span>` : `<span class="badge warn">Not enabled</span>`],
    [
      "No patient data leaves this deployment",
      noExitTransmission.passes
        ? `<span class="badge ok">Verified — AI assistant local/off, no active webhook, no outbound connector</span>`
        : `<span class="badge bad">NOT CURRENT — ${esc(noExitTransmission.reasons.join("; "))}</span>`,
    ],
    ["Electronic signatures with content binding", f.signatureCount > 0 ? `<span class="badge ok">In use (${f.signatureCount})</span>` : `<span class="badge neutral">Available, not yet used</span>`],
  ],
  "",
)}`;

  const personnelSection = `<h2>3. Personnel competency register</h2>
<p class="sub">${topicCitation(frameworkCodes, "personnel")} — the laboratory must demonstrate that personnel performing an activity are authorised and competent to do so.</p>
${table(
  ["Staff member", "Competency", "Status", "Assessed", "Valid until"],
  competencyRecords.map((r) => {
    const expired = r.validUntil && new Date(r.validUntil) < new Date();
    const badge =
      r.status === "COMPETENT" && !expired
        ? `<span class="badge ok">Competent</span>`
        : expired || r.status === "EXPIRED"
          ? `<span class="badge bad">Expired</span>`
          : `<span class="badge warn">${esc(r.status.replace(/_/g, " ").toLowerCase())}</span>`;
    return [
      `${esc(r.holderName)}<br><span class="sub">${esc(r.holderEmail)}</span>`,
      esc(r.competencyName),
      badge,
      esc(fmtDate(r.assessedAt)),
      esc(fmtDate(r.validUntil)),
    ];
  }),
  "No competency records exist. Define the competencies your laboratory authorises and record an assessment for each analyst.",
)}
<p class="sub">${competencies.length} competenc(ies) defined · ${f.competentRecordCount} current authorisation(s) · ${f.expiredCompetencyCount} expired</p>`;

  const equipmentSection = `<h2>4. Equipment and calibration status</h2>
<p class="sub">${topicCitation(frameworkCodes, "equipment")} — equipment affecting results must be calibrated on a defined interval with metrological traceability.</p>
${table(
  ["Instrument", "Model / serial", "Calibration required", "Last calibrated", "Next due", "Status"],
  equipmentRows.map((e) => {
    const overdue = e.requiresCalibration && (!e.nextCalibrationDate || new Date(e.nextCalibrationDate) < new Date());
    return [
      esc(e.name),
      `${esc(e.model ?? "—")}${e.serialNumber ? `<br><span class="sub">S/N ${esc(e.serialNumber)}</span>` : ""}`,
      e.requiresCalibration ? "Yes" : "No",
      esc(fmtDate(e.lastCalibrationDate)),
      esc(fmtDate(e.nextCalibrationDate)),
      !e.requiresCalibration
        ? `<span class="badge neutral">Not applicable</span>`
        : overdue
          ? `<span class="badge bad">Overdue</span>`
          : `<span class="badge ok">In calibration</span>`,
    ];
  }),
  "No equipment is registered.",
)}
<h3>Calibration records</h3>
${table(
  ["Instrument", "Performed", "Result", "Certificate", "Traceable to", "Uncertainty", "Next due"],
  calibrations.map((c) => [
    esc(c.equipmentName),
    esc(fmtDate(c.performedAt)),
    c.result === "PASS" || c.result === "PASS_WITH_ADJUSTMENT"
      ? `<span class="badge ok">${esc(c.result.replace(/_/g, " "))}</span>`
      : `<span class="badge bad">${esc(c.result.replace(/_/g, " "))}</span>`,
    `${esc(c.certificateNumber ?? "—")}${c.performedByExternal ? `<br><span class="sub">${esc(c.performedByExternal)}</span>` : ""}`,
    esc(c.traceableTo ?? "—"),
    esc(c.uncertainty ?? "—"),
    esc(fmtDate(c.nextDueAt)),
  ]),
  "No calibration records exist.",
)}
<h3>Daily instrument checks</h3>
<p class="sub">${topicCitation(frameworkCodes, "dailyChecks")} — intermediate checks maintaining confidence in equipment performance between calibrations. Adherence over the last 30 days: ${checkAdherence.performed} of ${checkAdherence.expected} expected check(s), ${checkAdherence.expected === 0 ? "N/A — none has fallen due yet" : `${checkAdherence.percent}%`}.</p>
${table(
  ["Day", "Instrument", "Check", "Acceptance criteria", "Reading", "Outcome", "Performed by"],
  dailyChecks.map((c) => [
    esc(c.checkDate),
    esc(c.equipmentName),
    `${esc(c.checkName)}${c.referenceStandard ? `<br><span class="sub">${esc(c.referenceStandard)}</span>` : ""}`,
    c.targetValue !== null && c.tolerance !== null
      ? esc(`${c.targetValue} ± ${c.tolerance}${c.unit ? ` ${c.unit}` : ""}`)
      : "Pass / fail",
    c.value !== null
      ? `${esc(String(c.value))}${c.unit ? ` ${esc(c.unit)}` : ""}${
          c.deviation !== null
            ? `<br><span class="sub">${esc(`${c.deviation > 0 ? "+" : ""}${Number(c.deviation.toFixed(6))}`)}</span>`
            : ""
        }`
      : "—",
    c.outcome === "PASS"
      ? `<span class="badge ok">Pass</span>`
      : c.outcome === "MARGINAL"
        ? `<span class="badge warn">Marginal</span>`
        : `<span class="badge bad">Fail</span>${c.correctiveAction ? `<br><span class="sub">${esc(c.correctiveAction)}</span>` : ""}`,
    esc(c.performedByName ?? "—"),
  ]),
  "No daily instrument checks have been recorded. An annual calibration certificate shows the instrument was true on the day it was calibrated; assessors commonly ask what demonstrates it was true on the day the result was produced.",
)}`;

  const sopSection = `<h2>5. Controlled document register</h2>
${table(
  ["Standard operating procedure", "Category", "Version", "Last revised"],
  sops.map((s) => [esc(s.title), esc(s.category ?? "—"), esc(s.version ?? "—"), esc(fmtDate(s.updatedAt))]),
  "No standard operating procedures are held in the system.",
)}`;

  const capaSection = `<h2>6. Nonconformity and corrective action register</h2>
<p class="sub">${topicCitation(frameworkCodes, "capa")} — nonconforming work must be identified, controlled, and corrected with verified effectiveness.</p>
${table(
  ["Ref", "Title", "Severity", "Source", "Detected", "Due", "Status", "Actions", "Effectiveness"],
  ncs.map((n) => [
    esc(n.reference),
    esc(n.title),
    n.severity === "CRITICAL" || n.severity === "MAJOR"
      ? `<span class="badge bad">${esc(n.severity)}</span>`
      : `<span class="badge warn">${esc(n.severity)}</span>`,
    esc(n.source.replace(/_/g, " ").toLowerCase()),
    esc(fmtDate(n.detectedAt)),
    esc(fmtDate(n.dueAt)),
    n.status === "CLOSED"
      ? `<span class="badge ok">Closed</span>`
      : `<span class="badge warn">${esc(n.status.replace(/_/g, " ").toLowerCase())}</span>`,
    esc(n.actionCount),
    n.effectivenessVerified ? `<span class="badge ok">Verified</span>` : `<span class="badge neutral">Pending</span>`,
  ]),
  "The nonconformity register is empty. Assessors expect a functioning quality system to surface and close issues; an empty register is itself commonly raised as a finding.",
)}`;

  const signatureSection = `<h2>7. Electronic signature register</h2>
<p class="sub">${topicCitation(frameworkCodes, "signatures")} — each signature records the signer, the meaning of the signature, the time of signing, and a digest binding it to the exact content signed.</p>
${table(
  ["Signed", "Signatory", "Role", "Meaning", "Record", "Content digest", "Status"],
  signatures.map((s) => [
    esc(fmtDateTime(s.signedAt)),
    esc(s.signerName),
    esc(s.signerRole),
    `<span class="badge neutral">${esc(s.meaning)}</span>`,
    `${esc(s.resourceType)}<br><span class="sub">${esc(s.resourceId.slice(0, 8))}…</span>`,
    `<span class="hash">${esc(s.contentHash.slice(0, 24))}…</span>`,
    s.invalidatedAt ? `<span class="badge bad">Invalidated</span>` : `<span class="badge ok">Valid</span>`,
  ]),
  "No electronic signatures have been captured.",
)}`;

  const auditViewCount = Math.max(
    0,
    (auditTotals[0]?.total ?? 0) - (auditTotals[0]?.mutations ?? 0),
  );
  const auditSection = `<h2>8. Audit trail extract</h2>
<p class="sub">${topicCitation(frameworkCodes, "dataIntegrity")} — control of data and information management, and control of records.</p>
<p class="sub">
  Every record-changing event in the reporting period, most recent first
  (${(auditTotals[0]?.mutations ?? 0).toLocaleString()} total; up to 100 shown below). A view of a record
  changes nothing and is not itself evidence of record integrity, so views are summarised as a count rather
  than listed individually: <strong>${auditViewCount.toLocaleString()}</strong> view event(s) occurred in the
  same period. The complete trail, mutations and views alike, is exportable in full as CSV including every
  hash.
</p>
${table(
  ["#", "Timestamp", "User", "Action", "Record type", "Entry hash"],
  auditExtract.map((a) => [
    esc(a.chainIndex ?? "—"),
    esc(fmtDateTime(a.timestamp)),
    esc(a.userName ?? "—"),
    esc(a.action.replace(/_/g, " ").toLowerCase()),
    esc(a.resourceType),
    `<span class="hash">${esc(a.entryHash?.slice(0, 16) ?? "—")}…</span>`,
  ]),
  "No record-changing event fell within the reporting period.",
)}`;

  // ── Sample receipt and rejection ────────────────────────────────────────────
  const receiptSection = `<h2>9. Sample receipt and rejection</h2>
<p class="sub">${topicCitation(frameworkCodes, "receipt")} — pre-examination acceptance criteria; a specimen stopped here was never examined, so no result exists to misreport.</p>
<p>
  ${(sampleReceiptTotals[0]?.total ?? 0).toLocaleString()} sample(s) were imported into the system in the
  reporting period. Of those, <strong>${gateCheckedCount.toLocaleString()}</strong> were received and checked
  against this laboratory's accept/reject quality gate (${gateRejectedCount.toLocaleString()} rejected). A
  sample can be imported without yet reaching that gate, or belong to a workflow with no gate stage defined
  at all — importing is not itself evidence of acceptance checking, so only the gate count is reported as
  "received and checked".
</p>
${tableOrVacuous(
  gateCheckedCount === 0,
  "No sample reached an accept/reject quality gate in the reporting period — either none was imported, or none of the workflows used has a gate stage defined.",
  ["Lab ID", "Sample type", "Received", "Rejected at stage", "Rejected", "Rejected by", "Reason"],
  sampleRejections.map((r) => [
    `<span class="hash">${esc(r.externalId)}</span>`,
    esc(r.sampleTypeName ?? "—"),
    esc(fmtDate(r.receivedAt)),
    esc(r.stageKey),
    esc(fmtDateTime(r.rejectedAt)),
    esc(r.rejectedByName ?? "—"),
    esc(r.reason ?? "—"),
  ]),
  "No sample was rejected at the quality gate in the reporting period.",
)}`;

  // ── Result authorisation ────────────────────────────────────────────────────
  const authorisationSection = `<h2>10. Result authorisation</h2>
<p class="sub">${topicCitation(frameworkCodes, "resultRelease")} — who released each set of results for reporting, distinct from who performed the testing — the same separation of duties the signature register as a whole records, shown here filtered to release decisions specifically.</p>
${tableOrVacuous(
  signatures.length === 0,
  "No electronic signature of any kind has been captured for this laboratory yet, so there is nothing a release decision could apply to.",
  ["Authorised", "Authorised by", "Role", "Record", "Statement", "Content digest"],
  resultAuthorisations.map((s) => [
    esc(fmtDateTime(s.signedAt)),
    esc(s.signerName),
    esc(s.signerRole),
    s.resourceType === "SAMPLE_REPORT" && sampleExternalIdById.has(s.resourceId)
      ? `<span class="hash">${esc(sampleExternalIdById.get(s.resourceId)!)}</span>`
      : `${esc(s.resourceType)}<br><span class="sub">${esc(s.resourceId.slice(0, 8))}…</span>`,
    esc(s.statement),
    `<span class="hash">${esc(s.contentHash.slice(0, 24))}…</span>`,
  ]),
  "Electronic signatures exist in this laboratory's records, but none releases a result for reporting — see the electronic signature register in section 7 for every signature captured regardless of meaning.",
)}`;

  // ── Critical results ────────────────────────────────────────────────────────
  const criticalResultsSection = `<h2>11. Critical results</h2>
<p class="sub">${topicCitation(frameworkCodes, "criticalResults")} — values flagged against a critical range at entry. This is the system's flag record, not proof that a clinician was notified by telephone; notification itself is a laboratory procedure to be evidenced outside Archon.</p>
<p>${
    anyCriticalRangeConfigured
      ? `This laboratory has at least one test with a critical range configured, so a result can be flagged CRITICAL_LOW/CRITICAL_HIGH.`
      : `<span class="badge bad">No test in this laboratory has a critical range configured.</span> Nothing can be flagged as critical until one is set under test configuration — an empty table below is not evidence that no critical value occurred.`
  }</p>
${tableOrVacuous(
  !anyCriticalRangeConfigured,
  "No critical range is configured for any test, so the system cannot flag a result as critical regardless of what was entered.",
  ["Lab ID", "Test", "Flag", "Value", "Entered"],
  criticalResults.map((r) => [
    `<span class="hash">${esc(r.externalId)}</span>`,
    esc(r.testName),
    `<span class="badge bad">${esc(r.flag.replace(/_/g, " ").toLowerCase())}</span>`,
    esc(r.valueNumeric != null ? `${r.valueNumeric}${r.unit ? ` ${r.unit}` : ""}` : (r.valueText ?? "—")),
    esc(fmtDateTime(r.enteredAt)),
  ]),
  "No result fell within a configured critical range in the reporting period.",
)}`;

  // ── Report amendments ───────────────────────────────────────────────────────
  const amendmentSection = `<h2>12. Report amendments</h2>
<p class="sub">${topicCitation(frameworkCodes, "amendments")} — a signature is never edited or deleted — amending a released result invalidates the existing signature with a recorded reason and requires a fresh one. This register is that trail: every invalidation, why, by whom, and when.</p>
${tableOrVacuous(
  signatures.length === 0,
  "No electronic signature exists for this laboratory, so no released record exists that could have been amended.",
  ["Record", "Originally signed", "Original signatory", "Invalidated", "Invalidated by", "Reason"],
  reportAmendments.map((s) => [
    s.resourceType === "SAMPLE_REPORT" && sampleExternalIdById.has(s.resourceId)
      ? `<span class="hash">${esc(sampleExternalIdById.get(s.resourceId)!)}</span>`
      : `${esc(s.resourceType)}<br><span class="sub">${esc(s.resourceId.slice(0, 8))}…</span>`,
    esc(fmtDateTime(s.signedAt)),
    esc(s.signerName),
    esc(fmtDateTime(s.invalidatedAt)),
    esc(s.invalidatedBy ? (invalidatorNameById.get(s.invalidatedBy) ?? "—") : "—"),
    esc(s.invalidationReason ?? "—"),
  ]),
  "No signed record has been amended in this laboratory's history. A report once authorised and never amended is the expected state, not a gap.",
)}`;

  // ── Sections not yet instrumented ───────────────────────────────────────────
  // Honest callouts rather than invented tables: Archon has no module for
  // these three today. Where the laboratory has already recorded a manual
  // attestation against a related requirement (via Settings → Compliance),
  // that attestation is the real evidence and is shown; where none exists,
  // the gap is stated plainly, exactly as the rest of this pack treats any
  // other NOT_SATISFIED or MANUAL finding.
  // Shared with `clauseSections` below (declared once, passed down) rather
  // than a map of its own: `iso15189_12`/`iso15189_13` are now real, scored
  // requirements that also appear in the formal clause-by-clause section for
  // ISO 15189, so both renderings must register the same evidence text in
  // the same place — otherwise this callout's own (undeduped) copy and the
  // formal section's copy are two byte-identical cards, which is exactly
  // what the dedup guard exists to prevent.
  const calloutSeen = new Map<string, number>();

  const findByKey = (key: string) => {
    for (const fw of readiness.frameworks) {
      const req = fw.requirements.find((r) => r.key === key);
      if (req) return { req, frameworkName: fw.name };
    }
    return undefined;
  };

  function attestationCallout(keys: string[], notTrackedMessage: string): string {
    const found = keys.map(findByKey).filter((v): v is NonNullable<typeof v> => !!v);
    if (found.length === 0) {
      return `<p class="empty">${esc(notTrackedMessage)}</p>`;
    }
    return found.map(({ req, frameworkName }) => renderRequirement(req, frameworkName, calloutSeen)).join("\n");
  }

  const eqaSection = `<h2>13. External quality assessment / proficiency testing</h2>
<p class="sub">${topicCitation(frameworkCodes, "externalQc")} — participation and performance in an external PT or EQA scheme — a second laboratory's measurement of the same material is what an internal record cannot provide on its own.</p>
<div class="stat-grid">
  <div class="stat"><b>${f.eqaEnrolledCount}</b><span>Active scheme(s)</span></div>
  <div class="stat"><b>${f.eqaTotalRoundCount}</b><span>Round(s) recorded</span></div>
  <div class="stat"><b>${f.eqaOverdueRoundCount}</b><span>Round(s) overdue</span></div>
  <div class="stat"><b>${f.eqaUnacceptableCount}</b><span>Unacceptable result(s) (${f.eqaUnacceptableWithoutActionCount} without a recorded action)</span></div>
</div>
${attestationCallout(
  ["clia_2", "iso15189_13"],
  "Archon does not yet record EQA/proficiency testing enrolment or performance directly. Maintain PT scheme enrolment, sample results and performance reports outside the system (or as attached SOP/CAPA records) and reference them alongside this pack.",
)}`;

  const internalQcSection = `<h2>14. Internal quality control</h2>
<p class="sub">${topicCitation(frameworkCodes, "internalQc")} — control material run alongside patient or test samples, evaluated against its own target range — distinct from the instrument checks in section 4, which verify the instrument rather than the analytical run.</p>
<div class="stat-grid">
  <div class="stat"><b>${f.iqcControlMaterialCount}</b><span>Control material(s) configured</span></div>
  <div class="stat"><b>${f.iqcDueNowCount > 0 ? `${Math.round((f.iqcDoneNowCount / f.iqcDueNowCount) * 100)}%` : "—"}</b><span>Adherence (${f.iqcDoneNowCount} of ${f.iqcDueNowCount} due)</span></div>
  <div class="stat"><b>${f.iqcRejectedRunCount}</b><span>Run(s) rejected by Westgard rule</span></div>
  <div class="stat"><b>${f.iqcRejectedRunsWithoutActionCount}</b><span>Rejection(s) without a recorded action</span></div>
</div>
${
  f.iqcControlMaterialCount === 0
    ? `<p class="empty"><strong>N/A — nothing to evaluate.</strong> No internal quality control material is configured, so no Westgard rule can have fired.</p>`
    : table(
        ["Rule", "Rejections"],
        Object.entries(f.iqcRejectionsByRule)
          .sort((a, b) => b[1] - a[1])
          .map(([rule, n]) => [esc(rule), String(n)]),
        "No internal QC run has been rejected by a Westgard rule.",
      )
}
${attestationCallout(
  ["iso15189_12"],
  "Archon does not yet have a module for recording internal QC runs (e.g. Levey-Jennings / Westgard rule evaluation). Maintain internal QC records in your existing system and reference them alongside this pack; this is a known gap, not a silently omitted one.",
)}`;

  const managementReviewSection = `<h2>15. Management review</h2>
<p class="sub">${
    frameworkCodes.includes("ISO-15189")
      ? `<span class="clause-tag">ISO 15189:2022 §8.9</span>`
      : `<span class="badge neutral">Theme summary</span> — not a numbered clause of the framework(s) covered by this pack.`
  } — periodic review by leadership of the quality system's performance — quality indicators, audit findings, nonconformities, and opportunities for improvement — distinct from any one of those records taken alone.</p>
<div class="stat-grid">
  <div class="stat"><b>${f.managementReviewCount}</b><span>Review(s) recorded</span></div>
  <div class="stat"><b>${f.latestManagementReviewSigned ? "Yes" : "No"}</b><span>Most recent review signed</span></div>
  <div class="stat"><b>${f.latestManagementReviewOverdue === null ? "—" : f.latestManagementReviewOverdue ? "Yes" : "No"}</b><span>Next review overdue</span></div>
  <div class="stat"><b>${f.latestManagementReviewOverdueActionCount}</b><span>Overdue action(s) from the most recent review</span></div>
</div>
${attestationCallout(
  ["iso9001_8", "ichq10_6", "iso15189_14"],
  "ISO 15189's own management-review requirement (§8.9) is evidenced in the clause-by-clause section above when that framework is adopted; no additional ISO 9001 or ICH Q10 management-review requirement is tracked under the framework(s) in this pack — the figures above are this organisation's actual management review record regardless.",
)}`;

  // Shares `calloutSeen` (declared above, already populated by
  // `attestationCallout`) rather than a map of its own — see that map's
  // comment for why.
  const clauseSections = frameworks
    .map((fw, i) => renderFramework(fw, calloutSeen).replace("<h2>", `<h2>${16 + i}. `))
    .join("\n");

  // ── Assembly ────────────────────────────────────────────────────────────────

  const body = `<div class="page">
  <div class="cover">
    <h1>${esc(title)}</h1>
    <p class="sub">${esc(org?.name ?? "Laboratory")} · Generated by Archon</p>

    <div class="score-row">
      <div class="score">${readinessScore}%</div>
      <div class="score-label">
        ${
          frameworks.length > 1
            ? `headline readiness — the <strong>lowest</strong> of the ${frameworks.length} frameworks below, ${esc(lowestInPack?.name ?? frameworkName)}<br>`
            : `readiness against ${esc(frameworkName)}<br>`
        }
        <span class="sub">Derived from live system data, not a self-assessment questionnaire. A blend or
        average is never shown: one weak framework is never hidden behind a stronger one.</span>
      </div>
    </div>
    <div class="meter"><i style="width:${readinessScore}%"></i></div>

    ${
      frameworks.length > 1
        ? `<dl class="cover-grid" style="margin-top:14px">
      ${frameworks
        .map(
          (fw) =>
            `<dt>${esc(fw.name)}</dt><dd>${fw.evidencedScore}%${
              fw.code === lowestInPack?.code ? ` <span class="badge bad">lowest — headline</span>` : ""
            }</dd>`,
        )
        .join("\n      ")}
    </dl>`
        : ""
    }

    <dl class="cover-grid">
      <dt>Laboratory</dt><dd>${esc(org?.name ?? "—")}</dd>
      <dt>Framework</dt><dd>${esc(frameworkName)}</dd>
      <dt>Reporting period</dt><dd>${esc(fmtDate(periodStart))} to ${esc(fmtDate(periodEnd))}</dd>
      <dt>Generated</dt><dd>${esc(fmtDateTime(generatedAt))}</dd>
      <dt>Generated by</dt><dd>${esc(opts.generatedByName)}</dd>
      <dt>Laboratory contact</dt><dd>${labContactLine(org)}</dd>
      ${opts.assessorName ? `<dt>Prepared for</dt><dd>${esc(opts.assessorName)}</dd>` : ""}
      <dt>Record integrity</dt><dd>${chain.valid ? "Verified intact" : "VERIFICATION FAILED — see section 1"}</dd>
    </dl>
  </div>

  <h2>Contents</h2>
  <ol class="toc">
    <li>Record integrity statement</li>
    <li>Scope and system overview</li>
    <li>Personnel competency register</li>
    <li>Equipment and calibration status</li>
    <li>Controlled document register</li>
    <li>Nonconformity and corrective action register</li>
    <li>Electronic signature register</li>
    <li>Audit trail extract</li>
    <li>Sample receipt and rejection</li>
    <li>Result authorisation</li>
    <li>Critical results</li>
    <li>Report amendments</li>
    <li>External quality assessment / proficiency testing</li>
    <li>Internal quality control</li>
    <li>Management review</li>
    ${frameworks.map((fw) => `<li>${esc(fw.name)} — clause-by-clause evidence</li>`).join("\n    ")}
  </ol>

  ${integritySection}
  ${overviewSection}
  ${personnelSection}
  ${equipmentSection}
  ${sopSection}
  ${capaSection}
  ${signatureSection}
  ${auditSection}
  ${receiptSection}
  ${authorisationSection}
  ${criticalResultsSection}
  ${amendmentSection}
  ${eqaSection}
  ${internalQcSection}
  ${managementReviewSection}
  ${clauseSections}

  <div class="foot">
    <p>
      This pack was generated automatically from the laboratory's live records by Archon on
      ${esc(fmtDateTime(generatedAt))}. Every figure and status shown was derived from the database at that
      moment; none was entered by hand for the purpose of this document.
    </p>
    <p class="hash">Audit chain head at generation: ${esc(chain.head ?? "no chained entries")}</p>
  </div>
</div>`;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)} — ${esc(org?.name ?? "Laboratory")}</title>
<style>${STYLES}</style>
</head>
<body>
${body}
</body>
</html>`;

  const contentHash = createHash("sha256").update(html, "utf8").digest("hex");

  return {
    html,
    contentHash,
    readinessScore,
    frameworkName,
    title,
    chain,
    summary: {
      members: f.memberCount,
      notebooks: f.notebookCount,
      samples: f.sampleCount,
      sops: f.sopCount,
      equipment: f.equipmentCount,
      equipmentOverdue: f.equipmentOverdue,
      dailyChecksDefined: f.instrumentCheckCount,
      dailyCheckAdherence: f.instrumentCheckAdherence,
      signatures: f.signatureCount,
      nonconformities: f.nonconformityCount,
      openNonconformities: f.openNonconformityCount,
      competencyRecords: f.competencyRecordCount,
      auditEntriesInPeriod: auditTotals[0]?.total ?? 0,
      auditChainValid: chain.valid,
      auditChainBreaks: chain.breaks.length,
      anchored: !!anchor,
      anchorFingerprint: anchor ? formatFingerprint(anchor.publicKeyFingerprint) : null,
      anchoredAt: anchor?.anchoredAt.toISOString() ?? null,
    },
  };
}

export type { OrgReadiness };
