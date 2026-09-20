import { and, eq, isNotNull } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { stockAlert, stockItem } from "@/src/lib/db/schema";

/**
 * Stock alerts: low stock and expiry.
 *
 * Same shape and rules as the environmental-monitoring alerts in
 * `src/lib/monitoring/ingest.ts` — one open (unacknowledged) alert per item
 * per kind, raised the moment the condition is true and left open until a
 * person acknowledges it, even if the value later recovers. That is a
 * deliberate mirror, not a coincidence: reusing the exact rule means the
 * Stock Room's alerts behave the way people already expect from Monitoring,
 * rather than introducing a second alerting model to learn.
 */

/**
 * Raise a low-stock alert, unless an identical one is already open.
 *
 * Called after every write that can lower quantity — the QR take-out flow
 * and the manual "Adjust Quantity" fallback both call this, so a withdrawal
 * is alerted on identically regardless of which path recorded it.
 */
export async function raiseLowStockAlert(params: {
  stockItemId: string;
  quantity: number;
  minimumQuantity: number;
}): Promise<void> {
  const existing = await db.query.stockAlert.findFirst({
    where: and(
      eq(stockAlert.stockItemId, params.stockItemId),
      eq(stockAlert.kind, "low_stock"),
      eq(stockAlert.acknowledged, false),
    ),
  });

  if (existing) return;

  await db.insert(stockAlert).values({
    id: crypto.randomUUID(),
    stockItemId: params.stockItemId,
    kind: "low_stock",
    value: String(params.quantity),
    threshold: String(params.minimumQuantity),
    direction: "below",
    acknowledged: false,
    createdAt: new Date(),
  });
}

/**
 * Clear any open expiry alert for an item.
 *
 * Called when an item's expiry date is edited — logging a new batch's date
 * makes a prior "expiring"/"expired" alert stale. Acknowledged with no
 * `acknowledgedBy`, the same way a recovered offline sensor's alert is
 * cleared automatically rather than by a person.
 */
export async function clearOpenExpiryAlerts(stockItemId: string): Promise<void> {
  await db
    .update(stockAlert)
    .set({ acknowledged: true, acknowledgedAt: new Date() })
    .where(
      and(
        eq(stockAlert.stockItemId, stockItemId),
        eq(stockAlert.kind, "expiry"),
        eq(stockAlert.acknowledged, false),
      ),
    );
}

export interface ExpiryWatchdogResult {
  checked: number;
  raised: { stockItemId: string; itemName: string; status: "expiring" | "expired" }[];
}

/**
 * Raise an alert for every item that has reached or passed its expiry
 * warning window.
 *
 * Expiry, unlike a stock withdrawal or a sensor reading, is not something
 * that arrives as an event — nothing "happens" the moment a reagent turns
 * over its date. So this is swept, the same way `runOfflineWatchdog` sweeps
 * for sensors that have gone silent: on a schedule via the watchdog route,
 * and inline when the Stock Room page loads, so a deployment with no
 * scheduler configured is not left blind either.
 */
export async function runExpiryWatchdog(organizationId?: string): Promise<ExpiryWatchdogResult> {
  const now = new Date();

  const items = await db.query.stockItem.findMany({
    where: organizationId
      ? and(eq(stockItem.organizationId, organizationId), isNotNull(stockItem.expiryDate))
      : isNotNull(stockItem.expiryDate),
  });

  const result: ExpiryWatchdogResult = { checked: items.length, raised: [] };

  for (const item of items) {
    if (!item.expiryDate) continue;

    const expiry = new Date(item.expiryDate);
    const warnAt = new Date(expiry.getTime() - item.expiryAlertDays * 24 * 60 * 60 * 1000);

    let status: "expiring" | "expired" | null = null;
    if (now >= expiry) status = "expired";
    else if (now >= warnAt) status = "expiring";

    if (!status) continue;

    const existing = await db.query.stockAlert.findFirst({
      where: and(
        eq(stockAlert.stockItemId, item.id),
        eq(stockAlert.kind, "expiry"),
        eq(stockAlert.acknowledged, false),
      ),
    });

    if (existing) continue;

    await db.insert(stockAlert).values({
      id: crypto.randomUUID(),
      stockItemId: item.id,
      kind: "expiry",
      value: expiry.toISOString(),
      threshold: `${item.expiryAlertDays} days`,
      direction: status === "expired" ? "passed" : "approaching",
      acknowledged: false,
      createdAt: now,
    });

    result.raised.push({ stockItemId: item.id, itemName: item.name, status });
  }

  return result;
}
