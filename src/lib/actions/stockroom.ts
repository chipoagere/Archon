"use server";

import { revalidatePath } from "next/cache";
import {
  createStockItem,
  updateStockItem,
  deleteStockItem,
  createStockTransaction,
  getStockItemById,
} from "@/src/lib/db/queries/stockroom";
import { acknowledgeStockAlert } from "@/src/lib/db/queries/stock-alerts";
import { raiseLowStockAlert, clearOpenExpiryAlerts } from "@/src/lib/inventory/stock-alerts";
import { getSession } from "@/src/lib/auth/get-session";
import { AccessError, requireLabWide, tryResourceWrite, tryWriteAccess } from "@/src/lib/auth/access";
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
  /** ISO date string, or omitted/null when this batch has no expiry. */
  expiryDate?: string | null;
  /** Days before `expiryDate` to start alerting. Defaults to 30. */
  expiryAlertDays?: number;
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

  if (data.supplierId) {
    const supplierAccess = await tryResourceWrite("supplier", data.supplierId, data.orgSlug);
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
      expiryDate: data.expiryDate ? new Date(data.expiryDate) : null,
      expiryAlertDays: data.expiryAlertDays ?? 30,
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
    /** ISO date string; `null` clears the expiry, `undefined` leaves it as-is. */
    expiryDate?: string | null;
    expiryAlertDays?: number;
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("stockItem", id, data.orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const existing = await getStockItemById(id);
    if (!existing) return { error: "Item not found" };

    const newMin = data.minimumQuantity ?? existing.minimumQuantity;
    const status = computeStatus(existing.quantity, newMin);

    const nextExpiry = data.expiryDate === undefined
      ? undefined
      : data.expiryDate
        ? new Date(data.expiryDate)
        : null;

    const updated = await updateStockItem(id, {
      name: data.name,
      description: data.description,
      catalogNumber: data.catalogNumber,
      category: data.category,
      unit: data.unit,
      minimumQuantity: data.minimumQuantity,
      location: data.location,
      supplierId: data.supplierId,
      expiryDate: nextExpiry,
      expiryAlertDays: data.expiryAlertDays,
      status,
    });

    // A new expiry date (or one cleared) makes any open expiry alert stale —
    // the person editing it has just logged a fresh batch. Same recovery
    // rule as an offline sensor reporting back in: cleared automatically,
    // not left for someone to acknowledge by hand.
    const expiryChanged =
      nextExpiry !== undefined &&
      (existing.expiryDate?.getTime() ?? null) !== (nextExpiry?.getTime() ?? null);
    if (expiryChanged) {
      await clearOpenExpiryAlerts(id);
    }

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

  const access = await tryResourceWrite("stockItem", data.stockItemId, data.orgSlug);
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

    // Manual fallback for the same low-stock alert the QR take-out flow
    // raises — see takeOutStockAction in stock-takeout.ts. Both paths call
    // the same raiseLowStockAlert, so which one recorded the withdrawal does
    // not change what fires.
    if (newQuantity <= item.minimumQuantity) {
      try {
        await raiseLowStockAlert({
          stockItemId: data.stockItemId,
          quantity: newQuantity,
          minimumQuantity: item.minimumQuantity,
        });
      } catch (error) {
        console.error("Low stock alert failed:", error);
      }
    }

    revalidatePath(`/${data.orgSlug}/inventory/stockroom`);
    return { success: true };
  } catch {
    return { error: "Failed to adjust quantity" };
  }
}

/**
 * Acknowledge a stock alert (low stock or expiry).
 *
 * Mirrors acknowledgeAlertAction in actions/monitoring.ts exactly, down to
 * scoping the acknowledgement through the caller's own organization rather
 * than trusting the alert id alone.
 */
export async function acknowledgeStockAlertAction(alertId: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const updated = await acknowledgeStockAlert(alertId, session.user.id, access.ctx.organizationId);
    if (!updated) return { error: "Alert not found" };

    revalidatePath(`/${orgSlug}/inventory/stockroom`);
    return { success: true, data: updated };
  } catch (err) {
    console.error("acknowledgeStockAlertAction error:", err);
    return { error: "Failed to acknowledge alert" };
  }
}

export async function deleteStockItemAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("stockItem", id, orgSlug);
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
