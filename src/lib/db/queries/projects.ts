import { db } from "..";
import { project } from "../schema";
import { eq, desc, and, inArray } from "drizzle-orm";
import { NewProject } from "@/src/types";
import { getVisibleResearchIds, type OrgContext } from "@/src/lib/auth/access";

export async function getProjects(organizationId: string) {
  return await db.query.project.findMany({
    where: eq(project.organizationId, organizationId),
    orderBy: desc(project.updatedAt),
    with: {
      creator: true,
    }
  });
}

/**
 * The researches this person may actually open.
 *
 * Use this, not `getProjects`, anywhere the result is shown to somebody: the
 * sidebar switcher, and the pickers on the pages that are organised one
 * research at a time — the notebook, samples, protocol runs. Each of those used
 * to build its list from every research in the laboratory and then default to
 * the first one, which for a collaborator would be a list of studies they
 * cannot open and a landing page belonging to somebody else.
 *
 * `getProjects` remains for the places that are legitimately about the
 * laboratory's whole portfolio, all of which are behind `guardLabWide`.
 */
export async function getVisibleProjects(ctx: OrgContext) {
  const visibleIds = await getVisibleResearchIds(ctx);

  if (visibleIds === null) return getProjects(ctx.organizationId);
  // An impossible predicate rather than an unfiltered query. An empty
  // `inArray` is exactly the kind of thing that quietly becomes "everything".
  if (visibleIds.length === 0) return [];

  return await db.query.project.findMany({
    where: and(
      eq(project.organizationId, ctx.organizationId),
      inArray(project.id, visibleIds),
    ),
    orderBy: desc(project.updatedAt),
    with: {
      creator: true,
    },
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
