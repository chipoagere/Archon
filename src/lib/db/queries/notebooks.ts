import { db } from "..";
import { notebook, project } from "../schema";
import { eq, and, desc } from "drizzle-orm";
import { Notebook, NewNotebook } from "@/src/types";

export async function getProjectNotebooks(projectId: string): Promise<Notebook[]> {
  return await db.query.notebook.findMany({
    where: eq(notebook.projectId, projectId),
    orderBy: desc(notebook.updatedAt),
  });
}

export async function getRecentNotebooksByOrg(organizationId: string, limit: number = 5) {
  return await db.query.notebook.findMany({
    where: (notebook, { exists }) => exists(
        db.select()
          .from(project)
          .where(and(
              eq(project.id, notebook.projectId),
              eq(project.organizationId, organizationId)
          ))
    ),
    with: {
        project: true,
    },
    orderBy: desc(notebook.updatedAt),
    limit: limit,
  });
}

export async function createNotebook(data: NewNotebook): Promise<Notebook> {
  const [newNotebook] = await db.insert(notebook).values(data).returning();
  return newNotebook;
}

export async function updateNotebook(id: string, data: Partial<NewNotebook>): Promise<Notebook> {
  const [updated] = await db
    .update(notebook)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(notebook.id, id))
    .returning();
  return updated;
}

export async function deleteNotebook(id: string) {
  return await db.delete(notebook).where(eq(notebook.id, id));
}

export async function getNotebookById(id: string): Promise<Notebook | undefined> {
  return await db.query.notebook.findFirst({
    where: eq(notebook.id, id),
  });
}