import { db } from "..";
import { stockItem, stockTransaction } from "../schema";
import { eq, desc } from "drizzle-orm";
import type { NewStockItem, NewStockTransaction } from "@/src/types";

export async function getStockItemsByOrg(organizationId: string) {
  return await db.query.stockItem.findMany({
    where: eq(stockItem.organizationId, organizationId),
    with: { supplier: true, creator: true, transactions: { orderBy: desc(stockTransaction.createdAt) } },
    orderBy: desc(stockItem.updatedAt),
  });
}

export async function getStockItemById(id: string) {
  return await db.query.stockItem.findFirst({
    where: eq(stockItem.id, id),
    with: { supplier: true, creator: true, transactions: true },
  });
}

export async function createStockItem(data: NewStockItem) {
  const [created] = await db.insert(stockItem).values(data).returning();
  return created;
}

export async function updateStockItem(id: string, data: Partial<NewStockItem>) {
  const [updated] = await db.update(stockItem)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(stockItem.id, id))
    .returning();
  return updated;
}

export async function deleteStockItem(id: string) {
  return await db.delete(stockItem).where(eq(stockItem.id, id));
}

export async function createStockTransaction(data: NewStockTransaction) {
  const [created] = await db.insert(stockTransaction).values(data).returning();
  return created;
}
