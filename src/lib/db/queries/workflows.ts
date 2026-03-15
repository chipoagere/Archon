import { db } from "..";
import { workflow } from "../schema";
import { eq, desc } from "drizzle-orm";
import { NewWorkflow } from "@/src/types";

export async function getOrganizationWorkflows(organizationId: string) {
  return await db.query.workflow.findMany({
    where: eq(workflow.organizationId, organizationId),
    orderBy: desc(workflow.updatedAt),
    with: {
      creator: true,
    },
  });
}

export async function getWorkflow(id: string) {
  return await db.query.workflow.findFirst({
    where: eq(workflow.id, id),
    with: {
      creator: true,
    },
  });
}

export async function createWorkflow(data: NewWorkflow) {
  const [newWorkflow] = await db.insert(workflow).values(data).returning();
  return newWorkflow;
}

export async function updateWorkflow(
  id: string,
  data: Partial<Pick<NewWorkflow, "name" | "description" | "stages">>,
) {
  const [updated] = await db
    .update(workflow)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(workflow.id, id))
    .returning();
  return updated;
}

export async function deleteWorkflow(id: string) {
  return await db.delete(workflow).where(eq(workflow.id, id));
}
