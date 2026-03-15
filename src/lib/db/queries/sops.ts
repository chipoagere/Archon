import { db } from "..";
import { sop } from "../schema";
import { eq, desc, ilike, and, or } from "drizzle-orm";
import { NewSop } from "@/src/types";

export async function getOrganizationSops(organizationId: string) {
  return await db.query.sop.findMany({
    where: eq(sop.organizationId, organizationId),
    orderBy: desc(sop.updatedAt),
    with: {
      creator: true,
    },
  });
}

export async function getSop(id: string) {
  return await db.query.sop.findFirst({
    where: eq(sop.id, id),
    with: {
      creator: true,
    },
  });
}

export async function searchSops(organizationId: string, query: string) {
  return await db.query.sop.findMany({
    where: and(
      eq(sop.organizationId, organizationId),
      or(
        ilike(sop.title, `%${query}%`),
        ilike(sop.category, `%${query}%`),
      ),
    ),
    orderBy: desc(sop.updatedAt),
    with: {
      creator: true,
    },
  });
}

export async function createSop(data: NewSop) {
  const [newSop] = await db.insert(sop).values(data).returning();
  return newSop;
}

export async function updateSop(
  id: string,
  data: Partial<Pick<NewSop, "title" | "description" | "category" | "version" | "fileUrl" | "fileName" | "fileMimeType">>,
) {
  const [updated] = await db
    .update(sop)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(sop.id, id))
    .returning();
  return updated;
}

export async function deleteSop(id: string) {
  return await db.delete(sop).where(eq(sop.id, id));
}
