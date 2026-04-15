import { db } from "..";
import { sop, sopCompletion } from "../schema";
import { eq, desc, ilike, and, or } from "drizzle-orm";
import { NewSop, NewSopCompletion } from "@/src/types";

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
  data: Partial<Pick<NewSop, "title" | "description" | "category" | "version" | "fileUrl" | "fileName" | "fileMimeType" | "sopType" | "steps">>,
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

// ── SOP Completion ──────────────────────────────────────────────────────────

export async function getSopCompletionsForStage(sampleStageId: string, userId: string) {
  return await db.query.sopCompletion.findMany({
    where: and(
      eq(sopCompletion.sampleStageId, sampleStageId),
      eq(sopCompletion.userId, userId),
    ),
    with: { sop: true },
  });
}

export async function getSopCompletionsBySampleStage(sampleStageId: string) {
  return await db.query.sopCompletion.findMany({
    where: eq(sopCompletion.sampleStageId, sampleStageId),
    with: { sop: true, user: true },
  });
}

export async function createSopCompletion(data: NewSopCompletion) {
  const [record] = await db.insert(sopCompletion).values(data).returning();
  return record;
}

export async function updateSopCompletion(
  id: string,
  data: Partial<Pick<NewSopCompletion, "stepData" | "status" | "completedAt">>,
) {
  const [updated] = await db
    .update(sopCompletion)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(sopCompletion.id, id))
    .returning();
  return updated;
}
