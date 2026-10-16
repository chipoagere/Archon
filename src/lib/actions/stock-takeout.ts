"use server";

import { revalidatePath } from "next/cache";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { stockItem, stockTransaction } from "@/src/lib/db/schema";
import { tryOrgAccess, tryWriteAccess } from "@/src/lib/auth/access";
import { env } from "@/src/lib/env";
import {
  generateItemQrToken,
  extractItemToken,
  itemQrUrl,
} from "@/src/lib/inventory/item-qr";
import { maybeReorder, type ReorderOutcome } from "@/src/lib/inventory/reorder";
import { raiseLowStockAlert } from "@/src/lib/inventory/stock-alerts";
import { logAuditEvent } from "./audit";

/**
 * Taking stock out with a phone.
 *
 * Each item carries a printed QR label on its shelf. A lab member scans it,
 * Archon opens on their phone, and because they are signed in the withdrawal
 * is attributed to them without anyone carrying a badge or standing at a
 * terminal. Who, what, when and how much all come from a single scan and a
 * number.
 *
 * The label alone grants nothing — it names an item. Every write below goes
 * through the caller's own session and organization membership.
 */

function computeStatus(
  quantity: number,
  minimumQuantity: number,
): "IN_STOCK" | "LOW_STOCK" | "OUT_OF_STOCK" {
  if (quantity <= 0) return "OUT_OF_STOCK";
  if (quantity <= minimumQuantity) return "LOW_STOCK";
  return "IN_STOCK";
}

export interface TakeOutItem {
  id: string;
  name: string;
  description: string | null;
  unit: string;
  quantity: number;
  minimumQuantity: number;
  status: string;
  location: string | null;
  category: string | null;
  catalogNumber: string | null;
  supplierName: string | null;
}

/** Resolve a scanned label to the item it names. */
export async function getItemByQrTokenAction(orgSlug: string, token: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const resolved = extractItemToken(token);
  if (!resolved) return { error: "That does not look like an Archon stock label." };

  const row = await db.query.stockItem.findFirst({
    where: and(
      eq(stockItem.organizationId, access.ctx.organizationId),
      eq(stockItem.qrToken, resolved),
    ),
    with: { supplier: { columns: { name: true } } },
  });

  if (!row) {
    return { error: "That label is not in this stockroom." };
  }

  return {
    success: true as const,
    data: {
      id: row.id,
      name: row.name,
      description: row.description,
      unit: row.unit,
      quantity: row.quantity,
      minimumQuantity: row.minimumQuantity,
      status: row.status,
      location: row.location,
      category: row.category,
      catalogNumber: row.catalogNumber,
      supplierName: row.supplier?.name ?? null,
    } satisfies TakeOutItem,
  };
}

export interface TakeOutResult {
  itemName: string;
  quantity: number;
  unit: string;
  remaining: number;
  takenByName: string;
  lowStock: boolean;
  reorder: ReorderOutcome | null;
}

/**
 * Record a withdrawal against the signed-in user.
 *
 * The quantity is re-read inside the action rather than trusted from the page
 * the phone was showing: between scanning and confirming, somebody else may
 * have taken the last of it.
 */
export async function takeOutStockAction(input: {
  orgSlug: string;
  token: string;
  quantity: number;
  notes?: string;
}): Promise<{ success: true; data: TakeOutResult } | { error: string }> {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const quantity = Math.floor(input.quantity);
  if (!Number.isFinite(quantity) || quantity <= 0) {
    return { error: "Enter how many you are taking." };
  }

  const resolved = extractItemToken(input.token);
  if (!resolved) return { error: "That label was not recognised." };

  const item = await db.query.stockItem.findFirst({
    where: and(
      eq(stockItem.organizationId, ctx.organizationId),
      eq(stockItem.qrToken, resolved),
    ),
  });

  if (!item) return { error: "That label is not in this stockroom." };

  if (item.quantity < quantity) {
    return {
      error:
        item.quantity === 0
          ? `There is none left. The shelf shows ${item.name} as out of stock.`
          : `Only ${item.quantity} ${item.unit} left — you cannot take ${quantity}.`,
    };
  }

  const now = new Date();
  const remaining = item.quantity - quantity;

  await db
    .update(stockItem)
    .set({
      quantity: remaining,
      status: computeStatus(remaining, item.minimumQuantity),
      updatedAt: now,
    })
    .where(eq(stockItem.id, item.id));

  await db.insert(stockTransaction).values({
    id: crypto.randomUUID(),
    stockItemId: item.id,
    type: "REMOVE",
    quantity,
    notes: input.notes?.trim() || "Taken out by phone scan",
    performedBy: ctx.userId,
    createdAt: now,
  });

  await logAuditEvent({
    action: "ADJUST_STOCK_QUANTITY",
    resourceType: "STOCK_ITEM",
    resourceId: item.id,
    organizationId: ctx.organizationId,
    metadata: {
      via: "qr_takeout",
      itemName: item.name,
      quantity,
      remaining,
      takenByUserId: ctx.userId,
      takenByName: ctx.userName,
    },
  });

  let reorder: ReorderOutcome | null = null;
  if (remaining <= item.minimumQuantity) {
    // Alerting and auto-reordering are separate concerns raised from the same
    // event: the alert is always visible to the whole lab; the reorder only
    // fires when this item has opted in. See adjustStockQuantityAction in
    // stockroom.ts for the identical call on the manual fallback path.
    try {
      await raiseLowStockAlert({
        stockItemId: item.id,
        quantity: remaining,
        minimumQuantity: item.minimumQuantity,
      });
    } catch (error) {
      console.error("Low stock alert failed:", error);
    }

    try {
      reorder = await maybeReorder({
        stockItemId: item.id,
        organizationId: ctx.organizationId,
        currentQuantity: remaining,
      });
    } catch (error) {
      console.error("Reorder check failed:", error);
      reorder = { raised: false, reason: "The reorder check failed — see the server log." };
    }
  }

  revalidatePath(`/${input.orgSlug}/inventory/stockroom`);

  return {
    success: true,
    data: {
      itemName: item.name,
      quantity,
      unit: item.unit,
      remaining,
      takenByName: ctx.userName,
      lowStock: remaining <= item.minimumQuantity,
      reorder,
    },
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// Labels
// ──────────────────────────────────────────────────────────────────────────────

export interface ItemLabel {
  itemId: string;
  name: string;
  location: string | null;
  unit: string;
  url: string;
  token: string;
}

/**
 * Labels for printing.
 *
 * Items registered before labels existed have no token, so one is minted on
 * demand. That keeps the feature usable on an existing stockroom instead of
 * only on things added after today.
 */
export async function getItemLabelsAction(orgSlug: string, itemIds?: string[]) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const rows = await db.query.stockItem.findMany({
    where: eq(stockItem.organizationId, access.ctx.organizationId),
    columns: { id: true, name: true, location: true, unit: true, qrToken: true },
  });

  const wanted = itemIds?.length ? rows.filter((r) => itemIds.includes(r.id)) : rows;

  const labels: ItemLabel[] = [];

  for (const row of wanted) {
    let token = row.qrToken;

    if (!token) {
      token = generateItemQrToken();
      await db
        .update(stockItem)
        .set({ qrToken: token, updatedAt: new Date() })
        .where(eq(stockItem.id, row.id));
    }

    labels.push({
      itemId: row.id,
      name: row.name,
      location: row.location,
      unit: row.unit,
      token,
      url: itemQrUrl(env.APP_URL, orgSlug, token),
    });
  }

  labels.sort((a, b) => a.name.localeCompare(b.name));

  return { success: true as const, data: labels };
}

/** Recent withdrawals, so the stockroom can see who has taken what. */
export async function listRecentTakeOutsAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const items = await db.query.stockItem.findMany({
    where: eq(stockItem.organizationId, access.ctx.organizationId),
    columns: { id: true },
  });
  const itemIds = new Set(items.map((i) => i.id));
  if (itemIds.size === 0) return { success: true as const, data: [] };

  const rows = await db.query.stockTransaction.findMany({
    where: eq(stockTransaction.type, "REMOVE"),
    with: {
      stockItem: { columns: { name: true, unit: true } },
      performer: { columns: { name: true } },
    },
    orderBy: (t, { desc }) => desc(t.createdAt),
    limit: 200,
  });

  return {
    success: true as const,
    data: rows
      .filter((r) => itemIds.has(r.stockItemId))
      .slice(0, 50)
      .map((r) => ({
        id: r.id,
        itemName: r.stockItem?.name ?? "—",
        unit: r.stockItem?.unit ?? "",
        quantity: r.quantity,
        takenByName: r.performer?.name ?? "Unknown",
        notes: r.notes,
        at: new Date(r.createdAt).toISOString(),
      })),
  };
}
