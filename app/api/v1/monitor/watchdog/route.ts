import { NextRequest, NextResponse } from "next/server";
import { runOfflineWatchdog } from "@/src/lib/monitoring/ingest";
import { env } from "@/src/lib/env";

/**
 * Offline watchdog.
 *
 *   POST /api/v1/monitor/watchdog
 *   Authorization: Bearer <WATCHDOG_SECRET>
 *
 * Point a scheduler at this — a Dokploy cron, a systemd timer, or any external
 * uptime service — every few minutes. It raises an alert for each device that
 * has stopped reporting.
 *
 * The dashboard also runs this check when it loads, so a deployment with no
 * scheduler is not left blind. That is a weaker guarantee, because it only
 * fires when somebody is looking, which is exactly when they would notice
 * anyway. A scheduler is what makes this an alarm rather than a report.
 *
 * Not licence-gated by design: whatever the billing state, a laboratory must
 * be told when its sensors have gone quiet.
 */

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  // Fail closed rather than open. An unset secret must refuse the request, not
  // silently run the sweep for anyone who asks — this also returns per-device
  // and per-organization detail in its response, not merely a side effect.
  if (!env.WATCHDOG_SECRET || req.headers.get("authorization") !== `Bearer ${env.WATCHDOG_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runOfflineWatchdog();
    return NextResponse.json({
      checked: result.checked,
      wentOffline: result.wentOffline.length,
      devices: result.wentOffline,
      ranAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Watchdog failed:", error);
    return NextResponse.json({ error: "Watchdog failed" }, { status: 500 });
  }
}
