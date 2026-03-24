import { db } from "..";
import { supplier, stockItem } from "../schema";
import { eq, desc, count } from "drizzle-orm";
import type { NewSupplier } from "@/src/types";

export async function getSuppliersByOrg(organizationId: string) {
  return await db.query.supplier.findMany({
    where: eq(supplier.organizationId, organizationId),
    with: { creator: true, stockItems: true },
    orderBy: desc(supplier.createdAt),
  });
}

export async function getSupplierById(id: string) {
  return await db.query.supplier.findFirst({
    where: eq(supplier.id, id),
    with: { creator: true, stockItems: true },
  });
}

export async function createSupplier(data: NewSupplier) {
  const [created] = await db.insert(supplier).values(data).returning();
  return created;
}

export async function updateSupplier(id: string, data: Partial<NewSupplier>) {
  const [updated] = await db.update(supplier)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(supplier.id, id))
    .returning();
  return updated;
}

export async function deleteSupplier(id: string) {
  return await db.delete(supplier).where(eq(supplier.id, id));
}
