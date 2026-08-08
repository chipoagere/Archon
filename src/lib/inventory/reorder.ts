import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { purchaseOrder, stockItem, supplier } from "@/src/lib/db/schema";
import { sendEmail, escapeHtml } from "@/src/lib/email/mailer";

/**
 * Automatic reordering.
 *
 * When stock falls to its reorder point Archon raises a purchase order. This
 * spends the laboratory's money without a person in the loop, so it is bounded
 * carefully:
 *
 *  - `autoReorder` is per item and off by default. Nothing starts ordering
 *    itself because the feature shipped.
 *  - An item with an open order is never ordered again. Otherwise every
 *    withdrawal while stock is low would raise another order, and a week of
 *    that is a purchasing department's nightmare.
 *  - Without a supplier email the order is raised as a DRAFT for a human to
 *    send. Better an order somebody has to post than one that silently failed.
 *  - Send failures are recorded on the order rather than swallowed, so a
 *    bounced address shows up as an order that never went out.
 */

/** Orders in these states mean the item is already on its way. */
const OPEN_STATUSES = ["DRAFT", "SENT", "ACKNOWLEDGED"] as const;

export interface ReorderOutcome {
  raised: boolean;
  reason?: string;
  orderId?: string;
  reference?: string;
  emailed?: boolean;
  emailError?: string;
}

/** PO-2026-0007 — sequential per organization per year. */
async function nextReference(organizationId: string): Promise<string> {
  const year = new Date().getFullYear();
  const prefix = `PO-${year}-`;

  const latest = await db.query.purchaseOrder.findMany({
    where: eq(purchaseOrder.organizationId, organizationId),
    columns: { reference: true },
    orderBy: desc(purchaseOrder.createdAt),
    limit: 200,
  });

  let highest = 0;
  for (const row of latest) {
    if (!row.reference.startsWith(prefix)) continue;
    const n = parseInt(row.reference.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > highest) highest = n;
  }

  return `${prefix}${String(highest + 1).padStart(4, "0")}`;
}

/**
 * Consider raising an order for an item whose stock has just changed.
 *
 * Called after every withdrawal. Returns a description of what it did (or why
 * it did nothing) so the caller can surface it — a reorder that happens
 * invisibly is one nobody trusts.
 */
export async function maybeReorder(params: {
  stockItemId: string;
  organizationId: string;
  currentQuantity: number;
}): Promise<ReorderOutcome> {
  const item = await db.query.stockItem.findFirst({
    where: eq(stockItem.id, params.stockItemId),
    with: { supplier: true },
  });

  if (!item) return { raised: false, reason: "Item not found" };
  if (!item.autoReorder) return { raised: false, reason: "Automatic reordering is off for this item" };
  if (params.currentQuantity > item.minimumQuantity) {
    return { raised: false, reason: "Still above the reorder point" };
  }

  const open = await db.query.purchaseOrder.findFirst({
    where: and(
      eq(purchaseOrder.stockItemId, item.id),
      inArray(purchaseOrder.status, [...OPEN_STATUSES]),
    ),
  });

  if (open) {
    return {
      raised: false,
      reason: `Already on order (${open.reference})`,
      orderId: open.id,
      reference: open.reference,
    };
  }

  // Default to topping up to roughly twice the reorder point, which keeps a
  // useful buffer without guessing at a pack size the lab never told us.
  const quantity =
    item.reorderQuantity && item.reorderQuantity > 0
      ? item.reorderQuantity
      : Math.max(item.minimumQuantity * 2 - params.currentQuantity, item.minimumQuantity, 1);

  const reference = await nextReference(params.organizationId);
  const orderId = crypto.randomUUID();
  const now = new Date();

  await db.insert(purchaseOrder).values({
    id: orderId,
    organizationId: params.organizationId,
    reference,
    stockItemId: item.id,
    supplierId: item.supplierId,
    quantity,
    unit: item.unit,
    status: "DRAFT",
    automatic: true,
    triggeredAtQuantity: params.currentQuantity,
    createdBy: null,
    createdAt: now,
    updatedAt: now,
  });

  await db
    .update(stockItem)
    .set({ lastReorderedAt: now, updatedAt: now })
    .where(eq(stockItem.id, item.id));

  const supplierEmail = item.supplier?.email?.trim();

  if (!supplierEmail) {
    return {
      raised: true,
      orderId,
      reference,
      emailed: false,
      reason: item.supplier
        ? `${item.supplier.name} has no email address on file — the order is a draft for you to send.`
        : "No supplier is linked to this item — the order is a draft.",
    };
  }

  const sent = await sendPurchaseOrderEmail({
    to: supplierEmail,
    reference,
    itemName: item.name,
    catalogNumber: item.catalogNumber,
    quantity,
    unit: item.unit,
    supplierName: item.supplier?.name ?? "",
    contactName: item.supplier?.contactName ?? null,
  });

  await db
    .update(purchaseOrder)
    .set({
      status: sent.ok ? "SENT" : "DRAFT",
      sentTo: sent.ok ? supplierEmail : null,
      sentAt: sent.ok ? new Date() : null,
      sendError: sent.ok ? null : (sent.error ?? "Unknown send failure"),
      updatedAt: new Date(),
    })
    .where(eq(purchaseOrder.id, orderId));

  return {
    raised: true,
    orderId,
    reference,
    emailed: sent.ok,
    emailError: sent.ok ? undefined : sent.error,
    reason: sent.ok
      ? `Ordered ${quantity} ${item.unit} from ${item.supplier?.name}`
      : `Order raised but the email failed: ${sent.error}`,
  };
}

async function sendPurchaseOrderEmail(opts: {
  to: string;
  reference: string;
  itemName: string;
  catalogNumber: string | null;
  quantity: number;
  unit: string;
  supplierName: string;
  contactName: string | null;
}): Promise<{ ok: boolean; error?: string }> {
  const greeting = opts.contactName ? `Dear ${escapeHtml(opts.contactName)},` : "Hello,";

  const html = `
    <div style="font-family: system-ui, -apple-system, sans-serif; line-height: 1.6; color: #111;">
      <h2 style="margin:0 0 4px;">Purchase order ${escapeHtml(opts.reference)}</h2>
      <p style="margin:0 0 16px; color:#666;">Raised automatically by our inventory system.</p>
      <p>${greeting}</p>
      <p>Please supply the following:</p>
      <table style="border-collapse: collapse; margin: 16px 0;">
        <tr>
          <td style="padding:6px 16px 6px 0; color:#666;">Item</td>
          <td style="padding:6px 0;"><strong>${escapeHtml(opts.itemName)}</strong></td>
        </tr>
        ${
          opts.catalogNumber
            ? `<tr><td style="padding:6px 16px 6px 0; color:#666;">Catalogue number</td>
                 <td style="padding:6px 0;">${escapeHtml(opts.catalogNumber)}</td></tr>`
            : ""
        }
        <tr>
          <td style="padding:6px 16px 6px 0; color:#666;">Quantity</td>
          <td style="padding:6px 0;"><strong>${opts.quantity} ${escapeHtml(opts.unit)}</strong></td>
        </tr>
        <tr>
          <td style="padding:6px 16px 6px 0; color:#666;">Reference</td>
          <td style="padding:6px 0;">${escapeHtml(opts.reference)}</td>
        </tr>
      </table>
      <p>Please confirm receipt of this order and an expected delivery date.</p>
      <p style="color:#666; font-size:13px; margin-top:24px;">
        Quote ${escapeHtml(opts.reference)} on any correspondence and delivery note.
      </p>
    </div>
  `;

  const text = [
    `Purchase order ${opts.reference}`,
    "",
    opts.contactName ? `Dear ${opts.contactName},` : "Hello,",
    "",
    "Please supply the following:",
    `  Item:     ${opts.itemName}`,
    opts.catalogNumber ? `  Cat. no:  ${opts.catalogNumber}` : "",
    `  Quantity: ${opts.quantity} ${opts.unit}`,
    `  Reference: ${opts.reference}`,
    "",
    "Please confirm receipt of this order and an expected delivery date.",
  ]
    .filter(Boolean)
    .join("\n");

  return sendEmail({
    to: opts.to,
    subject: `Purchase order ${opts.reference} — ${opts.itemName}`,
    html,
    text,
  });
}
