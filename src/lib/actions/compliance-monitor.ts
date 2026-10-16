"use server";

import { revalidatePath } from "next/cache";
import { checkEntitlement, tryOrgAccess, tryWriteAccess } from "@/src/lib/auth/access";
import { runComplianceMonitor, type MonitorResult } from "@/src/lib/compliance/monitor";
import { getRecentComplianceScans } from "@/src/lib/db/queries/compliance";
import { logAuditEvent } from "./audit";
import { FEATURES } from "@/src/lib/licence/types";

/**
 * Manual compliance sweep.
 *
 * The same engine the scheduler runs, triggered by a person. Kept as a server
 * action rather than an API route because it is a mutation of this
 * organization's compliance record and belongs behind the same membership
 * check as every other one — the scheduled endpoint is separate precisely
 * because it has no session to check.
 *
 * Deliberately available to any member, not only admins. A sweep measures; it
 * does not assert anything on the laboratory's behalf, and a technician who
 * suspects something has drifted should be able to look.
 */
export async function runComplianceSweepAction(orgSlug: string): Promise<
  | { success: true; result: MonitorResult }
  | { success: false; error: string }
> {
  const auth = await tryWriteAccess(orgSlug);
  if (!auth.ok) return { success: false, error: auth.error };

  const gate = checkEntitlement(auth.ctx, FEATURES.ACCREDITATION);
  if (!gate.ok) return { success: false, error: gate.error };
  const { ctx } = auth;

  try {
    const result = await runComplianceMonitor(ctx.organizationId, {
      trigger: "manual",
    });

    // The sweep itself is an event in the laboratory's history: who asked, when,
    // and what moved. Recorded against the scan so the trail points at evidence.
    await logAuditEvent({
      action: "RUN_COMPLIANCE_SWEEP",
      resourceType: "COMPLIANCE_SCAN",
      resourceId: result.scanId,
      organizationId: ctx.organizationId,
      metadata: {
        trigger: "manual",
        overallScore: result.overallScore,
        previousScore: result.previousScore,
        frameworkCount: result.frameworkCount,
        requirementCount: result.requirementCount,
        satisfied: result.satisfied,
        partial: result.partial,
        notSatisfied: result.notSatisfied,
        manual: result.manual,
        driftCount: result.drift.length,
        systemsProbed: result.estate.systemsProbed,
        systemsUnreachable: result.estate.systemsUnreachable,
        externalFailures: result.estate.failedChecks,
        durationMs: result.durationMs,
      },
    });

    revalidatePath(`/${orgSlug}/compliance`);

    return { success: true, result };
  } catch (error) {
    console.error("Manual compliance sweep failed:", error);
    return {
      success: false,
      error: error instanceof Error ? error.message : "Compliance sweep failed",
    };
  }
}

/** Sweep history for this organization, newest first. */
export async function getComplianceSweepsAction(orgSlug: string, limit = 20) {
  const auth = await tryOrgAccess(orgSlug);
  if (!auth.ok) return [];

  // Returns empty rather than an error to match this action's existing shape —
  // it feeds a list, and an unlicensed laboratory has no sweep history to show.
  const gate = checkEntitlement(auth.ctx, FEATURES.ACCREDITATION);
  if (!gate.ok) return [];

  return getRecentComplianceScans(auth.ctx.organizationId, limit);
}
