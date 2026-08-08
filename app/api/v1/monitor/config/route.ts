import { NextRequest, NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { monitorDevice, monitorEnvironment, type MonitorParameter } from "@/src/lib/db/schema";
import { authenticateDevice, clientIpFrom } from "@/src/lib/monitoring/device-auth";

/**
 * Device configuration.
 *
 *   GET /api/v1/monitor/config
 *   Authorization: Bearer ark_dev_...
 *
 * This is what makes the installation configurable from the application rather
 * than from a soldering iron. The device polls this on boot and periodically;
 * changing a sampling interval or a threshold in Archon reaches the sensor
 * without anyone walking to the freezer with a laptop.
 *
 * Not licence-gated. A device must always be able to learn that it has been
 * disabled or reconfigured, and this endpoint returns no laboratory data —
 * only the device's own settings.
 */

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const auth = await authenticateDevice(req.headers.get("authorization"));
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { device } = auth;

  // A device registered but not yet reporting has no environment. That is a
  // normal state, not an error: it gets an empty parameter list and starts
  // sending, and Archon builds the environment from what arrives.
  const environment = device.environmentId
    ? await db.query.monitorEnvironment.findFirst({
        where: eq(monitorEnvironment.id, device.environmentId),
        columns: { id: true, name: true, isActive: true, parameters: true },
      })
    : null;

  // Polling config counts as contact: a device that is powered and reachable
  // but has nothing new to report should not be declared offline.
  const now = new Date();
  await db
    .update(monitorDevice)
    .set({ lastSeenAt: now, ipAddress: clientIpFrom(req.headers), updatedAt: now })
    .where(eq(monitorDevice.id, device.id));

  const parameters = environment
    ? ((environment.parameters as MonitorParameter[]) ?? [])
    : [];

  return NextResponse.json({
    device: {
      id: device.id,
      name: device.name,
      enabled: device.enabled && (environment?.isActive ?? true),
    },
    environment: environment
      ? { id: environment.id, name: environment.name }
      : null,
    /** Seconds between samples. The firmware sleeps for this long. */
    sampleIntervalSeconds: device.sampleIntervalSeconds,
    /** Silence after which Archon will raise an offline alert. */
    offlineAfterSeconds: device.offlineAfterSeconds,
    /**
     * Exactly the parameter names the ingest endpoint will accept. Sending the
     * thresholds too lets the firmware decide locally — a device that can see
     * it is out of range can sound a local buzzer even if the network is down,
     * which is the case where an alarm matters most.
     */
    parameters: parameters.map((p) => ({
      name: p.name,
      unit: p.unit,
      minThreshold: p.minThreshold ?? null,
      maxThreshold: p.maxThreshold ?? null,
      alertEnabled: p.alertEnabled,
    })),
    serverTime: now.toISOString(),
  });
}
