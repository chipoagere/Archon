"use server";

import { revalidatePath } from "next/cache";
import {
  createEquipment,
  updateEquipment,
  deleteEquipment,
  createMaintenanceRecord,
} from "@/src/lib/db/queries/equipment";
import { getSession } from "@/src/lib/auth/get-session";
import { requireLabWide, tryResourceWrite, tryWriteAccess } from "@/src/lib/auth/access";
import { AccessError } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";

export async function createEquipmentAction(data: {
  name: string;
  description?: string;
  model?: string;
  serialNumber?: string;
  manufacturer?: string;
  category?: string;
  location?: string;
  purchaseDate?: string;
  organizationId: string;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryWriteAccess(data.orgSlug);
  if (!access.ok) return { error: access.error };
  try {
    requireLabWide(access.ctx);
  } catch (error) {
    return { error: error instanceof AccessError ? error.message : "Forbidden" };
  }

  try {
    const id = crypto.randomUUID();
    const created = await createEquipment({
      id,
      name: data.name,
      description: data.description,
      model: data.model,
      serialNumber: data.serialNumber,
      manufacturer: data.manufacturer,
      category: data.category,
      location: data.location,
      status: "OPERATIONAL",
      purchaseDate: data.purchaseDate ? new Date(data.purchaseDate) : null,
      // The caller's own resolved org — never the client-supplied `organizationId`,
      // which would let any signed-in user fabricate equipment under any tenant.
      organizationId: access.ctx.organizationId,
      createdBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({
      action: "ADD_EQUIPMENT",
      resourceType: "EQUIPMENT",
      resourceId: id,
      metadata: { name: data.name },
    });

    revalidatePath(`/${data.orgSlug}/inventory/equipment`);
    return { success: true, data: created };
  } catch {
    return { error: "Failed to create equipment" };
  }
}

export async function updateEquipmentAction(
  id: string,
  data: {
    name?: string;
    description?: string;
    model?: string;
    serialNumber?: string;
    manufacturer?: string;
    category?: string;
    location?: string;
    status?: "OPERATIONAL" | "MAINTENANCE" | "OUT_OF_SERVICE" | "RETIRED";
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("equipment", id, data.orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const updated = await updateEquipment(id, {
      name: data.name,
      description: data.description,
      model: data.model,
      serialNumber: data.serialNumber,
      manufacturer: data.manufacturer,
      category: data.category,
      location: data.location,
      status: data.status,
    });

    await logAuditEvent({
      action: "UPDATE_EQUIPMENT",
      resourceType: "EQUIPMENT",
      resourceId: id,
    });

    revalidatePath(`/${data.orgSlug}/inventory/equipment`);
    return { success: true, data: updated };
  } catch {
    return { error: "Failed to update equipment" };
  }
}

export async function logMaintenanceAction(data: {
  equipmentId: string;
  type: string;
  notes?: string;
  performedAt: string;
  nextScheduledAt?: string;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("equipment", data.equipmentId, data.orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const id = crypto.randomUUID();
    const record = await createMaintenanceRecord({
      id,
      equipmentId: data.equipmentId,
      type: data.type,
      notes: data.notes,
      performedBy: session.user.id,
      performedAt: new Date(data.performedAt),
      nextScheduledAt: data.nextScheduledAt ? new Date(data.nextScheduledAt) : null,
      createdAt: new Date(),
    });

    await updateEquipment(data.equipmentId, {
      lastMaintenanceDate: new Date(data.performedAt),
      nextMaintenanceDate: data.nextScheduledAt ? new Date(data.nextScheduledAt) : null,
    });

    await logAuditEvent({
      action: "LOG_MAINTENANCE",
      resourceType: "EQUIPMENT",
      resourceId: data.equipmentId,
      metadata: { type: data.type, performedAt: data.performedAt },
    });

    revalidatePath(`/${data.orgSlug}/inventory/equipment`);
    return { success: true, data: record };
  } catch {
    return { error: "Failed to log maintenance" };
  }
}

export async function deleteEquipmentAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("equipment", id, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await deleteEquipment(id);

    await logAuditEvent({
      action: "DELETE_EQUIPMENT",
      resourceType: "EQUIPMENT",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}/inventory/equipment`);
    return { success: true };
  } catch {
    return { error: "Failed to delete equipment" };
  }
}
