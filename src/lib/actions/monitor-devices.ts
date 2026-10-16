"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { monitorDevice, monitorEnvironment } from "@/src/lib/db/schema";
import { checkEntitlement, isAdmin, tryOrgAccess, tryResourceWrite, tryWriteAccess } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";
import { generateDeviceToken } from "@/src/lib/monitoring/device-auth";
import { runOfflineWatchdog } from "@/src/lib/monitoring/ingest";
import { logAuditEvent } from "./audit";

/**
 * Sensor device management.
 *
 * Registration returns the device token exactly once. Every later read of the
 * device returns only its prefix, because the store holds a hash — there is no
 * code path, here or anywhere, that can show the token again.
 */

export interface DeviceSummary {
  id: string;
  name: string;
  hardware: string | null;
  location: string | null;
  tokenPrefix: string;
  status: string;
  enabled: boolean;
  environmentId: string | null;
  environmentName: string | null;
  /** What this sensor has been seen to measure, learned from its readings. */
  parameters: {
    name: string;
    unit: string;
    minThreshold: number | null;
    maxThreshold: number | null;
    alertEnabled: boolean;
  }[];
  sampleIntervalSeconds: number;
  offlineAfterSeconds: number;
  lastSeenAt: string | null;
  lastReadingAt: string | null;
  firmwareVersion: string | null;
  ipAddress: string | null;
  signalStrength: number | null;
  batteryPercent: number | null;
  offlineAlertedAt: string | null;
  createdAt: string;
  /** Derived: has it been silent longer than its own tolerance? */
  isOnline: boolean;
  /** Null when the device has never reported. */
  secondsSinceLastSeen: number | null;
}

export async function listDevicesAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.MONITORING);
  if (!gate.ok) return { error: gate.error };

  // Checking for silent devices as the page loads means a deployment with no
  // scheduler still surfaces outages. It is not a substitute for the cron —
  // see the watchdog route — but it beats showing a stale green tick.
  try {
    await runOfflineWatchdog(access.ctx.organizationId);
  } catch (error) {
    console.error("Inline watchdog failed:", error);
  }

  const rows = await db.query.monitorDevice.findMany({
    where: eq(monitorDevice.organizationId, access.ctx.organizationId),
    with: { environment: { columns: { name: true, parameters: true } } },
    orderBy: desc(monitorDevice.createdAt),
  });

  const now = Date.now();

  const devices: DeviceSummary[] = rows.map((d) => {
    const lastSeen = d.lastSeenAt ? new Date(d.lastSeenAt).getTime() : null;
    const secondsSinceLastSeen =
      lastSeen === null ? null : Math.round((now - lastSeen) / 1000);

    return {
      id: d.id,
      name: d.name,
      hardware: d.hardware,
      location: d.location,
      tokenPrefix: d.tokenPrefix,
      status: d.status,
      enabled: d.enabled,
      environmentId: d.environmentId,
      environmentName: d.environment?.name ?? null,
      parameters: (
        (d.environment?.parameters as
          | {
              name: string;
              unit: string;
              minThreshold?: number;
              maxThreshold?: number;
              alertEnabled: boolean;
            }[]
          | undefined) ?? []
      ).map((p) => ({
        name: p.name,
        unit: p.unit,
        minThreshold: p.minThreshold ?? null,
        maxThreshold: p.maxThreshold ?? null,
        alertEnabled: p.alertEnabled,
      })),
      sampleIntervalSeconds: d.sampleIntervalSeconds,
      offlineAfterSeconds: d.offlineAfterSeconds,
      lastSeenAt: d.lastSeenAt ? new Date(d.lastSeenAt).toISOString() : null,
      lastReadingAt: d.lastReadingAt ? new Date(d.lastReadingAt).toISOString() : null,
      firmwareVersion: d.firmwareVersion,
      ipAddress: d.ipAddress,
      signalStrength: d.signalStrength,
      batteryPercent: d.batteryPercent,
      offlineAlertedAt: d.offlineAlertedAt ? new Date(d.offlineAlertedAt).toISOString() : null,
      createdAt: new Date(d.createdAt).toISOString(),
      isOnline:
        secondsSinceLastSeen !== null && secondsSinceLastSeen < d.offlineAfterSeconds,
      secondsSinceLastSeen,
    };
  });

  return { success: true as const, data: devices };
}

/**
 * Register a sensor.
 *
 * No environment is required. The device is the thing that exists physically;
 * what it measures is discovered the first time it reports, and the
 * environment is created around it then.
 */
export async function registerDeviceAction(input: {
  orgSlug: string;
  name: string;
  hardware?: string;
  location?: string;
  sampleIntervalSeconds?: number;
  offlineAfterSeconds?: number;
  /** Optional: attach to an environment that already exists. */
  environmentId?: string;
}) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.MONITORING);
  if (!gate.ok) return { error: gate.error };
  const { ctx } = access;

  if (input.environmentId) {
    const envAccess = await tryResourceWrite(
      "monitorEnvironment",
      input.environmentId,
      input.orgSlug,
    );
    if (!envAccess.ok) return { error: envAccess.error };
  }

  const name = input.name.trim();
  if (!name) return { error: "Give the device a name." };

  const sampleIntervalSeconds = clampInterval(input.sampleIntervalSeconds ?? 300);
  // The offline tolerance must exceed the sampling interval, or a device is
  // declared dead between two perfectly normal readings.
  const offlineAfterSeconds = Math.max(
    input.offlineAfterSeconds ?? sampleIntervalSeconds * 4,
    sampleIntervalSeconds * 2,
  );

  const { token, tokenHash, tokenPrefix } = generateDeviceToken();
  const id = crypto.randomUUID();
  const now = new Date();

  try {
    await db.insert(monitorDevice).values({
      id,
      organizationId: ctx.organizationId,
      environmentId: input.environmentId ?? null,
      name,
      hardware: input.hardware?.trim() || null,
      location: input.location?.trim() || null,
      tokenHash,
      tokenPrefix,
      status: "active",
      sampleIntervalSeconds,
      offlineAfterSeconds,
      enabled: true,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    console.error("Failed to register device:", error);
    return { error: "Could not register the device." };
  }

  await logAuditEvent({
    action: "REGISTER_DEVICE",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: { deviceId: id, name, hardware: input.hardware ?? null, tokenPrefix },
  });

  revalidatePath(`/${input.orgSlug}/monitoring`);

  // The only time the token exists outside the device.
  return { success: true as const, data: { id, name, token, tokenPrefix } };
}

export async function updateDeviceAction(input: {
  orgSlug: string;
  deviceId: string;
  name?: string;
  location?: string;
  hardware?: string;
  sampleIntervalSeconds?: number;
  offlineAfterSeconds?: number;
  enabled?: boolean;
}) {
  const guard = await guardDevice(input.deviceId, input.orgSlug);
  if ("error" in guard) return { error: guard.error };
  const { device, ctx } = guard;

  const patch: Record<string, unknown> = { updatedAt: new Date() };

  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) return { error: "The device needs a name." };
    patch.name = name;
  }
  if (input.location !== undefined) patch.location = input.location.trim() || null;
  if (input.hardware !== undefined) patch.hardware = input.hardware.trim() || null;
  if (input.enabled !== undefined) patch.enabled = input.enabled;

  const interval =
    input.sampleIntervalSeconds !== undefined
      ? clampInterval(input.sampleIntervalSeconds)
      : device.sampleIntervalSeconds;

  if (input.sampleIntervalSeconds !== undefined) patch.sampleIntervalSeconds = interval;

  if (input.offlineAfterSeconds !== undefined) {
    patch.offlineAfterSeconds = Math.max(input.offlineAfterSeconds, interval * 2);
  } else if (input.sampleIntervalSeconds !== undefined) {
    // Raising the interval past the existing tolerance would make the device
    // permanently "offline"; keep the relationship coherent.
    patch.offlineAfterSeconds = Math.max(device.offlineAfterSeconds, interval * 2);
  }

  try {
    await db.update(monitorDevice).set(patch).where(eq(monitorDevice.id, input.deviceId));
  } catch (error) {
    console.error("Failed to update device:", error);
    return { error: "Could not update the device." };
  }

  await logAuditEvent({
    action: "UPDATE_DEVICE",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: { deviceId: input.deviceId, changes: Object.keys(patch).filter((k) => k !== "updatedAt") },
  });

  revalidatePath(`/${input.orgSlug}/monitoring`);
  return { success: true as const };
}

/**
 * Issue a new token, invalidating the old one immediately.
 *
 * The device stops reporting until it is reflashed — which is the point. A
 * rotation that left the previous token working would not be a rotation.
 */
export async function rotateDeviceTokenAction(orgSlug: string, deviceId: string) {
  const guard = await guardDevice(deviceId, orgSlug);
  if ("error" in guard) return { error: guard.error };
  const { device, ctx } = guard;

  if (!isAdmin(ctx)) {
    return { error: "Only an owner or administrator may rotate a device token." };
  }

  const { token, tokenHash, tokenPrefix } = generateDeviceToken();

  await db
    .update(monitorDevice)
    .set({ tokenHash, tokenPrefix, updatedAt: new Date() })
    .where(eq(monitorDevice.id, deviceId));

  await logAuditEvent({
    action: "ROTATE_DEVICE_TOKEN",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: { deviceId, previousPrefix: device.tokenPrefix, newPrefix: tokenPrefix },
  });

  revalidatePath(`/${orgSlug}/monitoring`);
  return { success: true as const, data: { token, tokenPrefix } };
}

/**
 * Revoke a device.
 *
 * The row is kept rather than deleted: its readings are laboratory records,
 * and a reading whose source cannot be identified is worth much less at audit.
 */
export async function revokeDeviceAction(orgSlug: string, deviceId: string) {
  const guard = await guardDevice(deviceId, orgSlug);
  if ("error" in guard) return { error: guard.error };
  const { device, ctx } = guard;

  if (!isAdmin(ctx)) {
    return { error: "Only an owner or administrator may revoke a device." };
  }

  await db
    .update(monitorDevice)
    .set({ status: "revoked", enabled: false, updatedAt: new Date() })
    .where(eq(monitorDevice.id, deviceId));

  await logAuditEvent({
    action: "REVOKE_DEVICE",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: { deviceId, name: device.name, tokenPrefix: device.tokenPrefix },
  });

  revalidatePath(`/${orgSlug}/monitoring`);
  return { success: true as const };
}

/**
 * Set alert thresholds for what a sensor measures.
 *
 * Edits the environment behind the device, so the laboratory never has to
 * think about the environment as a separate thing it must create and maintain
 * — it configures the sensor, and the environment follows.
 */
export async function setDeviceThresholdsAction(input: {
  orgSlug: string;
  deviceId: string;
  parameters: {
    name: string;
    unit: string;
    minThreshold: number | null;
    maxThreshold: number | null;
    alertEnabled: boolean;
  }[];
}) {
  const guard = await guardDevice(input.deviceId, input.orgSlug);
  if ("error" in guard) return { error: guard.error };
  const { device, ctx } = guard;

  if (!device.environmentId) {
    return {
      error:
        "This sensor has not reported yet, so there is nothing to configure. Thresholds can be set once it sends its first reading.",
    };
  }

  for (const p of input.parameters) {
    if (
      p.minThreshold !== null &&
      p.maxThreshold !== null &&
      p.minThreshold >= p.maxThreshold
    ) {
      return {
        error: `${p.name}: the minimum must be below the maximum, or every reading is an alert.`,
      };
    }
  }

  await db
    .update(monitorEnvironment)
    .set({
      parameters: input.parameters.map((p) => ({
        name: p.name,
        unit: p.unit,
        minThreshold: p.minThreshold ?? undefined,
        maxThreshold: p.maxThreshold ?? undefined,
        alertEnabled: p.alertEnabled,
      })),
      updatedAt: new Date(),
    })
    .where(eq(monitorEnvironment.id, device.environmentId));

  await logAuditEvent({
    action: "UPDATE_MONITOR_ENVIRONMENT",
    resourceType: "MONITOR_ENVIRONMENT",
    resourceId: device.environmentId,
    organizationId: ctx.organizationId,
    metadata: {
      deviceId: device.id,
      parameters: input.parameters.map((p) => ({
        name: p.name,
        min: p.minThreshold,
        max: p.maxThreshold,
        alerts: p.alertEnabled,
      })),
    },
  });

  revalidatePath(`/${input.orgSlug}/monitoring`);
  return { success: true as const };
}

/** Environments a device can be attached to. */
export async function listEnvironmentsForDeviceAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.MONITORING);
  if (!gate.ok) return { error: gate.error };

  const rows = await db.query.monitorEnvironment.findMany({
    where: and(
      eq(monitorEnvironment.organizationId, access.ctx.organizationId),
      eq(monitorEnvironment.isActive, true),
    ),
    columns: { id: true, name: true, parameters: true },
    orderBy: desc(monitorEnvironment.createdAt),
  });

  return {
    success: true as const,
    data: rows.map((r) => ({
      id: r.id,
      name: r.name,
      parameterCount: ((r.parameters as unknown[]) ?? []).length,
    })),
  };
}

// ──────────────────────────────────────────────────────────────────────────────

async function guardDevice(deviceId: string, orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.MONITORING);
  if (!gate.ok) return { error: gate.error };

  const device = await db.query.monitorDevice.findFirst({
    where: eq(monitorDevice.id, deviceId),
  });

  // Reported as not found rather than forbidden, so the API does not confirm
  // the existence of another tenant's device ids.
  if (!device || device.organizationId !== access.ctx.organizationId) {
    return { error: "Device not found" as const };
  }

  return { device, ctx: access.ctx };
}

/** 30 seconds to 24 hours. Below 30s a battery device will not last a week. */
function clampInterval(seconds: number): number {
  if (!Number.isFinite(seconds)) return 300;
  return Math.min(Math.max(Math.round(seconds), 30), 86_400);
}
