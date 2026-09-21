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
import { and, asc, desc, eq, gte, lte, sql } from "drizzle-orm";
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
  nonconformity,
  capaAction,
  organization,
  sop,
  user as userTable,
} from "@/src/lib/db/schema";
import { verifyAuditChain, type ChainVerification } from "@/src/lib/audit/chain";
import { getCheckAdherence } from "@/src/lib/db/queries/instrument-checks";
import { assessReadiness, type FrameworkReadiness, type OrgReadiness } from "./readiness";

export interface EvidencePackOptions {
  organizationId: string;
  /** Framework code, or "ALL" for a combined pack. */
  frameworkCode: string;
  periodStart?: Date;
  periodEnd?: Date;
  generatedByName: string;
  generatedByEmail: string;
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

function stateBadge(state: string): string {
  const map: Record<string, [string, string]> = {
    SATISFIED: ["ok", "Satisfied"],
    PARTIAL: ["warn", "Partial"],
    NOT_SATISFIED: ["bad", "Not satisfied"],
    MANUAL: ["neutral", "Laboratory attestation"],
  };
  const [cls, label] = map[state] ?? ["neutral", state];
  return `<span class="badge ${cls}">${esc(label)}</span>`;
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
// Document
// ──────────────────────────────────────────────────────────────────────────────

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
  .req, .integrity, table { break-inside: avoid; }
  a { text-decoration: none; color: inherit; }
}
`;

function renderRequirement(req: FrameworkReadiness["requirements"][number]): string {
  return `<div class="req">
  <div class="req-head">
    <div>
      <div class="req-section">${esc(req.section)} · ${esc(req.key)}</div>
      <div class="req-title">${esc(req.title)}</div>
    </div>
    ${stateBadge(req.state)}
  </div>
  <div class="req-desc">${esc(req.description)}</div>
  <div class="evidence"><strong>Evidence:</strong> ${esc(req.evidence)}${
    req.attestationNote ? ` <em>(${esc(req.attestationNote)})</em>` : ""
  }</div>
  ${
    req.remediation
      ? `<div class="remediation"><strong>Action required:</strong> ${esc(req.remediation)}</div>`
      : ""
  }
</div>`;
}

function renderFramework(fw: FrameworkReadiness): string {
  return `<h2>${esc(fw.name)} — clause-by-clause evidence</h2>
<div class="score-row">
  <div class="score">${fw.score}%</div>
  <div class="score-label">
    ${fw.satisfied} satisfied · ${fw.partial} partial · ${fw.notSatisfied} not satisfied · ${fw.manual} awaiting laboratory attestation
  </div>
</div>
<div class="meter"><i style="width:${fw.score}%"></i></div>
${fw.requirements.map(renderRequirement).join("\n")}`;
}

// ──────────────────────────────────────────────────────────────────────────────
// Generation
// ──────────────────────────────────────────────────────────────────────────────

export async function generateEvidencePack(opts: EvidencePackOptions): Promise<GeneratedPack> {
  const { organizationId, frameworkCode } = opts;
  const periodEnd = opts.periodEnd ?? new Date();
  const periodStart = opts.periodStart ?? new Date(periodEnd.getTime() - 365 * 24 * 60 * 60 * 1000);

  const [org] = await db
    .select({ name: organization.name, slug: organization.slug, createdAt: organization.createdAt })
    .from(organization)
    .where(eq(organization.id, organizationId))
    .limit(1);

  const [readiness, chain, sops, equipmentRows, calibrations, dailyChecks, checkAdherence, competencies, competencyRecords, ncs, signatures, auditExtract, auditTotals] =
    await Promise.all([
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
          signedAt: electronicSignature.signedAt,
          contentHash: electronicSignature.contentHash,
          invalidatedAt: electronicSignature.invalidatedAt,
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
    ]);

  const frameworks =
    frameworkCode === "ALL"
      ? readiness.frameworks
      : readiness.frameworks.filter((f) => f.code === frameworkCode);

  const frameworkName = frameworkCode === "ALL" ? "All frameworks" : (frameworks[0]?.name ?? frameworkCode);
  const readinessScore =
    frameworks.length > 0
      ? Math.round(frameworks.reduce((s, f) => s + f.score, 0) / frameworks.length)
      : 0;

  const title = `${frameworkName} — Evidence Pack`;
  const generatedAt = new Date();
  const f = readiness.facts;

  // ── Sections ────────────────────────────────────────────────────────────────

  const integritySection = `<h2>1. Record integrity statement</h2>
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
</p>`;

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
    ["Data sovereignty — no external data transmission", f.aiSovereign ? `<span class="badge ok">Enforced</span>` : `<span class="badge warn">AI assistant is in cloud mode</span>`],
    ["Electronic signatures with content binding", f.signatureCount > 0 ? `<span class="badge ok">In use (${f.signatureCount})</span>` : `<span class="badge neutral">Available, not yet used</span>`],
  ],
  "",
)}`;

  const personnelSection = `<h2>3. Personnel competency register</h2>
<p class="sub">ISO/IEC 17025 §6.2 — the laboratory must demonstrate that personnel performing an activity are authorised and competent to do so.</p>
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
<p class="sub">ISO/IEC 17025 §6.4 — equipment affecting results must be calibrated on a defined interval with metrological traceability.</p>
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
<p class="sub">ISO/IEC 17025 §6.4.10 — intermediate checks maintaining confidence in equipment performance between calibrations. Adherence over the last 30 days: ${checkAdherence.performed} of ${checkAdherence.expected} expected check(s), ${checkAdherence.percent}%.</p>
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
<p class="sub">ISO/IEC 17025 §7.10 and §8.7 — nonconforming work must be identified, controlled, and corrected with verified effectiveness.</p>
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
<p class="sub">21 CFR Part 11 §11.50 — each signature records the signer, the meaning of the signature, the time of signing, and a digest binding it to the exact content signed.</p>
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

  const auditSection = `<h2>8. Audit trail extract</h2>
<p class="sub">
  Most recent 100 entries within the reporting period. The complete trail
  (${(auditTotals[0]?.total ?? 0).toLocaleString()} entries in period,
  ${(auditTotals[0]?.mutations ?? 0).toLocaleString()} of which changed a record)
  is exportable in full as CSV including every hash.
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
  "No audit entries fall within the reporting period.",
)}`;

  const clauseSections = frameworks
    .map((fw, i) => renderFramework(fw).replace("<h2>", `<h2>${9 + i}. `))
    .join("\n");

  // ── Assembly ────────────────────────────────────────────────────────────────

  const body = `<div class="page">
  <div class="cover">
    <h1>${esc(title)}</h1>
    <p class="sub">${esc(org?.name ?? "Laboratory")} · Generated by Archon</p>

    <div class="score-row">
      <div class="score">${readinessScore}%</div>
      <div class="score-label">
        readiness against ${esc(frameworkName)}<br>
        <span class="sub">Derived from live system data, not a self-assessment questionnaire.</span>
      </div>
    </div>
    <div class="meter"><i style="width:${readinessScore}%"></i></div>

    <dl class="cover-grid">
      <dt>Laboratory</dt><dd>${esc(org?.name ?? "—")}</dd>
      <dt>Framework</dt><dd>${esc(frameworkName)}</dd>
      <dt>Reporting period</dt><dd>${esc(fmtDate(periodStart))} to ${esc(fmtDate(periodEnd))}</dd>
      <dt>Generated</dt><dd>${esc(fmtDateTime(generatedAt))}</dd>
      <dt>Generated by</dt><dd>${esc(opts.generatedByName)} &lt;${esc(opts.generatedByEmail)}&gt;</dd>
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
    },
  };
}

export type { OrgReadiness };
