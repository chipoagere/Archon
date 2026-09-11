"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/src/lib/auth/get-session";
import {
  logStockUsage,
  logEquipmentUsage,
  endEquipmentUsage,
  getProjectStockUsage,
  getProjectEquipmentUsage,
  getInventoryForOrg,
} from "@/src/lib/db/queries/project-inventory";
import { getStockItemById, updateStockItem, createStockTransaction } from "@/src/lib/db/queries/stockroom";
import { tryResourceAccess, resolveResourceOrg } from "@/src/lib/auth/access";
import { getMember } from "@/src/lib/db/queries/members";
import { logAuditEvent } from "./audit";

function computeStatus(quantity: number, min: number): "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" {
  if (quantity <= 0) return "OUT_OF_STOCK";
  if (quantity <= min) return "LOW_STOCK";
  return "IN_STOCK";
}

export async function logStockUsageAction(
  orgSlug: string,
  projectId: string,
  stockItemId: string,
  quantityUsed: number,
  notes?: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const projectAccess = await tryResourceAccess("project", projectId, orgSlug);
  if (!projectAccess.ok) return { error: projectAccess.error };
  const stockAccess = await tryResourceAccess("stockItem", stockItemId, orgSlug);
  if (!stockAccess.ok) return { error: stockAccess.error };

  try {
    const item = await getStockItemById(stockItemId);
    if (!item) return { error: "Stock item not found" };
    if (item.quantity < quantityUsed) {
      return { error: `Only ${item.quantity} ${item.unit} available` };
    }

    // Decrement stock quantity
    const newQuantity = item.quantity - quantityUsed;
    const newStatus = computeStatus(newQuantity, item.minimumQuantity);
    await updateStockItem(stockItemId, { quantity: newQuantity, status: newStatus });

    // Create stockroom transaction
    await createStockTransaction({
      id: crypto.randomUUID(),
      stockItemId,
      type: "REMOVE",
      quantity: quantityUsed,
      notes: notes ? `[Project usage] ${notes}` : "[Project usage]",
      performedBy: session.user.id,
      createdAt: new Date(),
    });

    // Log project usage
    const usage = await logStockUsage({
      id: crypto.randomUUID(),
      projectId,
      stockItemId,
      quantityUsed,
      notes,
      usedBy: session.user.id,
    });

    await logAuditEvent({
      action: "LOG_STOCK_USAGE",
      resourceType: "STOCK_ITEM",
      resourceId: stockItemId,
      metadata: { projectId, quantityUsed, notes },
    });

    revalidatePath(`/${orgSlug}/projects/${projectId}`);
    revalidatePath(`/${orgSlug}/inventory/stockroom`);
    return { success: true, data: usage };
  } catch (err) {
    console.error(err);
    return { error: "Failed to log stock usage" };
  }
}

export async function assignEquipmentAction(
  orgSlug: string,
  projectId: string,
  equipmentId: string,
  notes?: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const projectAccess = await tryResourceAccess("project", projectId, orgSlug);
  if (!projectAccess.ok) return { error: projectAccess.error };
  const equipmentAccess = await tryResourceAccess("equipment", equipmentId, orgSlug);
  if (!equipmentAccess.ok) return { error: equipmentAccess.error };

  try {
    const usage = await logEquipmentUsage({
      id: crypto.randomUUID(),
      projectId,
      equipmentId,
      notes,
      assignedBy: session.user.id,
    });

    await logAuditEvent({
      action: "ASSIGN_EQUIPMENT",
      resourceType: "EQUIPMENT",
      resourceId: equipmentId,
      metadata: { projectId, notes },
    });

    revalidatePath(`/${orgSlug}/projects/${projectId}`);
    return { success: true, data: usage };
  } catch (err) {
    console.error(err);
    return { error: "Failed to assign equipment" };
  }
}

export async function endEquipmentUsageAction(id: string, orgSlug: string, projectId: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const projectAccess = await tryResourceAccess("project", projectId, orgSlug);
  if (!projectAccess.ok) return { error: projectAccess.error };

  try {
    const updated = await endEquipmentUsage(id);

    await logAuditEvent({
      action: "END_EQUIPMENT_USAGE",
      resourceType: "EQUIPMENT",
      resourceId: id,
      metadata: { projectId },
    });

    revalidatePath(`/${orgSlug}/projects/${projectId}`);
    return { success: true, data: updated };
  } catch (err) {
    console.error(err);
    return { error: "Failed to end equipment usage" };
  }
}

export async function getProjectResourcesAction(projectId: string, orgId: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const member = await getMember(orgId, session.user.id);
  if (!member) return { error: "Not a member of this organization" };

  const projectScope = await resolveResourceOrg("project", projectId);
  if (projectScope !== orgId) return { error: "Project not found" };

  try {
    const [stock, equipmentUsage, inventory] = await Promise.all([
      getProjectStockUsage(projectId),
      getProjectEquipmentUsage(projectId),
      getInventoryForOrg(orgId),
    ]);
    return {
      success: true,
      data: {
        stock,
        equipment: equipmentUsage,
        availableStock: inventory.stockItems,
        availableEquipment: inventory.equipment,
      },
    };
  } catch (err) {
    console.error(err);
    return { error: "Failed to fetch project resources" };
  }
}
