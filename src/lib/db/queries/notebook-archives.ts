import { db } from "..";
import { notebook, project } from "../schema";
import { eq, and, desc } from "drizzle-orm";

export async function getArchivedNotebooksByOrg(organizationId: string) {
  return await db.query.notebook.findMany({
    where: (nb, { exists }) =>
      and(
        eq(nb.isArchived, true),
        exists(
          db.select()
            .from(project)
            .where(and(eq(project.id, nb.projectId), eq(project.organizationId, organizationId)))
        )
      ),
    with: { creator: true, project: true },
    orderBy: desc(notebook.archivedAt),
  });
}
