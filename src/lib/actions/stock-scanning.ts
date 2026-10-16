"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  purchaseOrder,
  stockItem,
  stockTransaction,
  supplier,
} from "@/src/lib/db/schema";
import { tryOrgAccess, tryWriteAccess } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";

/**
 * Receiving stock by barcode.
 *
 * A USB scanner types the manufacturer's barcode into a focused field. A known
 * barcode simply increases stock; an unknown one asks for the item and its
 * supplier once, and from then on the barcode alone is enough.
 *
 * Taking stock out is not here — see `stock-takeout.ts`. That happens at the
 * shelf, from a phone, so the person taking it is the person recorded.
 */

function computeStatus(
  quantity: number,
  minimumQuantity: number,
): "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" {
  if (quantity <= 0) return "OUT_OF_STOCK";
  if (quantity <= minimumQuantity) return "LOW_STOCK";
  return "IN_STOCK";
}

export interface ScannedItem {
  id: string;
  name: string;
  barcode: string | null;
  catalogNumber: string | null;
  unit: string;
  quantity: number;
  minimumQuantity: number;
  status: string;
  location: string | null;
  supplierId: string | null;
  supplierName: string | null;
  autoReorder: boolean;
  reorderQuantity: number | null;
}

function toScannedItem(row: typeof stockItem.$inferSelect & { supplier?: { name: string } | null }): ScannedItem {
  return {
    id: row.id,
    name: row.name,
    barcode: row.barcode,
    catalogNumber: row.catalogNumber,
    unit: row.unit,
    quantity: row.quantity,
    minimumQuantity: row.minimumQuantity,
    status: row.status,
    location: row.location,
    supplierId: row.supplierId,
    supplierName: row.supplier?.name ?? null,
    autoReorder: row.autoReorder,
    reorderQuantity: row.reorderQuantity,
  };
}

/** Find an item by its barcode. Returns null when unknown — not an error. */
export async function lookupBarcodeAction(orgSlug: string, barcode: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const code = barcode.trim();
  if (!code) return { error: "Empty barcode" };

  const row = await db.query.stockItem.findFirst({
    where: and(
      eq(stockItem.organizationId, access.ctx.organizationId),
      eq(stockItem.barcode, code),
    ),
    with: { supplier: { columns: { name: true } } },
  });

  return {
    success: true as const,
    data: { barcode: code, item: row ? toScannedItem(row) : null },
  };
}

/**
 * Book stock in.
 *
 * One entry point for both "this barcode is known" and "this is the first time
 * we have seen it", so the operator's flow is identical either way and the
 * transaction is recorded the same way in both cases.
 */
export async function receiveStockAction(input: {
  orgSlug: string;
  barcode: string;
  quantity: number;
  notes?: string;
  /** Required only when the barcode is not yet known. */
  newItem?: {
    name: string;
    unit: string;
    category?: string;
    catalogNumber?: string;
    location?: string;
    minimumQuantity: number;
    autoReorder?: boolean;
    reorderQuantity?: number;
    /** Link to an existing supplier, or create one from the details below. */
    supplierId?: string;
    newSupplier?: {
      name: string;
      email?: string;
      contactName?: string;
      phone?: string;
      website?: string;
      address?: string;
    };
  };
}) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const barcode = input.barcode.trim();
  if (!barcode) return { error: "A barcode is required." };

  const quantity = Math.floor(input.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { error: "Quantity must be a positive whole number." };
  }

  const existing = await db.query.stockItem.findFirst({
    where: and(
      eq(stockItem.organizationId, ctx.organizationId),
      eq(stockItem.barcode, barcode),
    ),
    with: { supplier: { columns: { name: true } } },
  });

  const now = new Date();

  // ── Known barcode: increase stock ─────────────────────────────────────────
  if (existing) {
    const newQuantity = existing.quantity + quantity;

    await db
      .update(stockItem)
      .set({
        quantity: newQuantity,
        status: computeStatus(newQuantity, existing.minimumQuantity),
        updatedAt: now,
      })
      .where(eq(stockItem.id, existing.id));

    await db.insert(stockTransaction).values({
      id: crypto.randomUUID(),
      stockItemId: existing.id,
      type: "ADD",
      quantity,
      notes: input.notes?.trim() || `Received by scan (${barcode})`,
      performedBy: ctx.userId,
      createdAt: now,
    });

    // Receiving stock can satisfy an outstanding order; mark it received so
    // the item is not shown as still on order.
    await db
      .update(purchaseOrder)
      .set({ status: "RECEIVED", receivedAt: now, receivedBy: ctx.userId, updatedAt: now })
      .where(
        and(
          eq(purchaseOrder.stockItemId, existing.id),
          inArray(purchaseOrder.status, ["DRAFT", "SENT", "ACKNOWLEDGED"]),
        ),
      );

    await logAuditEvent({
      action: "ADJUST_STOCK_QUANTITY",
      resourceType: "STOCK_ITEM",
      resourceId: existing.id,
      organizationId: ctx.organizationId,
      metadata: { via: "barcode_receive", barcode, added: quantity, newQuantity },
    });

    revalidatePath(`/${input.orgSlug}/inventory/stockroom`);
    return {
      success: true as const,
      data: {
        created: false,
        itemId: existing.id,
        name: existing.name,
        newQuantity,
        unit: existing.unit,
      },
    };
  }

  // ── Unknown barcode: create the item, and the supplier if needed ──────────
  const details = input.newItem;
  if (!details) {
    return {
      error: "UNKNOWN_BARCODE",
      barcode,
    };
  }

  if (!details.name?.trim()) return { error: "The item needs a name." };
  if (!details.unit?.trim()) return { error: "The item needs a unit." };

  let supplierId = details.supplierId || null;

  if (!supplierId && details.newSupplier?.name?.trim()) {
    const supplierName = details.newSupplier.name.trim();

    // Re-use a supplier of the same name rather than creating duplicates —
    // receiving is done at speed and nobody checks the supplier list first.
    const existingSupplier = await db.query.supplier.findFirst({
      where: and(
        eq(supplier.organizationId, ctx.organizationId),
        eq(supplier.name, supplierName),
      ),
    });

    if (existingSupplier) {
      supplierId = existingSupplier.id;
      // Fill in contact details we did not have before, without overwriting.
      const patch: Record<string, unknown> = {};
      if (!existingSupplier.email && details.newSupplier.email) patch.email = details.newSupplier.email.trim();
      if (!existingSupplier.contactName && details.newSupplier.contactName) patch.contactName = details.newSupplier.contactName.trim();
      if (!existingSupplier.phone && details.newSupplier.phone) patch.phone = details.newSupplier.phone.trim();
      if (Object.keys(patch).length > 0) {
        await db.update(supplier).set({ ...patch, updatedAt: now }).where(eq(supplier.id, existingSupplier.id));
      }
    } else {
      supplierId = crypto.randomUUID();
      await db.insert(supplier).values({
        id: supplierId,
        name: supplierName,
        email: details.newSupplier.email?.trim() || null,
        contactName: details.newSupplier.contactName?.trim() || null,
        phone: details.newSupplier.phone?.trim() || null,
        website: details.newSupplier.website?.trim() || null,
        address: details.newSupplier.address?.trim() || null,
        organizationId: ctx.organizationId,
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      });

      await logAuditEvent({
        action: "ADD_SUPPLIER",
        resourceType: "SUPPLIER",
        resourceId: supplierId,
        organizationId: ctx.organizationId,
        metadata: { name: supplierName, via: "barcode_receive" },
      });
    }
  }

  const itemId = crypto.randomUUID();

  try {
    await db.insert(stockItem).values({
      id: itemId,
      name: details.name.trim(),
      unit: details.unit.trim(),
      category: details.category?.trim() || null,
      catalogNumber: details.catalogNumber?.trim() || null,
      location: details.location?.trim() || null,
      barcode,
      quantity,
      minimumQuantity: Math.max(0, Math.floor(details.minimumQuantity ?? 0)),
      status: computeStatus(quantity, details.minimumQuantity ?? 0),
      supplierId,
      autoReorder: details.autoReorder ?? false,
      reorderQuantity: details.reorderQuantity ?? null,
      organizationId: ctx.organizationId,
      createdBy: ctx.userId,
      createdAt: now,
      updatedAt: now,
    });
  } catch (error) {
    console.error("Failed to create stock item from scan:", error);
    return { error: "Could not create the item. Is that barcode already in use?" };
  }

  await db.insert(stockTransaction).values({
    id: crypto.randomUUID(),
    stockItemId: itemId,
    type: "ADD",
    quantity,
    notes: input.notes?.trim() || `First receipt by scan (${barcode})`,
    performedBy: ctx.userId,
    createdAt: now,
  });

  await logAuditEvent({
    action: "ADD_STOCK_ITEM",
    resourceType: "STOCK_ITEM",
    resourceId: itemId,
    organizationId: ctx.organizationId,
    metadata: { via: "barcode_receive", barcode, name: details.name, quantity, supplierId },
  });

  revalidatePath(`/${input.orgSlug}/inventory/stockroom`);
  return {
    success: true as const,
    data: {
      created: true,
      itemId,
      name: details.name.trim(),
      newQuantity: quantity,
      unit: details.unit.trim(),
    },
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Purchase orders
// ──────────────────────────────────────────────────────────────────────────────

export async function listPurchaseOrdersAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const rows = await db.query.purchaseOrder.findMany({
    where: eq(purchaseOrder.organizationId, access.ctx.organizationId),
    with: {
      stockItem: { columns: { name: true, barcode: true } },
      supplier: { columns: { name: true, email: true } },
    },
    orderBy: desc(purchaseOrder.createdAt),
    limit: 100,
  });

  return {
    success: true as const,
    data: rows.map((r) => ({
      id: r.id,
      reference: r.reference,
      itemName: r.stockItem?.name ?? "—",
      supplierName: r.supplier?.name ?? null,
      supplierEmail: r.supplier?.email ?? null,
      quantity: r.quantity,
      unit: r.unit,
      status: r.status,
      automatic: r.automatic,
      triggeredAtQuantity: r.triggeredAtQuantity,
      sentTo: r.sentTo,
      sentAt: r.sentAt ? new Date(r.sentAt).toISOString() : null,
      sendError: r.sendError,
      createdAt: new Date(r.createdAt).toISOString(),
    })),
  };
}

export async function updatePurchaseOrderStatusAction(
  orgSlug: string,
  orderId: string,
  status: "SENT" | "ACKNOWLEDGED" | "RECEIVED" | "CANCELLED",
) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const order = await db.query.purchaseOrder.findFirst({
    where: eq(purchaseOrder.id, orderId),
  });
  if (!order || order.organizationId !== ctx.organizationId) {
    return { error: "Order not found" };
  }

  const now = new Date();
  await db
    .update(purchaseOrder)
    .set({
      status,
      receivedAt: status === "RECEIVED" ? now : order.receivedAt,
      receivedBy: status === "RECEIVED" ? ctx.userId : order.receivedBy,
      updatedAt: now,
    })
    .where(eq(purchaseOrder.id, orderId));

  await logAuditEvent({
    action: "UPDATE_PURCHASE_ORDER",
    resourceType: "STOCK_ITEM",
    resourceId: order.stockItemId,
    organizationId: ctx.organizationId,
    metadata: { orderId, reference: order.reference, from: order.status, to: status },
  });

  revalidatePath(`/${orgSlug}/inventory/stockroom`);
  return { success: true as const };
}
