import { db } from "..";
import { protocolExecution } from "../schema";
import { eq, desc, and } from "drizzle-orm";
import { NewProtocolExecution } from "@/src/types";

export async function getProjectExecutions(projectId: string) {
  return await db.query.protocolExecution.findMany({
    where: eq(protocolExecution.projectId, projectId),
    orderBy: desc(protocolExecution.updatedAt),
    with: {
      template: true,
      executor: true,
    },
  });
}

export async function getProtocolExecution(id: string) {
  return await db.query.protocolExecution.findFirst({
    where: eq(protocolExecution.id, id),
    with: {
      template: true,
      executor: true,
      sampleStage: true,
    },
  });
}

export async function getExecutionsBySampleStage(sampleStageId: string) {
  return await db.query.protocolExecution.findMany({
    where: eq(protocolExecution.sampleStageId, sampleStageId),
    orderBy: desc(protocolExecution.createdAt),
    with: {
      template: true,
      executor: true,
    },
  });
}

export async function createProtocolExecution(data: NewProtocolExecution) {
  const [created] = await db
    .insert(protocolExecution)
    .values(data)
    .returning();
  return created;
}

export async function updateProtocolExecution(
  id: string,
  data: Partial<
    Pick<NewProtocolExecution, "status" | "stepData" | "completedAt">
  >,
) {
  const [updated] = await db
    .update(protocolExecution)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(protocolExecution.id, id))
    .returning();
  return updated;
}
