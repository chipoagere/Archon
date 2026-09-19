/**
 * AI compliance insights — advisory only, never scored.
 *
 * `readiness.ts` deliberately never asks a model for a requirement's verdict —
 * `monitor.ts` explains why: a confident, plausible, unfounded answer is worse
 * than an honest MANUAL gap, because the gap gets fixed and the plausible
 * answer gets believed until an assessor pulls on it. That decision stands.
 *
 * This module does something narrower and safer: it reads text the laboratory
 * already wrote — SOPs, protocols, nonconformity narratives, the notes behind
 * a MANUAL attestation — and asks a model to flag things a reviewer would want
 * a second look at (a vague acceptance criterion, a step that contradicts
 * another SOP, an attestation note that doesn't actually address the clause).
 * Nothing it returns sets a requirement's state or moves the score. It is
 * surfaced in its own panel, labeled as AI-generated, and a human decides what
 * to do with it — exactly the same posture Archon takes with a MANUAL
 * requirement itself.
 */

import { z } from "zod";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  complianceItemStatus,
  complianceCheck,
  complianceFramework,
  nonconformity,
  protocolTemplate,
  sop,
} from "@/src/lib/db/schema";
import { getAiClient, modelFor, stripCodeFence } from "@/src/lib/ai/openrouter";

export interface ScanCandidate {
  sourceType: "sop" | "protocol" | "nonconformity" | "attestation";
  sourceId: string;
  sourceLabel: string;
  text: string;
}

export interface AiFindingDraft {
  sourceType: ScanCandidate["sourceType"];
  sourceId: string;
  sourceLabel: string;
  severity: "info" | "low" | "medium" | "high";
  title: string;
  summary: string;
  frameworkCodes: string[];
}

/** Cap on how much of a document goes into the prompt. This reviews text, not files. */
const MAX_CHARS_PER_ITEM = 4_000;
/** Cap on how many items one scan reviews, so a run has a bounded cost and duration. */
const MAX_ITEMS_PER_SCAN = 20;

/** Gather the free-text content worth an AI reviewer's attention. File-only SOPs (a PDF upload) are skipped — there is no text to read. */
export async function gatherScanCandidates(organizationId: string): Promise<ScanCandidate[]> {
  const [sops, protocols, nonconformities, attestations] = await Promise.all([
    db.query.sop.findMany({
      where: and(eq(sop.organizationId, organizationId), eq(sop.sopType, "steps")),
      orderBy: desc(sop.updatedAt),
      limit: 15,
    }),
    db.query.protocolTemplate.findMany({
      where: eq(protocolTemplate.organizationId, organizationId),
      orderBy: desc(protocolTemplate.updatedAt),
      limit: 10,
    }),
    db.query.nonconformity.findMany({
      where: eq(nonconformity.organizationId, organizationId),
      orderBy: desc(nonconformity.createdAt),
      limit: 10,
    }),
    db
      .select({
        requirementKey: complianceItemStatus.requirementKey,
        evidence: complianceItemStatus.evidence,
        notes: complianceItemStatus.notes,
        frameworkCode: complianceFramework.code,
      })
      .from(complianceItemStatus)
      .innerJoin(complianceCheck, eq(complianceCheck.id, complianceItemStatus.checkId))
      .innerJoin(complianceFramework, eq(complianceFramework.id, complianceCheck.frameworkId))
      .where(
        and(
          eq(complianceCheck.organizationId, organizationId),
          eq(complianceItemStatus.status, "COMPLIANT"),
        ),
      )
      .limit(15),
  ]);

  const candidates: ScanCandidate[] = [];

  for (const s of sops) {
    const stepText = (s.steps ?? [])
      .map((step) => `${step.title ?? ""}: ${step.instructions ?? ""}`)
      .join("\n");
    const text = [s.description, stepText].filter(Boolean).join("\n\n").trim();
    if (text) candidates.push({ sourceType: "sop", sourceId: s.id, sourceLabel: s.title, text });
  }

  for (const p of protocols) {
    const stepText = (p.steps ?? [])
      .map((step) => `${step.title ?? ""}: ${step.instructions ?? ""}`)
      .join("\n");
    const text = [p.description, stepText].filter(Boolean).join("\n\n").trim();
    if (text) candidates.push({ sourceType: "protocol", sourceId: p.id, sourceLabel: p.name, text });
  }

  for (const nc of nonconformities) {
    const text = [nc.description, nc.immediateAction, nc.rootCause].filter(Boolean).join("\n\n").trim();
    if (text)
      candidates.push({
        sourceType: "nonconformity",
        sourceId: nc.id,
        sourceLabel: `${nc.reference}: ${nc.title}`,
        text,
      });
  }

  for (const a of attestations) {
    const text = [a.evidence, a.notes].filter(Boolean).join("\n\n").trim();
    if (text)
      candidates.push({
        sourceType: "attestation",
        sourceId: `${a.frameworkCode}:${a.requirementKey}`,
        sourceLabel: `Attestation — ${a.frameworkCode} ${a.requirementKey}`,
        text,
      });
  }

  // Most recently touched first — that is what changed since the last scan and
  // is worth the model's attention before anything older.
  return candidates.slice(0, MAX_ITEMS_PER_SCAN).map((c) => ({
    ...c,
    text: c.text.slice(0, MAX_CHARS_PER_ITEM),
  }));
}

const findingSchema = z.object({
  severity: z.enum(["info", "low", "medium", "high"]),
  title: z.string().min(1).max(140),
  summary: z.string().min(1).max(600),
  frameworkCodes: z.array(z.string()).max(6).optional(),
});
const responseSchema = z.object({ findings: z.array(findingSchema).max(5) });

const SYSTEM_PROMPT = `You are assisting a laboratory quality manager reviewing their own documents for accreditation readiness (ISO/IEC 17025, GLP, GDPR, HIPAA and similar).

You will be shown one document. Identify only concrete, specific concerns: missing required elements, vague or unverifiable language, internal contradictions, or content that would draw an assessor's attention. Do not invent problems, do not comment on formatting or tone, and do not state that the document is compliant or satisfactory — that determination is not yours to make.

If the document has no notable concerns, return an empty findings array. Do not pad with trivial observations to have something to say.

Respond with strict JSON only, matching: { "findings": [ { "severity": "info"|"low"|"medium"|"high", "title": string, "summary": string, "frameworkCodes": string[] } ] }. At most 5 findings per document.`;

/** Review one candidate and return validated findings. Never throws for a bad model response — an unparseable reply just yields no findings for that item. */
async function scanOne(candidate: ScanCandidate): Promise<AiFindingDraft[]> {
  const client = getAiClient();

  const completion = await client.chat.completions.create({
    model: modelFor("classification"),
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `Document type: ${candidate.sourceType}\nTitle: ${candidate.sourceLabel}\n\n${candidate.text}`,
      },
    ],
    temperature: 0,
    max_tokens: 1200,
  });

  const raw = completion.choices[0]?.message?.content ?? "";
  let parsed: unknown;
  try {
    parsed = JSON.parse(stripCodeFence(raw));
  } catch {
    return [];
  }

  const result = responseSchema.safeParse(parsed);
  if (!result.success) return [];

  return result.data.findings.map((f) => ({
    sourceType: candidate.sourceType,
    sourceId: candidate.sourceId,
    sourceLabel: candidate.sourceLabel,
    severity: f.severity,
    title: f.title,
    summary: f.summary,
    frameworkCodes: f.frameworkCodes ?? [],
  }));
}

export interface AiScanResult {
  itemsScanned: number;
  findings: AiFindingDraft[];
  model: string;
}

/**
 * Run one AI compliance scan for an organization.
 *
 * Items are reviewed one at a time and sequentially, not in parallel — this is
 * an advisory feature riding on whatever AI budget the laboratory has
 * configured, not a latency-sensitive path, and sequential requests are easier
 * to reason about when OpenRouter or a local runtime start rate-limiting.
 */
export async function runAiComplianceScan(organizationId: string): Promise<AiScanResult> {
  const candidates = await gatherScanCandidates(organizationId);
  const model = modelFor("classification");

  const findings: AiFindingDraft[] = [];
  for (const candidate of candidates) {
    try {
      findings.push(...(await scanOne(candidate)));
    } catch (error) {
      // One document failing to scan (rate limit, transient provider error)
      // must not lose the findings already gathered from the rest.
      console.error(`AI compliance scan failed for ${candidate.sourceType}:${candidate.sourceId}:`, error);
    }
  }

  return { itemsScanned: candidates.length, findings, model };
}
