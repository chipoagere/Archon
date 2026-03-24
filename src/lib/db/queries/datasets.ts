import { db } from "..";
import { dataSet } from "../schema";
import { eq, desc, ilike, and, or } from "drizzle-orm";
import type { NewDataSet } from "@/src/types";

export async function getDataSetsByOrg(organizationId: string) {
  return await db.query.dataSet.findMany({
    where: eq(dataSet.organizationId, organizationId),
    with: { uploader: true, project: true },
    orderBy: desc(dataSet.createdAt),
  });
}

export async function getDataSetById(id: string) {
  return await db.query.dataSet.findFirst({
    where: eq(dataSet.id, id),
    with: { uploader: true, project: true },
  });
}

export async function createDataSet(data: NewDataSet) {
  const [created] = await db.insert(dataSet).values(data).returning();
  return created;
}

export async function deleteDataSet(id: string) {
  return await db.delete(dataSet).where(eq(dataSet.id, id));
}
