/**
 * Where the estate meets the frameworks.
 *
 * A connected system's check produces a verdict about a *capability* — this
 * LIMS has no audit trail, that identity server does not require a second
 * factor. A framework requirement is written in different language entirely:
 * "21 CFR 11.10(e): use of secure, computer-generated, time-stamped audit
 * trails". This module is the translation between the two.
 *
 * The mapping is the interesting claim of the whole feature. It says: this
 * clause is not about Archon, it is about the laboratory, and a laboratory
 * whose LIMS records nothing does not satisfy it merely because Archon's own
 * audit chain verifies. That is also exactly what an assessor would say.
 *
 * ## Downgrade only
 *
 * Findings can lower a requirement's state and never raise it. Two reasons, and
 * both matter:
 *
 *   A system describing itself is not evidence. The API reporting "auditing is
 *   enabled" was written by the vendor whose compliance is in question. It is
 *   fine to believe a system that admits a gap; it is not fine to let a system
 *   certify itself as sound.
 *
 *   Connecting more systems must never make a laboratory look *better*. If it
 *   could, the incentive would be to connect whatever flatters the score, and
 *   the number stops meaning anything.
 *
 * So a connection can only ever cost you — which is the correct incentive, and
 * makes a high score with a wide estate worth something.
 */

import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { connectorProbeResult, externalConnector } from "@/src/lib/db/schema";
import type { Capability } from "@/src/lib/connectors/catalogue";
import type { RequirementState } from "./readiness";

/**
 * Which framework requirements each capability speaks to.
 *
 * Deliberately conservative. A capability is listed against a requirement only
 * where a failure in a connected system would genuinely put that clause in
 * doubt — not wherever the words overlap. An over-eager mapping produces a
 * score that collapses the moment anything is connected, which teaches people
 * to disconnect systems rather than fix them.
 */
export const CAPABILITY_REQUIREMENTS: Record<Capability, string[]> = {
  audit_trail: [
    "11_2", // Computer-Generated Audit Trails
    "glp_7", // Raw Data Integrity
    "gcp_5", // Data Integrity and Source Documents
    "alcoa_a", // Attributable
    "alcoa_co", // Complete
  ],
  access_control: [
    "11_5", // System Access Controls
    "11_6", // Authority Checks
    "iso_2", // Confidentiality
    "alcoa_a", // Attributable — a shared login attributes nothing
  ],
  authentication_strength: [
    "11_5", // System Access Controls
    "11_3", // Electronic Signature Uniqueness
  ],
  electronic_signature: [
    "11_3", // Electronic Signature Uniqueness
    "11_4", // Signature Manifestations
  ],
  data_retention: [
    "oecd_6", // Retention and Archiving
    "11_8", // Record Copies
    "alcoa_en", // Enduring
    "alcoa_av", // Available
  ],
  encryption: [
    "iso_2", // Confidentiality
    "11_5", // System Access Controls
  ],
  backup: [
    "alcoa_en", // Enduring
    "alcoa_av", // Available
    "11_8", // Record Copies
  ],
  // A system being unreachable says nothing about the laboratory's compliance —
  // it says something about the network. It is surfaced on the systems screen
  // but must never move a requirement.
  reachability: [],
};

export interface EstateFinding {
  system: string;
  capability: Capability;
  detail: string;
}

export interface EstateFindings {
  /** Requirement key → the findings that bear on it. */
  byRequirement: Map<string, EstateFinding[]>;
  /** Systems that were interrogated, for the evidence line. */
  systemNames: string[];
  connectedSystemCount: number;
  unreachableSystemCount: number;
  hasAnyFindings: boolean;
}

const EMPTY: EstateFindings = {
  byRequirement: new Map(),
  systemNames: [],
  connectedSystemCount: 0,
  unreachableSystemCount: 0,
  hasAnyFindings: false,
};

/**
 * Load the last measured estate results.
 *
 * Reads only — no network. The sweep refreshes these rows; everything else
 * (the dashboard, the evidence pack, an ad-hoc readiness call) reads what the
 * last sweep found. That keeps a page load from depending on whether somebody
 * else's LIMS is up.
 */
export async function loadEstateFindings(organizationId: string): Promise<EstateFindings> {
  const [results, connectors] = await Promise.all([
    db.query.connectorProbeResult.findMany({
      where: eq(connectorProbeResult.organizationId, organizationId),
    }),
    db.query.externalConnector.findMany({
      where: eq(externalConnector.organizationId, organizationId),
      columns: { id: true, name: true, complianceEnabled: true },
    }),
  ]);

  if (connectors.length === 0) return EMPTY;

  const nameById = new Map(connectors.map((c) => [c.id, c.name]));
  const byRequirement = new Map<string, EstateFinding[]>();

  const unreachable = new Set<string>();

  for (const row of results) {
    const system = nameById.get(row.connectorId) ?? "an unnamed system";

    if (row.capability === "reachability" && (row.status === "FAIL" || row.status === "ERROR")) {
      unreachable.add(row.connectorId);
    }

    // Only a definite failure moves anything. UNKNOWN and ERROR mean Archon
    // could not see, which is not the same as the laboratory falling short.
    if (row.status !== "FAIL") continue;

    const capability = row.capability as Capability;
    for (const requirementKey of CAPABILITY_REQUIREMENTS[capability] ?? []) {
      const list = byRequirement.get(requirementKey) ?? [];
      list.push({ system, capability, detail: row.detail });
      byRequirement.set(requirementKey, list);
    }
  }

  return {
    byRequirement,
    systemNames: connectors.filter((c) => c.complianceEnabled).map((c) => c.name),
    connectedSystemCount: connectors.length,
    unreachableSystemCount: unreachable.size,
    hasAnyFindings: byRequirement.size > 0,
  };
}

/**
 * Apply estate findings to one requirement.
 *
 * Returns the possibly-downgraded state and an evidence line that names the
 * system responsible. Naming it matters: "partially satisfied" tells a quality
 * manager nothing, while "the audit trail requirement is met in Archon but the
 * connected LIMS records no changes" tells them exactly what to go and fix.
 */
export function applyEstateFindings(
  requirementKey: string,
  state: RequirementState,
  evidence: string,
  findings: EstateFindings,
): { state: RequirementState; evidence: string; downgraded: boolean } {
  const relevant = findings.byRequirement.get(requirementKey);
  if (!relevant || relevant.length === 0) {
    return { state, evidence, downgraded: false };
  }

  // Already the worst state — nothing to lower, but the finding is still worth
  // recording so the remediation names every place the gap lives.
  const lowered: RequirementState =
    state === "NOT_SATISFIED" ? "NOT_SATISFIED" : "PARTIAL";

  const systems = [...new Set(relevant.map((f) => f.system))];
  const lines = relevant.map((f) => `  • ${f.system}: ${f.detail}`).join("\n");

  const note =
    state === "SATISFIED"
      ? `\n\nThis requirement is satisfied within Archon, but ${
          systems.length === 1 ? "a connected system does not meet it" : "connected systems do not meet it"
        }:\n${lines}\n\nAn assessment covers the laboratory, not one application, so this requirement is reported as partially satisfied.`
      : `\n\nConnected systems also fall short of this requirement:\n${lines}`;

  return {
    state: lowered,
    evidence: `${evidence}${note}`,
    downgraded: lowered !== state,
  };
}
