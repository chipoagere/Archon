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

/**
 * The stable, timestamp-free snapshot that an electronic signature binds to.
 *
 * Deliberately excludes anything that changes on every render (a "generated
 * at" clock) or every view (nothing here does) — only what a verifier is
 * actually attesting to: the sample's identity and every result recorded
 * against it.
 */
export function buildReportPayload(sample: SampleWithStages) {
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
  };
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
.badge.neutral { background: var(--neutral-bg); color: var(--neutral-fg); }
.verify { border: 2px solid; border-radius: 10px; padding: 16px 18px; margin: 14px 0; }
.verify.done { border-color: #16a34a; background: #f0fdf4; }
.verify.pending { border-color: #d97706; background: #fffbeb; }
.verify.stale { border-color: #dc2626; background: #fef2f2; }
.verify h3 { margin: 0 0 6px; font-size: 14px; }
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
}

export interface GeneratedReport {
  html: string;
  /** SHA-256 of `buildReportPayload(sample)` — what a verifying signature binds to. */
  payloadForSigning: string;
}

export function generateSampleReportHtml(
  sample: SampleWithStages,
  opts: GenerateReportOptions,
): GeneratedReport {
  const generatedAt = opts.generatedAt ?? new Date();
  const stages = (sample.workflow.stages as StageDefinition[]).sort((a, b) => a.order - b.order);
  const payloadForSigning = JSON.stringify(buildReportPayload(sample));
  const payloadHash = createHash("sha256").update(payloadForSigning, "utf8").digest("hex");

  const activeSignature = opts.signatures.find((s) => !s.invalidatedAt) ?? null;
  // A signature stays valid forever as a record, but a report page rendered
  // from data that has since changed (a result corrected after sign-off,
  // say) must not look verified — the hash comparison is what notices.
  const contentChangedSinceVerification = !!activeSignature && activeSignature.contentHash !== payloadHash;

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

  const verifyBlock = !activeSignature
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
<body><div class="page">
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
