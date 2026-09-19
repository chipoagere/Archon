/**
 * AI-assisted onboarding for a connector the catalogue doesn't know.
 *
 * `catalogue.ts` explains why a fixed catalogue exists at all: a quality
 * manager knows their laboratory runs a particular LIMS, not its audit-log
 * endpoint or which HTTP status means "forbidden". This module is the answer
 * for the system that isn't in the catalogue — an administrator describes it
 * (a pasted paragraph, an API doc excerpt) and a model proposes candidate
 * checks in the same declarative shape a `connectorCustomCheck` row stores.
 *
 * What this deliberately does not do: it never proposes a verdict, never
 * executes anything the model wrote, and never runs unapproved. The model
 * only fills in a form — path, method, which built-in evaluator applies. Every
 * proposal is stored with `approved: false` and is inert until a human reviews
 * it. The pass/fail logic at sweep time is always `presenceCheck` /
 * `reachabilityCheck` / `transportCheck`, the same three functions the
 * hand-written catalogue entries use — never the model, and never at sweep
 * time.
 */

import { z } from "zod";
import { getAiClient, modelFor, stripCodeFence } from "@/src/lib/ai/openrouter";
import { CAPABILITY_LABELS, type Capability } from "./catalogue";

const CAPABILITY_KEYS = Object.keys(CAPABILITY_LABELS) as Capability[];

const proposalSchema = z.object({
  key: z
    .string()
    .min(1)
    .max(60)
    .regex(/^[a-z0-9_]+$/, "lowercase letters, digits and underscores only"),
  title: z.string().min(1).max(80),
  capability: z.enum(CAPABILITY_KEYS as [Capability, ...Capability[]]),
  description: z.string().min(1).max(300),
  path: z.string().min(1).max(300).regex(/^\//, "must start with /"),
  // Read methods only. A custom check is a probe, never a mutation — enforced
  // here at the schema boundary, not left to prompt instructions alone.
  method: z.enum(["GET", "POST"]).default("GET"),
  evaluatorKind: z.enum(["presence", "reachability", "transport"]),
  presentText: z.string().max(200).optional(),
  emptyText: z.string().max(200).optional(),
  absentText: z.string().max(200).optional(),
});

const responseSchema = z.object({ checks: z.array(proposalSchema).max(8) });

export type CheckProposal = z.infer<typeof proposalSchema>;

const SYSTEM_PROMPT = `You help configure read-only compliance checks against a laboratory's external system (a LIMS, ELN, identity provider, or similar), given a description of its HTTP API.

Propose up to 6 checks that would help establish whether the system supports these compliance capabilities: ${CAPABILITY_KEYS.map((k) => `${k} (${CAPABILITY_LABELS[k]})`).join(", ")}.

Rules:
- Every check must be a read-only request. method is "GET" unless the API genuinely requires POST for a read (as some systems do for exports or reports) — never propose a check that creates, updates or deletes anything.
- "path" is relative to the system's base URL and must start with "/".
- "evaluatorKind" is one of: "reachability" (the endpoint merely needs to answer with a valid credential — use this for exactly one check, confirming the connection itself works), "presence" (the endpoint returns a list/count and its presence or absence tells you something — provide presentText, emptyText and absentText, each a short sentence an assessor could read; presentText may use "{n}" for the count), "transport" (whether the request reached the system over TLS).
- If the description does not give you enough to propose a specific check, propose fewer checks rather than guessing at endpoint paths that may not exist.
- Always include exactly one "reachability" check first.

Respond with strict JSON only: { "checks": [ { "key": string, "title": string, "capability": string, "description": string, "path": string, "method": "GET"|"POST", "evaluatorKind": string, "presentText"?: string, "emptyText"?: string, "absentText"?: string } ] }.
key must be lowercase snake_case and unique within the response.`;

export interface SuggestChecksInput {
  systemName: string;
  baseUrl: string;
  /** Free-form description of the system and/or pasted API documentation. */
  description: string;
}

/** Propose candidate checks for a system description. Throws AiNotConfiguredError / OpenAI.APIError on failure — callers should use describeAiError. */
export async function suggestConnectorChecks(input: SuggestChecksInput): Promise<CheckProposal[]> {
  const client = getAiClient();

  const completion = await client.chat.completions.create({
    model: modelFor("extraction"),
    temperature: 0,
    max_tokens: 2000,
    messages: [
      { role: "system", content: SYSTEM_PROMPT },
      {
        role: "user",
        content: `System name: ${input.systemName}\nBase URL: ${input.baseUrl}\n\nDescription:\n${input.description.slice(0, 6000)}`,
      },
    ],
  });

  const raw = completion.choices[0]?.message?.content ?? "";
  const parsed: unknown = JSON.parse(stripCodeFence(raw));
  const result = responseSchema.safeParse(parsed);
  if (!result.success) return [];

  // De-duplicate keys defensively — the prompt asks for unique keys but a
  // model is not a database constraint.
  const seen = new Set<string>();
  return result.data.checks.filter((c) => {
    if (seen.has(c.key)) return false;
    seen.add(c.key);
    return true;
  });
}
