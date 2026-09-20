import { db } from "..";
import { stockAlert, stockItem } from "../schema";
import { eq, desc, and, inArray } from "drizzle-orm";

export async function getStockAlerts(organizationId: string, unacknowledgedOnly = false) {
  const items = await db.query.stockItem.findMany({
    where: eq(stockItem.organizationId, organizationId),
    columns: { id: true },
  });
  const itemIds = items.map((i) => i.id);
  if (!itemIds.length) return [];

  const alerts = await db.query.stockAlert.findMany({
    where: unacknowledgedOnly
      ? and(inArray(stockAlert.stockItemId, itemIds), eq(stockAlert.acknowledged, false))
      : inArray(stockAlert.stockItemId, itemIds),
    orderBy: desc(stockAlert.createdAt),
    with: {
      stockItem: { columns: { id: true, name: true, unit: true, location: true } },
    },
  });

  return alerts;
}

/**
 * Acknowledge an alert, scoped to the organization that owns it.
 *
 * Mirrors `acknowledgeAlert` in queries/monitoring.ts: an alert carries no
 * organization of its own, so the check has to join through the stock item
 * that owns it — an id alone is not standing to acknowledge someone else's
 * laboratory's alert.
 */
export async function acknowledgeStockAlert(id: string, userId: string, organizationId: string) {
  const [updated] = await db
    .update(stockAlert)
    .set({
      acknowledged: true,
      acknowledgedBy: userId,
      acknowledgedAt: new Date(),
    })
    .where(
      and(
        eq(stockAlert.id, id),
        inArray(
          stockAlert.stockItemId,
          db.select({ id: stockItem.id }).from(stockItem).where(eq(stockItem.organizationId, organizationId)),
        ),
      ),
    )
    .returning();
  return updated;
}
