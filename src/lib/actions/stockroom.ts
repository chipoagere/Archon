"use server";

import { revalidatePath } from "next/cache";
import {
  createStockItem,
  updateStockItem,
  deleteStockItem,
  createStockTransaction,
  getStockItemById,
} from "@/src/lib/db/queries/stockroom";
import { getSession } from "@/src/lib/auth/get-session";
import { tryOrgAccess, tryResourceAccess, requireLabWide, AccessError } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";

function computeStatus(quantity: number, minimumQuantity: number): "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" {
  if (quantity <= 0) return "OUT_OF_STOCK";
  if (quantity <= minimumQuantity) return "LOW_STOCK";
  return "IN_STOCK";
}

export async function createStockItemAction(data: {
  name: string;
  description?: string;
  catalogNumber?: string;
  category?: string;
  unit: string;
  quantity: number;
  minimumQuantity: number;
  location?: string;
  supplierId?: string;
  organizationId: string;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryOrgAccess(data.orgSlug);
  if (!access.ok) return { error: access.error };
  try {
    requireLabWide(access.ctx);
  } catch (error) {
    return { error: error instanceof AccessError ? error.message : "Forbidden" };
  }

  if (data.supplierId) {
    const supplierAccess = await tryResourceAccess("supplier", data.supplierId, data.orgSlug);
    if (!supplierAccess.ok) return { error: supplierAccess.error };
  }

  try {
    const id = crypto.randomUUID();
    const status = computeStatus(data.quantity, data.minimumQuantity);
    const created = await createStockItem({
      id,
      name: data.name,
      description: data.description,
      catalogNumber: data.catalogNumber,
      category: data.category,
      unit: data.unit,
      quantity: data.quantity,
      minimumQuantity: data.minimumQuantity,
      status,
      location: data.location,
      supplierId: data.supplierId,
      organizationId: access.ctx.organizationId,
      createdBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({
      action: "ADD_STOCK_ITEM",
      resourceType: "STOCK_ITEM",
      resourceId: id,
      metadata: { name: data.name, quantity: data.quantity },
    });

    revalidatePath(`/${data.orgSlug}/inventory/stockroom`);
    return { success: true, data: created };
  } catch {
    return { error: "Failed to create stock item" };
  }
}

export async function updateStockItemAction(
  id: string,
  data: {
    name?: string;
    description?: string;
    catalogNumber?: string;
    category?: string;
    unit?: string;
    minimumQuantity?: number;
    location?: string;
    supplierId?: string;
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("stockItem", id, data.orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const existing = await getStockItemById(id);
    if (!existing) return { error: "Item not found" };

    const newMin = data.minimumQuantity ?? existing.minimumQuantity;
    const status = computeStatus(existing.quantity, newMin);

    const updated = await updateStockItem(id, {
      name: data.name,
      description: data.description,
      catalogNumber: data.catalogNumber,
      category: data.category,
      unit: data.unit,
      minimumQuantity: data.minimumQuantity,
      location: data.location,
      supplierId: data.supplierId,
      status,
    });

    await logAuditEvent({
      action: "UPDATE_STOCK_ITEM",
      resourceType: "STOCK_ITEM",
      resourceId: id,
    });

    revalidatePath(`/${data.orgSlug}/inventory/stockroom`);
    return { success: true, data: updated };
  } catch {
    return { error: "Failed to update stock item" };
  }
}

export async function adjustStockQuantityAction(data: {
  stockItemId: string;
  type: "ADD" | "REMOVE" | "ADJUST";
  quantity: number;
  notes?: string;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("stockItem", data.stockItemId, data.orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const item = await getStockItemById(data.stockItemId);
    if (!item) return { error: "Item not found" };

    let newQuantity: number;
    if (data.type === "ADD") {
      newQuantity = item.quantity + data.quantity;
    } else if (data.type === "REMOVE") {
      newQuantity = Math.max(0, item.quantity - data.quantity);
    } else {
      newQuantity = data.quantity;
    }

    const status = computeStatus(newQuantity, item.minimumQuantity);

    await updateStockItem(data.stockItemId, { quantity: newQuantity, status });

    const txId = crypto.randomUUID();
    await createStockTransaction({
      id: txId,
      stockItemId: data.stockItemId,
      type: data.type,
      quantity: data.quantity,
      notes: data.notes,
      performedBy: session.user.id,
      createdAt: new Date(),
    });

    await logAuditEvent({
      action: "ADJUST_STOCK_QUANTITY",
      resourceType: "STOCK_ITEM",
      resourceId: data.stockItemId,
      metadata: { type: data.type, quantity: data.quantity, newQuantity },
    });

    revalidatePath(`/${data.orgSlug}/inventory/stockroom`);
    return { success: true };
  } catch {
    return { error: "Failed to adjust quantity" };
  }
}

export async function deleteStockItemAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("stockItem", id, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await deleteStockItem(id);

    await logAuditEvent({
      action: "DELETE_STOCK_ITEM",
      resourceType: "STOCK_ITEM",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}/inventory/stockroom`);
    return { success: true };
  } catch {
    return { error: "Failed to delete stock item" };
  }
}
