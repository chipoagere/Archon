import { db } from "..";
import {
  monitorEnvironment,
  monitorReading,
  monitorAlert,
  type MonitorParameter,
} from "../schema";
import { eq, desc, and, gte, count, isNull, inArray, sql } from "drizzle-orm";

// ─── Environments ────────────────────────────────────────────────────────────

export async function getMonitorEnvironments(organizationId: string) {
  const envs = await db.query.monitorEnvironment.findMany({
    where: eq(monitorEnvironment.organizationId, organizationId),
    with: {
      creator: { columns: { id: true, name: true } },
      alerts: {
        where: eq(monitorAlert.acknowledged, false),
        columns: { id: true },
      },
    },
    orderBy: desc(monitorEnvironment.createdAt),
  });
  return envs;
}

export async function getMonitorEnvironment(id: string) {
  const env = await db.query.monitorEnvironment.findFirst({
    where: eq(monitorEnvironment.id, id),
    with: {
      creator: { columns: { id: true, name: true } },
      readings: {
        orderBy: desc(monitorReading.recordedAt),
        limit: 100,
      },
      alerts: {
        where: eq(monitorAlert.acknowledged, false),
        orderBy: desc(monitorAlert.createdAt),
        with: {
          reading: true,
        },
      },
    },
  });
  return env;
}

export async function createMonitorEnvironment(data: {
  id: string;
  organizationId: string;
  name: string;
  description?: string;
  location?: string;
  parameters: MonitorParameter[];
  storageUnitId?: string;
  isActive: boolean;
  createdBy: string;
}) {
  const [created] = await db.insert(monitorEnvironment).values({
    ...data,
    createdAt: new Date(),
    updatedAt: new Date(),
  }).returning();
  return created;
}

export async function updateMonitorEnvironment(
  id: string,
  data: Partial<{
    name: string;
    description: string;
    location: string;
    parameters: MonitorParameter[];
    storageUnitId: string;
    isActive: boolean;
  }>
) {
  const [updated] = await db
    .update(monitorEnvironment)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(monitorEnvironment.id, id))
    .returning();
  return updated;
}

export async function deleteMonitorEnvironment(id: string, organizationId: string) {
  return await db
    .delete(monitorEnvironment)
    .where(
      and(
        eq(monitorEnvironment.id, id),
        eq(monitorEnvironment.organizationId, organizationId)
      )
    );
}

// ─── Readings ────────────────────────────────────────────────────────────────

export async function addMonitorReading(data: {
  id: string;
  environmentId: string;
  parameter: string;
  value: string;
  unit: string;
  recordedBy: string;
}) {
  // Fetch the environment to check thresholds
  const env = await db.query.monitorEnvironment.findFirst({
    where: eq(monitorEnvironment.id, data.environmentId),
  });

  let isAlert = false;
  let alertToCreate: {
    threshold: string;
    direction: "above" | "below";
  } | null = null;

  if (env) {
    const param = (env.parameters as MonitorParameter[]).find(
      (p) => p.name.toLowerCase() === data.parameter.toLowerCase()
    );
    if (param && param.alertEnabled) {
      const numValue = parseFloat(data.value);
      if (!isNaN(numValue)) {
        if (param.maxThreshold !== undefined && numValue > param.maxThreshold) {
          isAlert = true;
          alertToCreate = { threshold: String(param.maxThreshold), direction: "above" };
        } else if (param.minThreshold !== undefined && numValue < param.minThreshold) {
          isAlert = true;
          alertToCreate = { threshold: String(param.minThreshold), direction: "below" };
        }
      }
    }
  }

  const [reading] = await db
    .insert(monitorReading)
    .values({
      ...data,
      isAlert,
      recordedAt: new Date(),
    })
    .returning();

  if (isAlert && alertToCreate && reading) {
    await db.insert(monitorAlert).values({
      id: crypto.randomUUID(),
      environmentId: data.environmentId,
      parameter: data.parameter,
      readingId: reading.id,
      value: data.value,
      threshold: alertToCreate.threshold,
      direction: alertToCreate.direction,
      acknowledged: false,
      createdAt: new Date(),
    });
  }

  return reading;
}

export async function getMonitorReadings(
  environmentId: string,
  parameter?: string,
  hoursBack: number = 24
) {
  const since = new Date(Date.now() - hoursBack * 60 * 60 * 1000);
  const conditions = [
    eq(monitorReading.environmentId, environmentId),
    gte(monitorReading.recordedAt, since),
  ];
  if (parameter) {
    conditions.push(eq(monitorReading.parameter, parameter));
  }
  return await db.query.monitorReading.findMany({
    where: and(...conditions),
    orderBy: desc(monitorReading.recordedAt),
  });
}

// ─── Alerts ──────────────────────────────────────────────────────────────────

export async function getMonitorAlerts(orgId: string, unacknowledgedOnly = false) {
  const envs = await db.query.monitorEnvironment.findMany({
    where: eq(monitorEnvironment.organizationId, orgId),
    columns: { id: true, name: true, location: true },
  });
  const envIds = envs.map((e) => e.id);
  if (!envIds.length) return [];

  const alerts = await db.query.monitorAlert.findMany({
    where: unacknowledgedOnly ? eq(monitorAlert.acknowledged, false) : undefined,
    orderBy: desc(monitorAlert.createdAt),
    with: {
      environment: { columns: { id: true, name: true, location: true } },
      reading: true,
    },
  });

  return alerts.filter((a) => envIds.includes(a.environmentId));
}

/**
 * Acknowledge an alert, scoped to the organization that owns it.
 *
 * `organizationId` is not optional and the subquery is not decorative. This
 * previously updated on `id` alone, which meant any signed-in user could
 * acknowledge any laboratory's alert by guessing or observing an id —
 * suppressing a freezer excursion warning in somebody else's building. An alert
 * carries no organization of its own; it belongs to the organization that owns
 * its environment, so that is the join the check has to make.
 *
 * Returns undefined when the alert is not this organization's, which the caller
 * reports as "not found" rather than "forbidden" — a cross-tenant probe should
 * not be able to confirm that an id exists.
 */
export async function acknowledgeAlert(id: string, userId: string, organizationId: string) {
  const [updated] = await db
    .update(monitorAlert)
    .set({
      acknowledged: true,
      acknowledgedBy: userId,
      acknowledgedAt: new Date(),
    })
    .where(
      and(
        eq(monitorAlert.id, id),
        inArray(
          monitorAlert.environmentId,
          db
            .select({ id: monitorEnvironment.id })
            .from(monitorEnvironment)
            .where(eq(monitorEnvironment.organizationId, organizationId)),
        ),
      ),
    )
    .returning();
  return updated;
}

// ─── Stats ───────────────────────────────────────────────────────────────────

export async function getMonitorStats(environmentId: string) {
  const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const readings = await db.query.monitorReading.findMany({
    where: and(
      eq(monitorReading.environmentId, environmentId),
      gte(monitorReading.recordedAt, since)
    ),
    orderBy: desc(monitorReading.recordedAt),
  });

  // Group by parameter
  const grouped: Record<
    string,
    { values: number[]; unit: string; latest: string; latestAt: Date }
  > = {};

  for (const r of readings) {
    const num = parseFloat(r.value);
    if (isNaN(num)) continue;
    if (!grouped[r.parameter]) {
      grouped[r.parameter] = { values: [], unit: r.unit, latest: r.value, latestAt: r.recordedAt };
    }
    grouped[r.parameter].values.push(num);
    // readings are desc so first is latest
    if (r.recordedAt > grouped[r.parameter].latestAt) {
      grouped[r.parameter].latest = r.value;
      grouped[r.parameter].latestAt = r.recordedAt;
    }
  }

  const stats: Record<
    string,
    { min: number; max: number; avg: number; current: string; unit: string; count: number }
  > = {};

  for (const [param, data] of Object.entries(grouped)) {
    const vals = data.values;
    stats[param] = {
      min: Math.min(...vals),
      max: Math.max(...vals),
      avg: vals.reduce((a, b) => a + b, 0) / vals.length,
      current: data.latest,
      unit: data.unit,
      count: vals.length,
    };
  }

  return stats;
}

// ─── Readings-today count helper ─────────────────────────────────────────────

export async function getReadingsTodayCount(organizationId: string) {
  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);

  const envs = await db.query.monitorEnvironment.findMany({
    where: eq(monitorEnvironment.organizationId, organizationId),
    columns: { id: true },
  });
  const envIds = envs.map((e) => e.id);
  if (!envIds.length) return 0;

  const readings = await db.query.monitorReading.findMany({
    where: gte(monitorReading.recordedAt, midnight),
    columns: { id: true, environmentId: true },
  });

  return readings.filter((r) => envIds.includes(r.environmentId)).length;
}
