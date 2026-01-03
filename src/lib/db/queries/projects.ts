import { db } from "..";
import { project } from "../schema";
import { eq, desc } from "drizzle-orm";
import { NewProject } from "@/src/types";

export async function getProjects(organizationId: string) {
  return await db.query.project.findMany({
    where: eq(project.organizationId, organizationId),
    orderBy: desc(project.updatedAt),
    with: {
      creator: true,
    }
  });
}

export async function createProject(data: NewProject) {
  const [newProject] = await db.insert(project).values(data).returning();
  return newProject;
}

export async function getProjectById(id: string) {
  return await db.query.project.findFirst({
    where: eq(project.id, id),
    with: {
      creator: true,
    }
  });
}

export async function deleteProject(id: string) {
    return await db.delete(project).where(eq(project.id, id));
}
