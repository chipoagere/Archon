import { NextRequest, NextResponse } from "next/server";
import { runComplianceMonitorForAll } from "@/src/lib/compliance/monitor";
import { env } from "@/src/lib/env";

/**
 * Scheduled compliance sweep.
 *
 *   POST /api/compliance/monitor
 *   Authorization: Bearer <WATCHDOG_SECRET>
 *
 * Point a scheduler at this every ten minutes. Each sweep re-measures every
 * computable requirement across every organization, records what changed, and
 * consults a model only for the requirements whose evidence has moved.
 *
 * Shares WATCHDOG_SECRET with the sensor watchdog: both are the same kind of
 * thing — an unattended job the deployment runs against itself — and a second
 * secret to lose helps nobody.
 */

export const dynamic = "force-dynamic";
export const maxDuration = 300;

export async function POST(req: NextRequest) {
  if (env.WATCHDOG_SECRET) {
    if (req.headers.get("authorization") !== `Bearer ${env.WATCHDOG_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
  }

  const startedAt = Date.now();

  try {
    const results = await runComplianceMonitorForAll();

    const drifted = results.filter((r) => r.drift.length > 0);

    return NextResponse.json({
      organizations: results.length,
      ranAt: new Date().toISOString(),
      durationMs: Date.now() - startedAt,
      // The interesting half: a score that has not moved needs no attention.
      changed: drifted.map((r) => ({
        organizationId: r.organizationId,
        score: r.overallScore,
        previousScore: r.previousScore,
        drift: r.drift,
      })),
      summary: results.map((r) => ({
        organizationId: r.organizationId,
        score: r.overallScore,
        satisfied: r.satisfied,
        partial: r.partial,
        notSatisfied: r.notSatisfied,
        manual: r.manual,
        systemsProbed: r.estate.systemsProbed,
        externalFailures: r.estate.failedChecks,
        skipped: r.skipped,
      })),
    });
  } catch (error) {
    console.error("Compliance sweep failed:", error);
    return NextResponse.json({ error: "Compliance sweep failed" }, { status: 500 });
  }
}
