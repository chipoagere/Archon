import { db } from "..";
import {
  projectStockUsage,
  projectEquipmentUsage,
  stockItem,
  equipment,
} from "../schema";
import { eq, desc, and } from "drizzle-orm";

// ---- Stock usage ----

export async function getProjectStockUsage(projectId: string) {
  return await db.query.projectStockUsage.findMany({
    where: eq(projectStockUsage.projectId, projectId),
    with: { stockItem: true, user: true },
    orderBy: desc(projectStockUsage.usedAt),
  });
}

export async function getStockItemUsageByProject(stockItemId: string) {
  return await db.query.projectStockUsage.findMany({
    where: eq(projectStockUsage.stockItemId, stockItemId),
    with: { project: true, user: true },
    orderBy: desc(projectStockUsage.usedAt),
  });
}

export async function logStockUsage(data: {
  id: string;
  projectId: string;
  stockItemId: string;
  quantityUsed: number;
  notes?: string;
  usedBy?: string;
}) {
  const [created] = await db
    .insert(projectStockUsage)
    .values({
      ...data,
      usedAt: new Date(),
      createdAt: new Date(),
    })
    .returning();
  return created;
}

// ---- Equipment usage ----

export async function getProjectEquipmentUsage(projectId: string) {
  return await db.query.projectEquipmentUsage.findMany({
    where: eq(projectEquipmentUsage.projectId, projectId),
    with: { equipment: true, assigner: true },
    orderBy: desc(projectEquipmentUsage.startedAt),
  });
}

export async function getEquipmentUsageByProject(equipmentId: string) {
  return await db.query.projectEquipmentUsage.findMany({
    where: eq(projectEquipmentUsage.equipmentId, equipmentId),
    with: { project: true, assigner: true },
    orderBy: desc(projectEquipmentUsage.startedAt),
  });
}

export async function logEquipmentUsage(data: {
  id: string;
  projectId: string;
  equipmentId: string;
  notes?: string;
  assignedBy?: string;
}) {
  const [created] = await db
    .insert(projectEquipmentUsage)
    .values({
      ...data,
      startedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();
  return created;
}

export async function endEquipmentUsage(id: string) {
  const [updated] = await db
    .update(projectEquipmentUsage)
    .set({ endedAt: new Date(), updatedAt: new Date() })
    .where(eq(projectEquipmentUsage.id, id))
    .returning();
  return updated;
}

// ---- Combined picker ----

export async function getInventoryForOrg(orgId: string) {
  const [stockItems, equipmentItems] = await Promise.all([
    db.query.stockItem.findMany({
      where: eq(stockItem.organizationId, orgId),
      orderBy: desc(stockItem.updatedAt),
    }),
    db.query.equipment.findMany({
      where: eq(equipment.organizationId, orgId),
      orderBy: desc(equipment.updatedAt),
    }),
  ]);
  return { stockItems, equipment: equipmentItems };
}
