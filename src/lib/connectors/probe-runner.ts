/**
 * Interrogating the estate.
 *
 * Archon's readiness engine answers "is *this application* being run
 * compliantly". That was always the smaller question. A laboratory does not
 * hold its accreditation on one application: the samples are in a LIMS, the
 * clinical data is in REDCap, the raw instrument files are on object storage,
 * and identity is in an SSO server. An assessor examines all of it. A readiness
 * score that only sees Archon is describing a corner of the room and calling it
 * the building.
 *
 * This module reaches into the connected systems and asks each one the
 * questions its catalogue entry declares. The results feed the same sweep that
 * measures Archon itself, so drift in the estate shows up beside drift at home.
 *
 * ## What this deliberately does not do
 *
 * It never *raises* a requirement's state. External evidence can reveal a gap;
 * it cannot close one. If Archon cannot verify a requirement internally, a
 * third-party system reporting "yes, we do that" is hearsay — the system is
 * describing itself, through an API written by the same vendor whose compliance
 * is in question. Downgrade-only keeps the score honest, and means connecting a
 * system can never flatter a laboratory into thinking it is more ready than it
 * is.
 *
 * It is also read-only. Every catalogue check is a GET or a scoped POST that
 * reads configuration. Archon holds credentials to other people's systems and
 * must be incapable of changing them.
 */

import { and, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { connectorCustomCheck, connectorProbeResult, externalConnector } from "@/src/lib/db/schema";
import { connectorFetch } from "./http";
import { openAuth } from "./credentials";
import { toCatalogueCheck } from "./custom-checks";
import {
  catalogueEntry,
  type Capability,
  type CatalogueCheck,
  type CheckStatus,
} from "./catalogue";

export interface SystemCheckResult {
  checkKey: string;
  title: string;
  capability: Capability;
  status: CheckStatus;
  detail: string;
  statusCode: number | null;
  durationMs: number;
}

export interface SystemAssessment {
  connectorId: string;
  connectorName: string;
  catalogueId: string | null;
  catalogueName: string | null;
  baseUrl: string;
  /** True when the system could not be reached at all. */
  unreachable: boolean;
  results: SystemCheckResult[];
}

export interface EstateAssessment {
  organizationId: string;
  systems: SystemAssessment[];
  /** Capabilities with at least one FAIL somewhere in the estate. */
  failingCapabilities: Set<Capability>;
  /** Per capability, the systems that failed it — used to write evidence. */
  failuresByCapability: Map<Capability, { system: string; detail: string }[]>;
  probedSystemCount: number;
  unreachableSystemCount: number;
}

/**
 * Run one system's checks.
 *
 * Checks run in sequence rather than in parallel. A laboratory instrument
 * server is not a cloud API — several of these run on hardware under a bench,
 * and firing a system's whole check suite at it simultaneously is a way to
 * find that out the hard way.
 */
export async function probeSystem(
  connector: typeof externalConnector.$inferSelect,
): Promise<SystemAssessment> {
  const entry = catalogueEntry(connector.catalogueId);

  const assessment: SystemAssessment = {
    connectorId: connector.id,
    connectorName: connector.name,
    catalogueId: connector.catalogueId,
    catalogueName: entry?.name ?? null,
    baseUrl: connector.baseUrl,
    unreachable: false,
    results: [],
  };

  // Administrator-approved checks, whether AI-proposed or hand-written, run
  // exactly like a catalogue entry's own checks — same evaluator functions,
  // same downgrade-only scoring. Unapproved proposals are never fetched here.
  const approvedCustom = await db.query.connectorCustomCheck.findMany({
    where: and(eq(connectorCustomCheck.connectorId, connector.id), eq(connectorCustomCheck.approved, true)),
  });
  const customChecks = approvedCustom.map(toCatalogueCheck);

  const checks: CatalogueCheck[] = [...(entry?.checks ?? []), ...customChecks];

  // A hand-configured connector with nothing approved has no declared checks.
  // That is not a failure — Archon simply has no idea what to ask a system it
  // was never taught about.
  if (checks.length === 0) return assessment;

  let auth;
  try {
    auth = openAuth(connector.auth);
  } catch (error) {
    assessment.unreachable = true;
    assessment.results = checks.map((check) => ({
      checkKey: check.key,
      title: check.title,
      capability: check.capability,
      status: "ERROR" as const,
      detail: error instanceof Error ? error.message : "The stored credential could not be read.",
      statusCode: null,
      durationMs: 0,
    }));
    return assessment;
  }

  const ctx = { baseUrl: connector.baseUrl, connectorName: connector.name };

  for (const check of checks) {
    const res = await connectorFetch({
      baseUrl: connector.baseUrl,
      path: check.path,
      method: check.method ?? "GET",
      auth,
      query: check.query,
      body: check.body,
      headers: connector.defaultHeaders as Record<string, string>,
      allowPrivateNetwork: connector.allowPrivateNetwork,
    });

    let outcome;
    try {
      outcome = check.evaluate(res, ctx);
    } catch (error) {
      // A malformed response must not take the sweep down.
      outcome = {
        status: "ERROR" as const,
        detail:
          error instanceof Error
            ? `The response could not be interpreted: ${error.message}`
            : "The response could not be interpreted.",
      };
    }

    assessment.results.push({
      checkKey: check.key,
      title: check.title,
      capability: check.capability,
      status: outcome.status,
      detail: outcome.detail,
      statusCode: res.status,
      durationMs: res.durationMs,
    });

    // If the system cannot be reached at all, the remaining checks would each
    // spend their full timeout rediscovering that. Stop and say so once.
    if (check.capability === "reachability" && (outcome.status === "FAIL" || outcome.status === "ERROR")) {
      assessment.unreachable = true;
      for (const remaining of checks.slice(checks.indexOf(check) + 1)) {
        assessment.results.push({
          checkKey: remaining.key,
          title: remaining.title,
          capability: remaining.capability,
          status: "UNKNOWN",
          detail: "Not assessed — the system could not be reached.",
          statusCode: null,
          durationMs: 0,
        });
      }
      break;
    }
  }

  return assessment;
}

/** Persist a system's results, one row per check, overwriting the last sweep's. */
async function persist(organizationId: string, assessment: SystemAssessment): Promise<void> {
  for (const result of assessment.results) {
    await db
      .insert(connectorProbeResult)
      .values({
        id: crypto.randomUUID(),
        connectorId: assessment.connectorId,
        organizationId,
        checkKey: result.checkKey,
        capability: result.capability,
        status: result.status,
        detail: result.detail,
        statusCode: result.statusCode,
        durationMs: result.durationMs,
        measuredAt: new Date(),
      })
      .onConflictDoUpdate({
        target: [connectorProbeResult.connectorId, connectorProbeResult.checkKey],
        set: {
          capability: result.capability,
          status: result.status,
          detail: result.detail,
          statusCode: result.statusCode,
          durationMs: result.durationMs,
          measuredAt: new Date(),
        },
      });
  }

  await db
    .update(externalConnector)
    .set({ lastProbedAt: new Date() })
    .where(eq(externalConnector.id, assessment.connectorId));
}

/**
 * Interrogate every connected system for an organization.
 *
 * One system failing — being down, having a rotated credential — must not stop
 * the others being assessed. A partial view of the estate is far better than
 * none, and "this system could not be reached" is itself a finding worth
 * showing rather than an error worth throwing.
 */
export async function assessEstate(organizationId: string): Promise<EstateAssessment> {
  const connectors = await db.query.externalConnector.findMany({
    where: and(
      eq(externalConnector.organizationId, organizationId),
      eq(externalConnector.complianceEnabled, true),
    ),
  });

  const systems: SystemAssessment[] = [];

  for (const connector of connectors) {
    if (connector.status === "paused") continue;

    try {
      const assessment = await probeSystem(connector);
      await persist(organizationId, assessment);
      systems.push(assessment);
    } catch (error) {
      console.error(`Estate probe failed for connector ${connector.id}:`, error);
      systems.push({
        connectorId: connector.id,
        connectorName: connector.name,
        catalogueId: connector.catalogueId,
        catalogueName: catalogueEntry(connector.catalogueId)?.name ?? null,
        baseUrl: connector.baseUrl,
        unreachable: true,
        results: [],
      });
    }
  }

  const failuresByCapability = new Map<Capability, { system: string; detail: string }[]>();

  for (const system of systems) {
    for (const result of system.results) {
      if (result.status !== "FAIL") continue;
      const existing = failuresByCapability.get(result.capability) ?? [];
      existing.push({ system: system.connectorName, detail: result.detail });
      failuresByCapability.set(result.capability, existing);
    }
  }

  return {
    organizationId,
    systems,
    failingCapabilities: new Set(failuresByCapability.keys()),
    failuresByCapability,
    probedSystemCount: systems.length,
    unreachableSystemCount: systems.filter((s) => s.unreachable).length,
  };
}

/** Read the last stored estate results without making any network calls. */
export async function getStoredEstateResults(organizationId: string) {
  return db.query.connectorProbeResult.findMany({
    where: eq(connectorProbeResult.organizationId, organizationId),
  });
}
