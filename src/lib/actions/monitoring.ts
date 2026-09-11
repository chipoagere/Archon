"use server";

import { revalidatePath } from "next/cache";
import {
  createMonitorEnvironment,
  updateMonitorEnvironment,
  deleteMonitorEnvironment,
  addMonitorReading,
  acknowledgeAlert,
} from "@/src/lib/db/queries/monitoring";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getSession } from "@/src/lib/auth/get-session";
import { logAuditEvent } from "./audit";
import type { MonitorParameter } from "@/src/lib/db/schema";
import { tryOrgAccess, tryResourceAccess, checkEntitlement } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";

// ─── Create Environment ───────────────────────────────────────────────────────

export async function createEnvironmentAction(
  orgSlug: string,
  data: {
    name: string;
    description?: string;
    location?: string;
    parameters: MonitorParameter[];
    storageUnitId?: string;
    isActive?: boolean;
  }
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const gate = await requireMonitoring(orgSlug);
  if (gate.error) return { error: gate.error };

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found" };

  try {
    const id = crypto.randomUUID();
    const created = await createMonitorEnvironment({
      id,
      organizationId: org.id,
      name: data.name,
      description: data.description,
      location: data.location,
      parameters: data.parameters,
      storageUnitId: data.storageUnitId,
      isActive: data.isActive ?? true,
      createdBy: session.user.id,
    });

    await logAuditEvent({
      action: "CREATE_MONITOR_ENVIRONMENT",
      resourceType: "MONITOR_ENVIRONMENT",
      resourceId: id,
      metadata: { name: data.name },
    });

    revalidatePath(`/${orgSlug}/monitoring`);
    return { success: true, data: created };
  } catch (err) {
    console.error("createEnvironmentAction error:", err);
    return { error: "Failed to create environment" };
  }
}

// ─── Update Environment ───────────────────────────────────────────────────────

export async function updateEnvironmentAction(
  id: string,
  orgSlug: string,
  data: Partial<{
    name: string;
    description: string;
    location: string;
    parameters: MonitorParameter[];
    storageUnitId: string;
    isActive: boolean;
  }>
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const gate = await requireMonitoring(orgSlug);
  if (gate.error) return { error: gate.error };

  const access = await tryResourceAccess("monitorEnvironment", id, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const updated = await updateMonitorEnvironment(id, data);

    await logAuditEvent({
      action: "UPDATE_MONITOR_ENVIRONMENT",
      resourceType: "MONITOR_ENVIRONMENT",
      resourceId: id,
      metadata: { name: data.name },
    });

    revalidatePath(`/${orgSlug}/monitoring`);
    return { success: true, data: updated };
  } catch (err) {
    console.error("updateEnvironmentAction error:", err);
    return { error: "Failed to update environment" };
  }
}

// ─── Delete Environment ───────────────────────────────────────────────────────

export async function deleteEnvironmentAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const gate = await requireMonitoring(orgSlug);
  if (gate.error) return { error: gate.error };

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found" };

  try {
    await deleteMonitorEnvironment(id, org.id);

    await logAuditEvent({
      action: "DELETE_MONITOR_ENVIRONMENT",
      resourceType: "MONITOR_ENVIRONMENT",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}/monitoring`);
    return { success: true };
  } catch (err) {
    console.error("deleteEnvironmentAction error:", err);
    return { error: "Failed to delete environment" };
  }
}

// ─── Log Reading(s) ───────────────────────────────────────────────────────────

export async function logReadingAction(
  orgSlug: string,
  environmentId: string,
  readings: Array<{ parameter: string; value: string; unit: string }>
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const gate = await requireMonitoring(orgSlug);
  if (gate.error) return { error: gate.error };

  const access = await tryResourceAccess("monitorEnvironment", environmentId, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const results = [];
    for (const r of readings) {
      const result = await addMonitorReading({
        id: crypto.randomUUID(),
        environmentId,
        parameter: r.parameter,
        value: r.value,
        unit: r.unit,
        recordedBy: session.user.id,
      });
      results.push(result);
    }

    revalidatePath(`/${orgSlug}/monitoring`);
    return { success: true, data: results };
  } catch (err) {
    console.error("logReadingAction error:", err);
    return { error: "Failed to log readings" };
  }
}

// ─── Acknowledge Alert ────────────────────────────────────────────────────────

export async function acknowledgeAlertAction(alertId: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const gate = await requireMonitoring(orgSlug);
  if (gate.error) return { error: gate.error };

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found" };

  try {
    // Scoped to this organization. Holding an alert id is not authorization to
    // act on it — the id alone used to be enough here, across tenants.
    const updated = await acknowledgeAlert(alertId, session.user.id, org.id);
    if (!updated) return { error: "Alert not found" };

    revalidatePath(`/${orgSlug}/monitoring`);
    return { success: true, data: updated };
  } catch (err) {
    console.error("acknowledgeAlertAction error:", err);
    return { error: "Failed to acknowledge alert" };
  }
}

/**
 * Live monitoring is a paid capability.
 *
 * Checked in every action, not only on the page. The page guard renders a
 * paywall; this is what stops a caller who skips the page entirely — a server
 * action is a network endpoint, and the UI having hidden a button is not an
 * access control.
 */
async function requireMonitoring(orgSlug: string): Promise<{ error?: string }> {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const gate = checkEntitlement(access.ctx, FEATURES.MONITORING);
  if (!gate.ok) return { error: gate.error };

  return {};
}
