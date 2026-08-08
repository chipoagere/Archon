import { NextRequest, NextResponse } from "next/server";
import { getEntitlements } from "@/src/lib/licence/entitlements";
import { FEATURES } from "@/src/lib/licence/types";
import { checkRateLimit } from "@/src/lib/security/rate-limit";
import { authenticateDevice, clientIpFrom } from "@/src/lib/monitoring/device-auth";
import {
  ingestDeviceReadings,
  MAX_READINGS_PER_REQUEST,
  type IncomingReading,
} from "@/src/lib/monitoring/ingest";
import { logAuditEvent } from "@/src/lib/actions/audit";

/**
 * Sensor reading ingest.
 *
 *   POST /api/v1/monitor/ingest
 *   Authorization: Bearer ark_dev_...
 *   { "readings": [ { "parameter": "temperature", "value": -79.4 } ] }
 *
 * Deliberately not behind `authenticateApiRequest`: that helper resolves an
 * organization from a query parameter and expects a user-created API key with
 * scopes. A sensor has neither, and should not be able to reach anything else
 * in the API if its token is lifted off the board.
 *
 * Responses are terse and machine-readable. The client is a microcontroller
 * with a few kilobytes of RAM, not a browser.
 */

export const dynamic = "force-dynamic";

export async function POST(req: NextRequest) {
  const auth = await authenticateDevice(req.headers.get("authorization"));
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  const { device } = auth;

  // Per-device rate limit. A device stuck in a reboot loop must not be able to
  // saturate the database for the rest of the deployment.
  const limit = await checkRateLimit(`monitor-ingest:${device.id}`, {
    limit: 120,
    windowMs: 60_000,
  });
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded", retryAfter: limit.retryAfterSeconds },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSeconds) } },
    );
  }

  // Licence gate. Archon's owner chose to make sensor ingest a Professional
  // capability. The offline watchdog is deliberately *not* gated, so a lapsed
  // licence shows a laboratory that its sensors have gone quiet rather than
  // leaving it believing the freezer is fine.
  const entitlements = await getEntitlements(device.organizationId);
  if (!entitlements.features.includes(FEATURES.API)) {
    return NextResponse.json(
      {
        error:
          "Sensor ingest requires a Professional licence. Readings are not being recorded.",
      },
      { status: 402 },
    );
  }

  let body: {
    readings?: IncomingReading[];
    firmwareVersion?: string;
    signalStrength?: number;
    batteryPercent?: number;
  };

  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Body must be JSON" }, { status: 400 });
  }

  const readings = body.readings;
  if (!Array.isArray(readings) || readings.length === 0) {
    return NextResponse.json(
      { error: "readings must be a non-empty array" },
      { status: 400 },
    );
  }

  if (readings.length > MAX_READINGS_PER_REQUEST) {
    return NextResponse.json(
      { error: `At most ${MAX_READINGS_PER_REQUEST} readings per request` },
      { status: 413 },
    );
  }

  try {
    const outcome = await ingestDeviceReadings(device, readings, {
      firmwareVersion: body.firmwareVersion,
      ipAddress: clientIpFrom(req.headers),
      signalStrength: body.signalStrength,
      batteryPercent: body.batteryPercent,
    });

    // Only alerts are audited, not every routine reading: a sensor sampling
    // every five minutes would otherwise bury the trail under a hundred
    // thousand entries a year and make it useless for its actual purpose.
    if (outcome.alerts.length > 0) {
      await logAuditEvent({
        action: "MONITOR_ALERT",
        resourceType: "MONITOR_ENVIRONMENT",
        // Ingest creates the environment on first contact, so by the time an
        // alert exists there is always one to attribute it to.
        resourceId: device.environmentId ?? device.organizationId,
        organizationId: device.organizationId,
        metadata: {
          deviceId: device.id,
          deviceName: device.name,
          alerts: outcome.alerts,
        },
      });
    }

    return NextResponse.json({
      accepted: outcome.accepted,
      rejected: outcome.rejected,
      alerts: outcome.alerts.length,
      // Echoed so a device can adopt a changed interval without a separate
      // config poll on every cycle.
      nextIntervalSeconds: device.sampleIntervalSeconds,
      serverTime: new Date().toISOString(),
    });
  } catch (error) {
    console.error("Monitor ingest failed:", error);
    return NextResponse.json({ error: "Could not record readings" }, { status: 500 });
  }
}
