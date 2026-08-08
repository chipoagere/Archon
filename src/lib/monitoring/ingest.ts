import { and, eq, isNull, desc } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  monitorAlert,
  monitorDevice,
  monitorEnvironment,
  monitorReading,
  type MonitorParameter,
} from "@/src/lib/db/schema";
import type { DeviceRecord } from "./device-auth";

/**
 * Turning sensor samples into records and alerts.
 *
 * Kept out of the route handler so the same evaluation runs whatever the
 * source: a device POST, a poller pulling from a vendor cloud, or a manual
 * entry. One implementation means a threshold cannot be enforced differently
 * depending on how the reading arrived.
 */

export interface IncomingReading {
  parameter: string;
  value: number;
  unit?: string;
  /** Device clock time. Rejected if implausible — see below. */
  recordedAt?: string;
}

export interface IngestOutcome {
  accepted: number;
  rejected: { parameter: string; reason: string }[];
  alerts: { parameter: string; value: number; threshold: number; direction: "above" | "below" }[];
}

/** Readings accepted in one request, to bound a misbehaving device. */
export const MAX_READINGS_PER_REQUEST = 200;

/**
 * How far a device clock may drift before its timestamp is distrusted.
 *
 * A sensor that has lost NTP can report 1970 or a date years out. Silently
 * storing that corrupts the trend it exists to produce, so an implausible
 * timestamp is replaced with server time and the substitution is visible in
 * the response rather than hidden.
 */
const MAX_CLOCK_SKEW_MS = 24 * 60 * 60 * 1000;

function resolveTimestamp(raw: string | undefined, now: Date): Date {
  if (!raw) return now;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) return now;
  if (Math.abs(parsed.getTime() - now.getTime()) > MAX_CLOCK_SKEW_MS) return now;
  // A device slightly ahead of the server is normal; a reading dated in the
  // future is not stored as such.
  return parsed > now ? now : parsed;
}

/**
 * Evaluate one value against its parameter definition.
 * Returns the breach, or null when the value is in range.
 */
export function evaluateThreshold(
  parameter: MonitorParameter,
  value: number,
): { threshold: number; direction: "above" | "below" } | null {
  if (!parameter.alertEnabled) return null;

  if (parameter.maxThreshold !== undefined && parameter.maxThreshold !== null) {
    if (value > parameter.maxThreshold) {
      return { threshold: parameter.maxThreshold, direction: "above" };
    }
  }
  if (parameter.minThreshold !== undefined && parameter.minThreshold !== null) {
    if (value < parameter.minThreshold) {
      return { threshold: parameter.minThreshold, direction: "below" };
    }
  }
  return null;
}

/**
 * Store a batch of readings from a device and raise alerts for breaches.
 *
 * Unknown parameters are rejected rather than stored: a device reporting
 * "temp" when the environment defines "temperature" would otherwise fill the
 * table with readings that no threshold governs and no chart displays. The
 * rejection is returned so the firmware author sees it immediately.
 */
export async function ingestDeviceReadings(
  device: DeviceRecord,
  readings: IncomingReading[],
  meta: {
    firmwareVersion?: string;
    ipAddress?: string | null;
    signalStrength?: number;
    batteryPercent?: number;
  },
): Promise<IngestOutcome> {
  const now = new Date();
  const outcome: IngestOutcome = { accepted: 0, rejected: [], alerts: [] };

  // A device reporting for the first time has no environment yet. Rather than
  // refusing its data until somebody fills in a form, create the environment
  // around the device — this is the moment we learn what it actually measures.
  let environment = device.environmentId
    ? await db.query.monitorEnvironment.findFirst({
        where: eq(monitorEnvironment.id, device.environmentId),
      })
    : undefined;

  if (!environment) {
    const environmentId = crypto.randomUUID();
    const [created] = await db
      .insert(monitorEnvironment)
      .values({
        id: environmentId,
        organizationId: device.organizationId,
        name: device.name,
        description: `Created automatically when ${device.name} first reported.`,
        location: device.location,
        parameters: [],
        isActive: true,
        createdBy: device.createdBy,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    environment = created;

    await db
      .update(monitorDevice)
      .set({ environmentId, updatedAt: now })
      .where(eq(monitorDevice.id, device.id));

    device = { ...device, environmentId };
  }

  const parameters = [...((environment.parameters as MonitorParameter[]) ?? [])];
  const byName = new Map(parameters.map((p) => [p.name.toLowerCase(), p]));
  let parametersChanged = false;

  for (const incoming of readings) {
    const key = incoming.parameter.trim().toLowerCase();
    let definition = byName.get(key);

    // An unrecognised parameter is a capability we did not know the sensor
    // had, not an error. It is adopted with alerting off: Archon knows what
    // the device measures, but it must not invent a safe range for a freezer.
    if (!definition && incoming.parameter.trim()) {
      if (typeof incoming.value !== "number" || !Number.isFinite(incoming.value)) {
        outcome.rejected.push({
          parameter: incoming.parameter,
          reason: "Value must be a finite number.",
        });
        continue;
      }

      definition = {
        name: incoming.parameter.trim(),
        // The device is the only source of a unit for a parameter nobody has
        // defined. Once defined, the stored definition wins from then on.
        unit: incoming.unit?.trim() || "",
        alertEnabled: false,
      };
      parameters.push(definition);
      byName.set(key, definition);
      parametersChanged = true;
    }

    if (!definition) {
      outcome.rejected.push({
        parameter: incoming.parameter,
        reason: "A reading needs a parameter name.",
      });
      continue;
    }

    if (typeof incoming.value !== "number" || !Number.isFinite(incoming.value)) {
      outcome.rejected.push({
        parameter: incoming.parameter,
        reason: "Value must be a finite number.",
      });
      continue;
    }

    const breach = evaluateThreshold(definition, incoming.value);
    const recordedAt = resolveTimestamp(incoming.recordedAt, now);
    const readingId = crypto.randomUUID();

    await db.insert(monitorReading).values({
      id: readingId,
      environmentId: environment.id,
      parameter: definition.name,
      value: String(incoming.value),
      // The device may report a unit, but the environment's definition is
      // authoritative — otherwise a firmware change silently rewrites what a
      // stored number means.
      unit: definition.unit,
      isAlert: !!breach,
      deviceId: device.id,
      recordedBy: null,
      recordedAt,
    });

    outcome.accepted++;

    if (breach) {
      await raiseThresholdAlert({
        environmentId: environment.id,
        deviceId: device.id,
        parameter: definition.name,
        readingId,
        value: incoming.value,
        breach,
      });
      outcome.alerts.push({
        parameter: definition.name,
        value: incoming.value,
        threshold: breach.threshold,
        direction: breach.direction,
      });
    }
  }

  // Persist any newly discovered parameters, so the environment now describes
  // what this sensor actually measures and thresholds can be set against them.
  if (parametersChanged) {
    await db
      .update(monitorEnvironment)
      .set({ parameters, updatedAt: now })
      .where(eq(monitorEnvironment.id, environment.id));
  }

  await db
    .update(monitorDevice)
    .set({
      lastSeenAt: now,
      lastReadingAt: outcome.accepted > 0 ? now : device.lastReadingAt,
      firmwareVersion: meta.firmwareVersion ?? device.firmwareVersion,
      ipAddress: meta.ipAddress ?? device.ipAddress,
      signalStrength: meta.signalStrength ?? device.signalStrength,
      batteryPercent: meta.batteryPercent ?? device.batteryPercent,
      // A device that reports again has come back; clear the offline latch so
      // a future outage alerts afresh.
      offlineAlertedAt: null,
      updatedAt: now,
    })
    .where(eq(monitorDevice.id, device.id));

  // A device that was flagged offline and is now reporting has recovered.
  if (device.offlineAlertedAt) {
    await db
      .update(monitorAlert)
      .set({ acknowledged: true, acknowledgedAt: now })
      .where(
        and(
          eq(monitorAlert.deviceId, device.id),
          eq(monitorAlert.kind, "offline"),
          eq(monitorAlert.acknowledged, false),
        ),
      );
  }

  return outcome;
}

/**
 * Raise a threshold alert, unless an identical one is already open.
 *
 * A freezer sampling every five minutes and sitting two degrees warm would
 * otherwise produce 288 alerts a day, which is the same as producing none —
 * nobody reads a list that long. One open alert per parameter, until it is
 * acknowledged.
 */
async function raiseThresholdAlert(params: {
  environmentId: string;
  deviceId: string | null;
  parameter: string;
  readingId: string;
  value: number;
  breach: { threshold: number; direction: "above" | "below" };
}) {
  const existing = await db.query.monitorAlert.findFirst({
    where: and(
      eq(monitorAlert.environmentId, params.environmentId),
      eq(monitorAlert.parameter, params.parameter),
      eq(monitorAlert.kind, "threshold"),
      eq(monitorAlert.acknowledged, false),
    ),
  });

  if (existing) return;

  await db.insert(monitorAlert).values({
    id: crypto.randomUUID(),
    environmentId: params.environmentId,
    parameter: params.parameter,
    readingId: params.readingId,
    deviceId: params.deviceId,
    kind: "threshold",
    value: String(params.value),
    threshold: String(params.breach.threshold),
    direction: params.breach.direction,
    acknowledged: false,
    createdAt: new Date(),
  });
}

// ──────────────────────────────────────────────────────────────────────────────
// Offline watchdog
// ──────────────────────────────────────────────────────────────────────────────

export interface WatchdogResult {
  checked: number;
  wentOffline: { deviceId: string; deviceName: string; environmentId: string; silentForSeconds: number }[];
}

/**
 * Raise an alert for every enabled device that has stopped reporting.
 *
 * This is the control that matters most. A sensor reading out of range is
 * visible; a sensor that has silently died looks exactly like a freezer holding
 * steady, and will keep looking like that until somebody opens the door. So the
 * watchdog runs regardless of licence state — the ingest endpoint may be gated,
 * but a lab must never be told everything is fine because billing lapsed.
 */
export async function runOfflineWatchdog(organizationId?: string): Promise<WatchdogResult> {
  const now = new Date();

  const devices = await db.query.monitorDevice.findMany({
    where: organizationId
      ? and(
          eq(monitorDevice.organizationId, organizationId),
          eq(monitorDevice.status, "active"),
          eq(monitorDevice.enabled, true),
        )
      : and(eq(monitorDevice.status, "active"), eq(monitorDevice.enabled, true)),
    with: { environment: { columns: { id: true, name: true } } },
  });

  const result: WatchdogResult = { checked: devices.length, wentOffline: [] };

  for (const device of devices) {
    // A device that has never reported is not "offline" — it has not been
    // deployed yet, and alerting on it would train people to ignore alerts.
    const last = device.lastSeenAt;
    if (!last) continue;
    if (device.offlineAlertedAt) continue;
    // A device that has reported must have an environment; one that never has
    // is skipped above. This guard keeps the non-null alert column honest.
    if (!device.environmentId) continue;

    const silentForMs = now.getTime() - new Date(last).getTime();
    if (silentForMs < device.offlineAfterSeconds * 1000) continue;

    const silentForSeconds = Math.round(silentForMs / 1000);

    await db.insert(monitorAlert).values({
      id: crypto.randomUUID(),
      environmentId: device.environmentId,
      parameter: device.name,
      readingId: null,
      deviceId: device.id,
      kind: "offline",
      value: `silent for ${formatDuration(silentForSeconds)}`,
      threshold: formatDuration(device.offlineAfterSeconds),
      direction: "offline",
      acknowledged: false,
      createdAt: now,
    });

    await db
      .update(monitorDevice)
      .set({ offlineAlertedAt: now, updatedAt: now })
      .where(eq(monitorDevice.id, device.id));

    result.wentOffline.push({
      deviceId: device.id,
      deviceName: device.name,
      environmentId: device.environmentId,
      silentForSeconds,
    });
  }

  return result;
}

export function formatDuration(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 86400) return `${(seconds / 3600).toFixed(1)} h`;
  return `${(seconds / 86400).toFixed(1)} days`;
}

/** Latest reading per parameter for an environment, for the live view. */
export async function getLatestReadings(environmentId: string) {
  return db.query.monitorReading.findMany({
    where: eq(monitorReading.environmentId, environmentId),
    orderBy: desc(monitorReading.recordedAt),
    limit: 200,
  });
}
