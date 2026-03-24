import { db } from "..";
import { equipment, maintenanceRecord } from "../schema";
import { eq, desc } from "drizzle-orm";
import type { NewEquipment, NewMaintenanceRecord } from "@/src/types";

export async function getEquipmentByOrg(organizationId: string) {
  return await db.query.equipment.findMany({
    where: eq(equipment.organizationId, organizationId),
    with: {
      creator: true,
      maintenanceRecords: { orderBy: desc(maintenanceRecord.performedAt) },
    },
    orderBy: desc(equipment.updatedAt),
  });
}

export async function getEquipmentById(id: string) {
  return await db.query.equipment.findFirst({
    where: eq(equipment.id, id),
    with: { creator: true, maintenanceRecords: true },
  });
}

export async function createEquipment(data: NewEquipment) {
  const [created] = await db.insert(equipment).values(data).returning();
  return created;
}

export async function updateEquipment(id: string, data: Partial<NewEquipment>) {
  const [updated] = await db.update(equipment)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(equipment.id, id))
    .returning();
  return updated;
}

export async function deleteEquipment(id: string) {
  return await db.delete(equipment).where(eq(equipment.id, id));
}

export async function createMaintenanceRecord(data: NewMaintenanceRecord) {
  const [created] = await db.insert(maintenanceRecord).values(data).returning();
  return created;
}
