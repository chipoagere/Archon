import { NextRequest, NextResponse } from "next/server";
import { runExpiryWatchdog } from "@/src/lib/inventory/stock-alerts";
import { env } from "@/src/lib/env";

/**
 * Expiry watchdog.
 *
 *   POST /api/v1/inventory/watchdog
 *   Authorization: Bearer <WATCHDOG_SECRET>
 *
 * Point a scheduler at this — a Dokploy cron, a systemd timer, or any external
 * uptime service — daily. It raises an alert for every consumable that has
 * reached its expiry warning window or its expiry date.
 *
 * Shares WATCHDOG_SECRET with the sensor watchdog at /api/v1/monitor/watchdog
 * rather than minting a second secret: both exist for the same reason — an
 * external scheduler poking a sweep that would otherwise only run when
 * somebody happens to load the page.
 *
 * The Stock Room page also runs this check when it loads, so a deployment
 * with no scheduler configured is not left blind. See runExpiryWatchdog for
 * why that alone is not a substitute for a real schedule.
 */

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  if (!env.WATCHDOG_SECRET || req.headers.get("authorization") !== `Bearer ${env.WATCHDOG_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const result = await runExpiryWatchdog();
    return NextResponse.json({
      checked: result.checked,
      raised: result.raised.length,
      items: result.raised,
      ranAt: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Inventory watchdog failed:", error);
    return NextResponse.json({ error: "Watchdog failed" }, { status: 500 });
  }
}
