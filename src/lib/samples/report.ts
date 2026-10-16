/**
 * Sample report generation.
 *
 * Mirrors the shape of `src/lib/compliance/evidence-pack.ts`: a dependency-free,
 * self-contained HTML document that prints cleanly, generated on demand rather
 * than stored — the sample's own tables (stages, protocol executions,
 * electronic signatures) are the source of truth, not a saved report row.
 *
 * One thing evidence packs don't need that a report does: the report is
 * viewed, printed and emailed repeatedly *after* it is verified, and each of
 * those must show the same content the verifier signed. Rendered HTML is not
 * that content — it always carries a live "generated at" stamp — so the
 * electronic signature binds to `buildReportPayload()`, a stable JSON
 * snapshot of the underlying data, and the rendered HTML is a presentation
 * built from that same snapshot. See `verifySampleReportAction`.
 */

import { createHash } from "crypto";
import type { StageDefinition, ProtocolStep, StepExecutionData, StageFieldDefinition } from "@/src/lib/db/schema";
import { evaluateReferenceRange, formatReferenceRange } from "@/src/lib/protocols/reference-range";
import type { getSampleWithStages } from "@/src/lib/db/queries/samples";
import type { Worksheet, WorksheetTest } from "@/src/lib/lab/worksheet";
import { resultValue } from "@/src/lib/lab/worksheet";
import { FLAG_MARKS, FLAG_LABELS, formatAge } from "@/src/lib/lab/reference-range";
import type { ResultFlag } from "@/src/lib/db/schema";

type SampleWithStages = NonNullable<Awaited<ReturnType<typeof getSampleWithStages>>>;

export interface ReportSignatureView {
  signerName: string;
  signerRole: string;
  meaning: string;
  statement: string;
  reason: string | null;
  signedAt: Date;
  invalidatedAt: Date | null;
  invalidationReason: string | null;
  contentHash: string;
}

export interface ReportRetractionView {
  reason: string;
  retractedByName: string;
  retractedAt: Date;
}

/**
 * The dynamic-LIMS (clinical) half of a sample's data — entirely separate
 * from the `stages`/`protocolExecutions` a research-workflow sample carries.
 * Built the same way the worksheet page itself is (`buildWorksheet`), so the
 * report cannot show anything other than what the worksheet showed when it
 * was generated.
 */
export interface ClinicalReportData {
  worksheet: Worksheet;
  patient: {
    fullName: string;
    sex: string;
    dateOfBirth: string | Date | null;
    hospitalNumber: string | null;
  } | null;
}

/**
 * The stable, timestamp-free snapshot that an electronic signature binds to.
 *
 * Deliberately excludes anything that changes on every render (a "generated
 * at" clock) or every view (nothing here does) — only what a verifier is
 * actually attesting to: the sample's identity and every result recorded
 * against it. For a clinical sample that includes every `sampleResult` on
 * the worksheet — without this, a result corrected after verification would
 * not change the hash, and the "data has changed since verified" check would
 * never fire for the dynamic LIMS module.
 */
export function buildReportPayload(sample: SampleWithStages, clinical?: ClinicalReportData | null) {
  return {
    sampleId: sample.id,
    externalId: sample.externalId,
    status: sample.status,
    workflowName: sample.workflow.name,
    stages: sample.stages
      .map((stage) => ({
        stageKey: stage.stageKey,
        status: stage.status,
        data: stage.data,
        notes: stage.notes,
        protocolExecutions: stage.protocolExecutions.map((exec) => ({
          templateName: exec.template.name,
          status: exec.status,
          stepData: exec.stepData,
        })),
      }))
      // Stable order regardless of how the rows came back from the DB.
      .sort((a, b) => a.stageKey.localeCompare(b.stageKey)),
    clinicalResults: clinical
      ? flattenClinicalTests(clinical.worksheet)
          .map((node) => ({
            testCode: node.test.code,
            value: node.result ? resultValue(node.result) : null,
            flag: node.result?.flag ?? null,
            rangeLabel: node.result?.rangeLabel ?? null,
            comment: node.result?.comment ?? null,
          }))
          .sort((a, b) => a.testCode.localeCompare(b.testCode))
      : undefined,
    patient: clinical?.patient
      ? {
          fullName: clinical.patient.fullName,
          sex: clinical.patient.sex,
          dateOfBirth: clinical.patient.dateOfBirth ? String(clinical.patient.dateOfBirth) : null,
          hospitalNumber: clinical.patient.hospitalNumber,
        }
      : undefined,
  };
}

function flattenClinicalTests(worksheet: Worksheet): WorksheetTest[] {
  const out: WorksheetTest[] = [];
  const walk = (nodes: WorksheetTest[]) => {
    for (const node of nodes) {
      out.push(node);
      if (node.children.length) walk(node.children);
    }
  };
  for (const section of worksheet.sections) walk(section.tests);
  return out;
}

function esc(value: unknown): string {
  if (value === null || value === undefined) return "";
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function fmtDateTime(d: Date | string | null | undefined): string {
  if (!d) return "—";
  return new Date(d).toLocaleString(undefined, {
    year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

function flagBadge(flag: "normal" | "abnormal" | null): string {
  if (!flag) return "";
  return flag === "normal"
    ? `<span class="badge ok">Normal</span>`
    : `<span class="badge bad">Abnormal</span>`;
}

/** N / L / H / LL / HH, as the bug report's expected report columns ask for. */
function clinicalFlagBadge(flag: ResultFlag): string {
  if (flag === "NOT_EVALUATED") return `<span class="badge neutral">—</span>`;
  const mark = FLAG_MARKS[flag] || FLAG_LABELS[flag];
  const cls = flag === "NORMAL" ? "ok" : flag === "CRITICAL_LOW" || flag === "CRITICAL_HIGH" ? "critical" : "bad";
  return `<span class="badge ${cls}" title="${esc(FLAG_LABELS[flag])}">${esc(mark)}</span>`;
}

const STYLES = `
:root {
  --ink: #111827; --muted: #6b7280; --line: #e5e7eb; --accent: #1d4ed8;
  --ok-bg: #dcfce7; --ok-fg: #14532d;
  --bad-bg: #fee2e2; --bad-fg: #7f1d1d;
  --neutral-bg: #f1f5f9; --neutral-fg: #334155;
}
* { box-sizing: border-box; }
body {
  font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
  color: var(--ink); margin: 0; padding: 0; line-height: 1.55; font-size: 13px; background: #fff;
}
.page { max-width: 820px; margin: 0 auto; padding: 40px 44px 72px; }
h1 { font-size: 24px; margin: 0 0 6px; letter-spacing: -0.02em; }
h2 { font-size: 15px; margin: 30px 0 10px; padding-bottom: 6px; border-bottom: 2px solid var(--ink); }
.sub { color: var(--muted); font-size: 12.5px; }
.cover { border: 1px solid var(--line); border-radius: 10px; padding: 20px 22px; margin: 18px 0; }
.cover-grid { display: grid; grid-template-columns: 140px 1fr; gap: 6px 18px; font-size: 12.5px; }
.cover-grid dt { color: var(--muted); }
.cover-grid dd { margin: 0; font-weight: 500; }
table { width: 100%; border-collapse: collapse; margin: 8px 0 16px; font-size: 12px; }
th, td { text-align: left; padding: 7px 9px; border-bottom: 1px solid var(--line); vertical-align: top; }
th { background: #f8fafc; font-weight: 600; font-size: 11px; text-transform: uppercase; letter-spacing: 0.04em; color: var(--muted); }
tbody tr:last-child td { border-bottom: none; }
.badge { display: inline-block; padding: 2px 9px; border-radius: 999px; font-size: 10.5px; font-weight: 600; white-space: nowrap; }
.badge.ok { background: var(--ok-bg); color: var(--ok-fg); }
.badge.bad { background: var(--bad-bg); color: var(--bad-fg); }
.badge.critical { background: #7f1d1d; color: #fff; }
.badge.neutral { background: var(--neutral-bg); color: var(--neutral-fg); }
.verify { border: 2px solid; border-radius: 10px; padding: 16px 18px; margin: 14px 0; }
.verify.done { border-color: #16a34a; background: #f0fdf4; }
.verify.pending { border-color: #d97706; background: #fffbeb; }
.verify.stale { border-color: #dc2626; background: #fef2f2; }
.verify.retracted { border-color: #b91c1c; background: #7f1d1d; color: #fff; }
.verify.retracted h3 { color: #fff; }
.verify h3 { margin: 0 0 6px; font-size: 14px; }
.retracted-banner {
  text-align: center; font-weight: 800; font-size: 20px; letter-spacing: 0.12em;
  color: #b91c1c; border: 3px solid #b91c1c; border-radius: 10px; padding: 10px; margin: 0 0 16px;
}
.page.is-retracted .results-table { text-decoration: line-through; opacity: 0.6; }
.pending-row td { color: var(--muted); font-style: italic; }
.empty { color: var(--muted); font-style: italic; font-size: 12px; padding: 6px 0; }
.foot { margin-top: 36px; padding-top: 12px; border-top: 1px solid var(--line); color: var(--muted); font-size: 11px; }
.hash { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: 10px; word-break: break-all; }
@media print {
  .page { max-width: none; padding: 0 12mm; }
  h2 { break-after: avoid; }
  table { break-inside: avoid; }
}
`;

export interface GenerateReportOptions {
  organizationName: string;
  /** Non-revoked signatures against this report, newest first. */
  signatures: ReportSignatureView[];
  generatedAt?: Date;
  /** Present for a dynamic-LIMS sample — see `ClinicalReportData`. */
  clinical?: ClinicalReportData | null;
  /** Present when the report is currently flagged RETRACTED. */
  retraction?: ReportRetractionView | null;
}

export interface GeneratedReport {
  html: string;
  /** SHA-256 of `buildReportPayload(sample)` — what a verifying signature binds to. */
  payloadForSigning: string;
}

/** The results table for a dynamic-LIMS (clinical) sample's worksheet. */
function renderClinicalResults(worksheet: Worksheet): string {
  const sectionsHtml = worksheet.sections
    .map((section) => {
      const rows: string[] = [];
      const walk = (nodes: WorksheetTest[], indent: number) => {
        for (const node of nodes) {
          const { test, result } = node;
          const label = `${"&nbsp;".repeat(indent * 2)}${esc(test.name)}`;
          if (!result || resultValue(result) === null || resultValue(result) === "") {
            // A requested-but-not-yet-entered test reads "Pending" rather
            // than being silently omitted — a blank page and a missing row
            // look identical to a reader; this does not.
            rows.push(
              `<tr class="pending-row"><td>${label}</td><td>Pending</td><td>${esc(test.unit) || "—"}</td><td>—</td><td>—</td></tr>`,
            );
          } else {
            const value = resultValue(result);
            const display = Array.isArray(value) ? value.join(", ") : value === true ? "Yes" : value === false ? "No" : String(value);
            rows.push(
              `<tr><td>${label}</td><td>${esc(display)}${result.unit ? ` ${esc(result.unit)}` : ""}</td><td>${esc(result.unit) || "—"}</td><td>${esc(result.rangeLabel) || "—"}</td><td>${clinicalFlagBadge(result.flag)}</td></tr>`,
            );
          }
          if (node.children.length) walk(node.children, indent + 1);
        }
      };
      walk(section.tests, 0);
      if (rows.length === 0) return "";
      return `${section.group ? `<h2>${esc(section.group.name)}</h2>` : ""}
<table class="results-table"><thead><tr><th>Test</th><th>Result</th><th>Unit</th><th>Reference range</th><th>Flag</th></tr></thead>
<tbody>${rows.join("")}</tbody></table>`;
    })
    .filter(Boolean)
    .join("\n");

  return sectionsHtml || `<p class="empty">No tests are configured for this sample type.</p>`;
}

export function generateSampleReportHtml(
  sample: SampleWithStages,
  opts: GenerateReportOptions,
): GeneratedReport {
  const generatedAt = opts.generatedAt ?? new Date();
  const stages = (sample.workflow.stages as StageDefinition[]).sort((a, b) => a.order - b.order);
  const payloadForSigning = JSON.stringify(buildReportPayload(sample, opts.clinical));
  const payloadHash = createHash("sha256").update(payloadForSigning, "utf8").digest("hex");

  const activeSignature = opts.signatures.find((s) => !s.invalidatedAt) ?? null;
  // A signature stays valid forever as a record, but a report page rendered
  // from data that has since changed (a result corrected after sign-off,
  // say) must not look verified — the hash comparison is what notices.
  const contentChangedSinceVerification = !!activeSignature && activeSignature.contentHash !== payloadHash;
  const retraction = opts.retraction ?? null;

  if (opts.clinical) {
    const { worksheet, patient } = opts.clinical;
    const lastResultedAt = flattenClinicalTests(worksheet)
      .map((n) => n.result?.updatedAt ?? null)
      .filter((d): d is Date => !!d)
      .sort((a, b) => b.getTime() - a.getTime())[0];

    const verifyBlock = retraction
      ? `<div class="verify retracted">
  <h3>RETRACTED</h3>
  <p>Retracted by ${esc(retraction.retractedByName)} on ${fmtDateTime(retraction.retractedAt)}.</p>
  <p>Reason: ${esc(retraction.reason)}</p>
</div>`
      : !activeSignature
        ? `<div class="verify pending">
  <h3>Not yet verified</h3>
  <p class="sub">This report has not been reviewed and signed by a different scientist. It should not be delivered until it is.</p>
</div>`
        : contentChangedSinceVerification
          ? `<div class="verify stale">
  <h3>Verified, but data has changed since</h3>
  <p>${esc(activeSignature.signerName)} (${esc(activeSignature.signerRole)}) verified this report on ${fmtDateTime(activeSignature.signedAt)}, but a result has been edited since. Re-verify before delivering.</p>
</div>`
          : `<div class="verify done">
  <h3>Verified</h3>
  <p>${esc(activeSignature.signerName)} (${esc(activeSignature.signerRole)}) — ${esc(activeSignature.statement)}</p>
  <p class="sub">${fmtDateTime(activeSignature.signedAt)}${activeSignature.reason ? ` · ${esc(activeSignature.reason)}` : ""}</p>
</div>`;

    const html = `<!doctype html>
<html><head><meta charset="utf-8" /><title>Sample Report — ${esc(sample.externalId)}</title>
<style>${STYLES}</style></head>
<body><div class="page${retraction ? " is-retracted" : ""}">
  ${retraction ? `<div class="retracted-banner">RETRACTED</div>` : ""}
  <h1>Sample Report</h1>
  <p class="sub">${esc(opts.organizationName)}</p>

  <div class="cover">
    <dl class="cover-grid">
      <dt>Lab ID</dt><dd>${esc(sample.externalId)}</dd>
      <dt>Patient</dt><dd>${patient ? esc(patient.fullName) : "—"}</dd>
      <dt>Hospital no.</dt><dd>${patient?.hospitalNumber ? esc(patient.hospitalNumber) : "—"}</dd>
      <dt>Sex / Age</dt><dd>${patient ? `${esc(patient.sex.toLowerCase())}, ${esc(formatAge(patient.dateOfBirth))}` : "—"}</dd>
      <dt>Sample type</dt><dd>${esc(worksheet.sampleType.name)}</dd>
      <dt>Date collected</dt><dd>${fmtDateTime(sample.collectedAt)}</dd>
      <dt>Date resulted</dt><dd>${fmtDateTime(lastResultedAt)}</dd>
      <dt>Status</dt><dd>${esc(sample.status)}</dd>
      <dt>Report generated</dt><dd>${fmtDateTime(generatedAt)}</dd>
    </dl>
  </div>

  ${verifyBlock}

  ${renderClinicalResults(worksheet)}

  <div class="foot">
    <p>Generated by Archon on ${fmtDateTime(generatedAt)}.</p>
    <p class="hash">Data digest: ${payloadHash}</p>
  </div>
</div></body></html>`;

    return { html, payloadForSigning };
  }

  const sections = stages
    .map((stageDef) => {
      const stageRow = sample.stages.find((s) => s.stageKey === stageDef.key);
      if (!stageRow) return "";

      const hasResults = stageRow.protocolExecutions.length > 0;

      if (hasResults) {
        return stageRow.protocolExecutions
          .map((exec) => {
            const steps = (exec.template.steps as ProtocolStep[]).sort((a, b) => a.order - b.order);
            const stepData = (exec.stepData as Record<string, StepExecutionData>) ?? {};
            const rows: string[][] = [];
            for (const step of steps) {
              const values = stepData[step.id]?.fieldValues ?? {};
              for (const field of step.fields) {
                const value = values[field.id];
                if (value === undefined || value === "") continue;
                const flag = evaluateReferenceRange(field, value);
                rows.push([
                  esc(field.name),
                  `${esc(value)}${field.unit ? ` ${esc(field.unit)}` : ""}`,
                  field.referenceRange ? esc(formatReferenceRange(field.referenceRange, field.unit)) : "—",
                  flagBadge(flag) || `<span class="badge neutral">—</span>`,
                ]);
              }
            }
            return `<h2>${esc(exec.template.name)}</h2>
<p class="sub">Performed by ${esc(exec.executor?.name ?? "—")}${exec.completedAt ? ` · ${fmtDateTime(exec.completedAt)}` : ""} · ${esc(exec.status)}</p>
${rows.length
  ? `<table><thead><tr><th>Analyte</th><th>Result</th><th>Reference range</th><th>Flag</th></tr></thead><tbody>${rows
      .map((r) => `<tr>${r.map((c) => `<td>${c}</td>`).join("")}</tr>`)
      .join("")}</tbody></table>`
  : `<p class="empty">No results recorded.</p>`}`;
          })
          .join("\n");
      }

      // A stage with no protocol executions is presented as structured
      // details (intake fields, a notes field) rather than a results table —
      // this is how patient/sample details from a "Receive" stage show up,
      // with no special-casing of any stage name.
      const data = (stageRow.data as Record<string, unknown>) ?? {};
      const rows = stageDef.fields
        .filter((f: StageFieldDefinition) => data[f.id] !== undefined && data[f.id] !== "")
        .map((f: StageFieldDefinition) => [esc(f.name), `${esc(data[f.id])}${f.unit ? ` ${esc(f.unit)}` : ""}`]);

      if (rows.length === 0 && !stageRow.notes) return "";

      return `<h2>${esc(stageDef.name)}</h2>
${rows.length ? `<table><tbody>${rows.map((r) => `<tr><th>${r[0]}</th><td>${r[1]}</td></tr>`).join("")}</tbody></table>` : ""}
${stageRow.notes ? `<p class="sub"><strong>Notes:</strong> ${esc(stageRow.notes)}</p>` : ""}`;
    })
    .filter(Boolean)
    .join("\n");

  const verifyBlock = retraction
    ? `<div class="verify retracted">
  <h3>RETRACTED</h3>
  <p>Retracted by ${esc(retraction.retractedByName)} on ${fmtDateTime(retraction.retractedAt)}.</p>
  <p>Reason: ${esc(retraction.reason)}</p>
</div>`
    : !activeSignature
      ? `<div class="verify pending">
  <h3>Not yet verified</h3>
  <p class="sub">This report has not been reviewed and signed by a second scientist. It should not be delivered until it is.</p>
</div>`
      : contentChangedSinceVerification
        ? `<div class="verify stale">
  <h3>Verified, but data has changed since</h3>
  <p>${esc(activeSignature.signerName)} (${esc(activeSignature.signerRole)}) verified this report on ${fmtDateTime(activeSignature.signedAt)}, but a result has been edited since. Re-verify before delivering.</p>
</div>`
        : `<div class="verify done">
  <h3>Verified</h3>
  <p>${esc(activeSignature.signerName)} (${esc(activeSignature.signerRole)}) — ${esc(activeSignature.statement)}</p>
  <p class="sub">${fmtDateTime(activeSignature.signedAt)}${activeSignature.reason ? ` · ${esc(activeSignature.reason)}` : ""}</p>
</div>`;

  const html = `<!doctype html>
<html><head><meta charset="utf-8" /><title>Sample Report — ${esc(sample.externalId)}</title>
<style>${STYLES}</style></head>
<body><div class="page${retraction ? " is-retracted" : ""}">
  ${retraction ? `<div class="retracted-banner">RETRACTED</div>` : ""}
  <h1>Sample Report</h1>
  <p class="sub">${esc(opts.organizationName)}</p>

  <div class="cover">
    <dl class="cover-grid">
      <dt>Sample ID</dt><dd>${esc(sample.externalId)}</dd>
      <dt>Workflow</dt><dd>${esc(sample.workflow.name)}</dd>
      <dt>Received</dt><dd>${fmtDateTime(sample.createdAt)}</dd>
      <dt>Status</dt><dd>${esc(sample.status)}</dd>
      <dt>Report generated</dt><dd>${fmtDateTime(generatedAt)}</dd>
    </dl>
  </div>

  ${verifyBlock}

  ${sections || `<p class="empty">No stage data recorded yet.</p>`}

  <div class="foot">
    <p>Generated by Archon on ${fmtDateTime(generatedAt)}.</p>
    <p class="hash">Data digest: ${payloadHash}</p>
  </div>
</div></body></html>`;

  return { html, payloadForSigning };
}

/**
 * The printable/emailable notice that a report was retracted — distinct from
 * the report itself (which keeps showing the RETRACTED banner permanently)
 * because the point of a notice is to go *to* the clinician or patient who
 * already received the original, not to replace the record of it.
 */
export function generateRetractionNoticeHtml(
  sample: SampleWithStages,
  opts: { organizationName: string; retraction: ReportRetractionView; generatedAt?: Date },
): string {
  const generatedAt = opts.generatedAt ?? new Date();
  const { retraction } = opts;
  return `<!doctype html>
<html><head><meta charset="utf-8" /><title>Retraction Notice — ${esc(sample.externalId)}</title>
<style>${STYLES}</style></head>
<body><div class="page">
  <div class="retracted-banner">RETRACTION NOTICE</div>
  <h1>Retraction Notice</h1>
  <p class="sub">${esc(opts.organizationName)}</p>

  <div class="cover">
    <dl class="cover-grid">
      <dt>Sample ID</dt><dd>${esc(sample.externalId)}</dd>
      <dt>Retracted by</dt><dd>${esc(retraction.retractedByName)}</dd>
      <dt>Retracted on</dt><dd>${fmtDateTime(retraction.retractedAt)}</dd>
      <dt>Notice generated</dt><dd>${fmtDateTime(generatedAt)}</dd>
    </dl>
  </div>

  <div class="verify retracted">
    <h3>The report previously released for this sample has been retracted</h3>
    <p>Reason: ${esc(retraction.reason)}</p>
  </div>

  <p>Please disregard the previously released report for sample <strong>${esc(sample.externalId)}</strong>. A corrected report will be issued separately once it has been verified and released through the normal review process.</p>

  <div class="foot">
    <p>Generated by Archon on ${fmtDateTime(generatedAt)}.</p>
  </div>
</div></body></html>`;
}
