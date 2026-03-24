import { db } from "..";
import { notebook, project } from "../schema";
import { eq, and, desc } from "drizzle-orm";

export async function getTemplatesByOrg(organizationId: string) {
  return await db.query.notebook.findMany({
    where: (nb, { exists }) =>
      and(
        eq(nb.isTemplate, true),
        exists(
          db.select()
            .from(project)
            .where(and(eq(project.id, nb.projectId), eq(project.organizationId, organizationId)))
        )
      ),
    with: { creator: true, project: true },
    orderBy: desc(notebook.updatedAt),
  });
}

export async function getTemplateById(id: string) {
  return await db.query.notebook.findFirst({
    where: and(eq(notebook.id, id), eq(notebook.isTemplate, true)),
    with: { creator: true, project: true },
  });
}
