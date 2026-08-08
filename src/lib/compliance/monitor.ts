import { desc, eq, inArray } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  complianceCheck,
  complianceFramework,
  complianceItemStatus,
  complianceScan,
  organizationFramework,
} from "@/src/lib/db/schema";
import { assessReadiness, type OrgReadiness } from "./readiness";
import { assessEstate, type EstateAssessment } from "@/src/lib/connectors/probe-runner";

/**
 * Continuous compliance monitoring.
 *
 * Runs on a schedule and answers one question: has anything about this
 * laboratory's compliance posture changed since the last look.
 *
 * ## Everything here is measured
 *
 * There is no inference in this file. Every requirement state comes from one of
 * exactly three sources, and each can be pointed at when an assessor asks where
 * a number came from:
 *
 *   Measured in Archon    — the audit chain verifies, the instrument is in
 *                           calibration, the CAPA is overdue. Facts the
 *                           database can settle exactly.
 *   Measured in the estate— a connected system was asked a read-only question
 *                           and answered. See `estate.ts`.
 *   Attested by a human   — a clause the software cannot see, determined by the
 *                           laboratory and recorded under their name.
 *
 * An earlier version sent the unmeasurable residue to a language model for a
 * verdict. That was removed deliberately. A model asked whether a laboratory's
 * impartiality policy is adequate produces a confident, plausible, unfounded
 * answer — and an unfounded answer that *looks* like evidence is worse than an
 * honest gap, because a gap gets fixed and a plausible answer gets believed
 * until an assessor pulls on it.
 *
 * So a requirement Archon cannot measure stays MANUAL and waits for a person.
 * MANUAL requirements are excluded from the score denominator, so waiting for
 * that person costs the laboratory nothing except an honest number.
 */

export interface ComplianceDrift {
  framework: string;
  key: string;
  title: string;
  from: string;
  to: string;
  evidence: string;
}

export interface MonitorResult {
  organizationId: string;
  scanId: string;
  overallScore: number;
  previousScore: number | null;
  frameworkCount: number;
  requirementCount: number;
  satisfied: number;
  partial: number;
  notSatisfied: number;
  manual: number;
  drift: ComplianceDrift[];
  durationMs: number;
  /** What the connected systems reported this sweep. */
  estate: {
    systemsProbed: number;
    systemsUnreachable: number;
    failedChecks: number;
  };
  /** True when the organization has adopted no frameworks, so nothing was scored. */
  skipped: boolean;
}

/**
 * Run one compliance sweep for an organization.
 *
 * Persists the per-requirement state so the compliance screen shows live
 * results, records the sweep itself for history, and returns what changed.
 */
export async function runComplianceMonitor(
  organizationId: string,
  options: {
    trigger?: "scheduled" | "manual";
    /** Set false to score from the last stored estate results without calling out. */
    probeEstate?: boolean;
  } = {},
): Promise<MonitorResult> {
  const startedAt = Date.now();
  const trigger = options.trigger ?? "scheduled";

  // A laboratory that has adopted nothing has nothing to be measured against.
  // Sweeping it anyway would write empty scans forever and, worse, report a
  // score of zero for a laboratory that has simply not finished setting up.
  const adopted = await db
    .select({ code: organizationFramework.frameworkCode })
    .from(organizationFramework)
    .where(eq(organizationFramework.organizationId, organizationId));

  if (adopted.length === 0) {
    return {
      organizationId,
      scanId: "",
      overallScore: 0,
      previousScore: null,
      frameworkCount: 0,
      requirementCount: 0,
      satisfied: 0,
      partial: 0,
      notSatisfied: 0,
      manual: 0,
      drift: [],
      durationMs: Date.now() - startedAt,
      estate: { systemsProbed: 0, systemsUnreachable: 0, failedChecks: 0 },
      skipped: true,
    };
  }

  // ── Estate first ──────────────────────────────────────────────────────────
  // Interrogate the connected systems before measuring readiness, so the
  // requirement states this sweep records already account for what the rest of
  // the laboratory's software is doing. A failure here is contained: the estate
  // is one input to readiness, and losing it must not cost us the sweep.
  let estate: EstateAssessment | null = null;
  if (options.probeEstate ?? true) {
    try {
      estate = await assessEstate(organizationId);
    } catch (error) {
      console.error(`Estate probe failed for ${organizationId}:`, error);
    }
  }

  const readiness: OrgReadiness = await assessReadiness(organizationId);

  const previousStates = await loadPreviousStates(organizationId);

  const drift: ComplianceDrift[] = [];
  let satisfied = 0;
  let partial = 0;
  let notSatisfied = 0;
  let manual = 0;
  let requirementCount = 0;

  // ── Persist per requirement, and collect drift ────────────────────────────
  for (const framework of readiness.frameworks) {
    const check = await upsertCheck(organizationId, framework.code, framework.name, framework.score);

    for (const requirement of framework.requirements) {
      requirementCount++;

      const compositeKey = `${framework.code}::${requirement.key}`;
      const state = requirement.state;

      switch (state) {
        case "SATISFIED":
          satisfied++;
          break;
        case "PARTIAL":
          partial++;
          break;
        case "NOT_SATISFIED":
          notSatisfied++;
          break;
        default:
          manual++;
      }

      const previous = previousStates.get(compositeKey);
      if (previous && previous !== state) {
        drift.push({
          framework: framework.code,
          key: requirement.key,
          title: requirement.title,
          from: previous,
          to: state,
          evidence: requirement.evidence,
        });
      }

      await db
        .insert(complianceItemStatus)
        .values({
          id: crypto.randomUUID(),
          checkId: check.id,
          requirementKey: requirement.key,
          status: state,
          evidence: requirement.evidence,
          notes: requirement.remediation ?? null,
          updatedBy: null,
          updatedAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [complianceItemStatus.checkId, complianceItemStatus.requirementKey],
          set: {
            status: state,
            evidence: requirement.evidence,
            notes: requirement.remediation ?? null,
            updatedAt: new Date(),
          },
        });
    }
  }

  // ── Reconcile ─────────────────────────────────────────────────────────────
  // Drop assessments for anything no longer adopted. Dropping a framework
  // already clears its rows, but a sweep must also heal state that predates
  // adoption or was left behind by a failed drop — otherwise an evidence pack
  // could assert a position on a standard the laboratory no longer claims.
  await clearUnadoptedChecks(
    organizationId,
    new Set(readiness.frameworks.map((f) => f.code)),
  );

  // ── Record the sweep ──────────────────────────────────────────────────────
  const previousScan = await db.query.complianceScan.findFirst({
    where: eq(complianceScan.organizationId, organizationId),
    orderBy: desc(complianceScan.createdAt),
  });

  const scanId = crypto.randomUUID();
  const durationMs = Date.now() - startedAt;

  const estateSummary = {
    systemsProbed: estate?.probedSystemCount ?? 0,
    systemsUnreachable: estate?.unreachableSystemCount ?? 0,
    failedChecks: estate
      ? estate.systems.reduce((sum, s) => sum + s.results.filter((r) => r.status === "FAIL").length, 0)
      : 0,
  };

  await db.insert(complianceScan).values({
    id: scanId,
    organizationId,
    overallScore: Math.round(readiness.overallScore),
    frameworkCount: readiness.frameworks.length,
    requirementCount,
    satisfiedCount: satisfied,
    partialCount: partial,
    notSatisfiedCount: notSatisfied,
    manualCount: manual,
    drift,
    trigger,
    systemsProbed: estateSummary.systemsProbed,
    systemsUnreachable: estateSummary.systemsUnreachable,
    externalFailures: estateSummary.failedChecks,
    durationMs,
    createdAt: new Date(),
  });

  return {
    organizationId,
    scanId,
    overallScore: Math.round(readiness.overallScore),
    previousScore: previousScan?.overallScore ?? null,
    frameworkCount: readiness.frameworks.length,
    requirementCount,
    satisfied,
    partial,
    notSatisfied,
    manual,
    drift,
    durationMs,
    estate: estateSummary,
    skipped: false,
  };
}

/** Sweep every organization. Used by the scheduled endpoint. */
export async function runComplianceMonitorForAll(): Promise<MonitorResult[]> {
  const orgs = await db.query.organization.findMany({ columns: { id: true } });
  const results: MonitorResult[] = [];

  for (const org of orgs) {
    try {
      results.push(await runComplianceMonitor(org.id, { trigger: "scheduled" }));
    } catch (error) {
      // One organization's failure must not stop the sweep for the rest.
      console.error(`Compliance sweep failed for ${org.id}:`, error);
    }
  }

  return results;
}

// ──────────────────────────────────────────────────────────────────────────────

/**
 * Remove assessments for frameworks this organization no longer holds itself to.
 *
 * Item statuses cascade from the check row, so deleting the check is enough.
 */
async function clearUnadoptedChecks(
  organizationId: string,
  adoptedCodes: Set<string>,
): Promise<void> {
  const checks = await db.query.complianceCheck.findMany({
    where: eq(complianceCheck.organizationId, organizationId),
    with: { framework: { columns: { code: true } } },
    columns: { id: true },
  });

  const stale = checks
    .filter((c) => !c.framework?.code || !adoptedCodes.has(c.framework.code))
    .map((c) => c.id);

  if (stale.length === 0) return;

  await db.delete(complianceCheck).where(inArray(complianceCheck.id, stale));
}

/** The previous state of every requirement, keyed "FRAMEWORK::requirement". */
async function loadPreviousStates(organizationId: string): Promise<Map<string, string>> {
  const checks = await db.query.complianceCheck.findMany({
    where: eq(complianceCheck.organizationId, organizationId),
    with: {
      framework: { columns: { code: true } },
      items: true,
    },
  });

  const map = new Map<string, string>();

  for (const check of checks) {
    const code = check.framework?.code;
    if (!code) continue;
    for (const item of check.items ?? []) {
      map.set(`${code}::${item.requirementKey}`, item.status);
    }
  }

  return map;
}

/**
 * Find or create the check row a framework's requirement states hang off.
 *
 * Frameworks are matched by code. The row is created on adoption, so by the
 * time a sweep runs it exists — but a sweep must not fail on an organization
 * whose adoption predates the framework row, so it is created here if missing.
 */
async function upsertCheck(
  organizationId: string,
  code: string,
  name: string,
  score: number,
) {
  const framework = await db.query.complianceFramework.findFirst({
    where: eq(complianceFramework.code, code),
  });

  let frameworkId = framework?.id;

  if (!frameworkId) {
    frameworkId = crypto.randomUUID();
    await db.insert(complianceFramework).values({
      id: frameworkId,
      organizationId: null,
      name,
      code,
      category: "quality",
      version: "1.0",
      requirements: [],
      isBuiltIn: true,
      createdAt: new Date(),
      updatedAt: new Date(),
    });
  }

  const overallStatus = score >= 90 ? "COMPLIANT" : score >= 60 ? "PARTIAL" : "NON_COMPLIANT";

  const [row] = await db
    .insert(complianceCheck)
    .values({
      id: crypto.randomUUID(),
      organizationId,
      frameworkId,
      overallStatus,
      notes: `Automated sweep — score ${Math.round(score)}%`,
      reviewedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [complianceCheck.organizationId, complianceCheck.frameworkId],
      set: {
        overallStatus,
        notes: `Automated sweep — score ${Math.round(score)}%`,
        updatedAt: new Date(),
      },
    })
    .returning();

  return row;
}
