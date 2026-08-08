import { db } from "..";
import { notebookVersion } from "../schema";
import { eq, desc, and } from "drizzle-orm";

/**
 * Version history for a notebook entry, newest first.
 *
 * Content is deliberately excluded — a history list renders dozens of rows and
 * each stored body can be tens of kilobytes of editor JSON. The body is fetched
 * one version at a time by `getNotebookVersion`.
 */
export async function getNotebookVersions(notebookId: string) {
  return await db.query.notebookVersion.findMany({
    where: eq(notebookVersion.notebookId, notebookId),
    columns: {
      id: true,
      notebookId: true,
      versionNumber: true,
      title: true,
      label: true,
      createdBy: true,
      createdAt: true,
    },
    with: { creator: { columns: { id: true, name: true, email: true, image: true } } },
    orderBy: desc(notebookVersion.versionNumber),
  });
}

export async function getNotebookVersion(notebookId: string, versionId: string) {
  return await db.query.notebookVersion.findFirst({
    where: and(
      eq(notebookVersion.id, versionId),
      // Scoped to the notebook as well as the version id, so a version id from
      // another entry cannot be read through a notebook the caller can access.
      eq(notebookVersion.notebookId, notebookId),
    ),
    with: { creator: { columns: { id: true, name: true, email: true } } },
  });
}

export async function getLatestVersionNumber(notebookId: string): Promise<number> {
  const [latest] = await db
    .select({ versionNumber: notebookVersion.versionNumber })
    .from(notebookVersion)
    .where(eq(notebookVersion.notebookId, notebookId))
    .orderBy(desc(notebookVersion.versionNumber))
    .limit(1);

  return latest?.versionNumber ?? 0;
}

export async function countNotebookVersions(notebookId: string): Promise<number> {
  const rows = await db
    .select({ id: notebookVersion.id })
    .from(notebookVersion)
    .where(eq(notebookVersion.notebookId, notebookId));
  return rows.length;
}
