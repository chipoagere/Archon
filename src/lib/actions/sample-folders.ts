"use server";

/**
 * Arranging a research's samples by what they are.
 *
 * A study handling blood, tissue and water is running three different things —
 * different collection, different storage, different handling, often different
 * people — and a single flat list of samples hides that. Folders give the
 * arrangement a name the laboratory can act on: the technician who only deals
 * with blood opens one folder, and "send me the blood results" becomes a
 * dataset filter rather than a manual sift.
 *
 * A folder is a way of arranging specimens, never a container that owns them.
 * Deleting one unfiles its samples and leaves every record intact — see the
 * `onDelete: "set null"` on `sample.folderId`.
 */

import { revalidatePath } from "next/cache";
import { and, asc, count, eq, inArray, max } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { sample, sampleFolder } from "@/src/lib/db/schema";
import { AccessError, requireContribution, tryResearchAccess, tryResearchWrite } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";

const MAX_NAME = 60;

/** The folders in one research, each with how many samples are filed in it. */
export async function listSampleFoldersAction(orgSlug: string, researchId: string) {
  const auth = await tryResearchAccess(orgSlug, researchId);
  if (!auth.ok) return null;
  const { ctx } = auth;

  const [folders, counts] = await Promise.all([
    db.query.sampleFolder.findMany({
      where: eq(sampleFolder.projectId, researchId),
      orderBy: [asc(sampleFolder.position), asc(sampleFolder.name)],
    }),
    db
      .select({ folderId: sample.folderId, total: count() })
      .from(sample)
      .where(eq(sample.projectId, researchId))
      .groupBy(sample.folderId),
  ]);

  const byFolder = new Map(counts.map((c) => [c.folderId, Number(c.total)]));

  return {
    canManage: ctx.canContribute,
    folders: folders.map((f) => ({
      id: f.id,
      name: f.name,
      description: f.description,
      color: f.color,
      position: f.position,
      sampleCount: byFolder.get(f.id) ?? 0,
    })),
    /**
     * Samples recorded before folders existed, or deliberately left out of one.
     * Surfaced as a count rather than hidden, because a laboratory adopting
     * folders needs to see what is still to be filed.
     */
    unfiledCount: byFolder.get(null) ?? 0,
  };
}

export async function createSampleFolderAction(
  orgSlug: string,
  researchId: string,
  input: { name: string; description?: string; color?: string },
) {
  const auth = await tryResearchWrite(orgSlug, researchId);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  try {
    requireContribution(ctx);
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof AccessError ? error.message : "You cannot change this research.",
    };
  }

  const name = input.name.trim();
  if (!name) return { success: false as const, error: "A folder needs a name." };
  if (name.length > MAX_NAME) {
    return { success: false as const, error: `Keep the name under ${MAX_NAME} characters.` };
  }

  const clash = await db.query.sampleFolder.findFirst({
    where: and(eq(sampleFolder.projectId, researchId), eq(sampleFolder.name, name)),
    columns: { id: true },
  });
  if (clash) {
    return { success: false as const, error: `This research already has a "${name}" folder.` };
  }

  // New folders go to the end rather than the front, so adding one does not
  // rearrange a list people have learned the shape of.
  const [{ highest } = { highest: null }] = await db
    .select({ highest: max(sampleFolder.position) })
    .from(sampleFolder)
    .where(eq(sampleFolder.projectId, researchId));

  const id = crypto.randomUUID();

  await db.insert(sampleFolder).values({
    id,
    name,
    description: input.description?.trim() || null,
    color: input.color ?? "#64748b",
    projectId: researchId,
    organizationId: ctx.organizationId,
    position: (highest ?? -1) + 1,
    createdBy: ctx.userId,
  });

  await logAuditEvent({
    action: "CREATE",
    resourceType: "SAMPLE",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { change: "sample folder created", folder: name, research: ctx.researchName },
  });

  revalidatePath(`/${orgSlug}/samples`);
  return { success: true as const, folderId: id };
}

export async function updateSampleFolderAction(
  orgSlug: string,
  researchId: string,
  folderId: string,
  input: { name?: string; description?: string | null; color?: string },
) {
  const auth = await tryResearchWrite(orgSlug, researchId);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  try {
    requireContribution(ctx);
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof AccessError ? error.message : "You cannot change this research.",
    };
  }

  // Scoped to the research as well as the id: authorisation was granted against
  // this research, so the write must be too.
  const existing = await db.query.sampleFolder.findFirst({
    where: and(eq(sampleFolder.id, folderId), eq(sampleFolder.projectId, researchId)),
  });
  if (!existing) return { success: false as const, error: "Folder not found." };

  const name = input.name?.trim();
  if (name !== undefined) {
    if (!name) return { success: false as const, error: "A folder needs a name." };
    if (name.length > MAX_NAME) {
      return { success: false as const, error: `Keep the name under ${MAX_NAME} characters.` };
    }
    if (name !== existing.name) {
      const clash = await db.query.sampleFolder.findFirst({
        where: and(eq(sampleFolder.projectId, researchId), eq(sampleFolder.name, name)),
        columns: { id: true },
      });
      if (clash) {
        return { success: false as const, error: `This research already has a "${name}" folder.` };
      }
    }
  }

  await db
    .update(sampleFolder)
    .set({
      ...(name !== undefined ? { name } : {}),
      ...(input.description !== undefined
        ? { description: input.description?.trim() || null }
        : {}),
      ...(input.color !== undefined ? { color: input.color } : {}),
      updatedAt: new Date(),
    })
    .where(and(eq(sampleFolder.id, folderId), eq(sampleFolder.projectId, researchId)));

  await logAuditEvent({
    action: "UPDATE",
    resourceType: "SAMPLE",
    resourceId: folderId,
    organizationId: ctx.organizationId,
    metadata: {
      change: "sample folder updated",
      folder: name ?? existing.name,
      previousName: existing.name,
      research: ctx.researchName,
    },
  });

  revalidatePath(`/${orgSlug}/samples`);
  return { success: true as const };
}

/**
 * Remove a folder. Its samples are unfiled, not deleted.
 *
 * The database enforces this too (`onDelete: "set null"`), but the count is
 * reported back so the person doing it learns how many specimens they just
 * turned loose — a folder with two hundred samples in it is a different
 * decision from an empty one, and they should not have to guess which they are
 * making.
 */
export async function deleteSampleFolderAction(
  orgSlug: string,
  researchId: string,
  folderId: string,
) {
  const auth = await tryResearchWrite(orgSlug, researchId);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  try {
    requireContribution(ctx);
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof AccessError ? error.message : "You cannot change this research.",
    };
  }

  const existing = await db.query.sampleFolder.findFirst({
    where: and(eq(sampleFolder.id, folderId), eq(sampleFolder.projectId, researchId)),
  });
  if (!existing) return { success: false as const, error: "Folder not found." };

  const [{ total } = { total: 0 }] = await db
    .select({ total: count() })
    .from(sample)
    .where(and(eq(sample.projectId, researchId), eq(sample.folderId, folderId)));

  await db
    .delete(sampleFolder)
    .where(and(eq(sampleFolder.id, folderId), eq(sampleFolder.projectId, researchId)));

  await logAuditEvent({
    action: "DELETE",
    resourceType: "SAMPLE",
    resourceId: folderId,
    organizationId: ctx.organizationId,
    metadata: {
      change: "sample folder deleted",
      folder: existing.name,
      research: ctx.researchName,
      samplesUnfiled: Number(total),
    },
  });

  revalidatePath(`/${orgSlug}/samples`);
  return { success: true as const, unfiled: Number(total) };
}

/**
 * File samples into a folder, or out of every folder when `folderId` is null.
 *
 * Takes a list rather than one id because the realistic action is "these
 * forty-two are all blood", performed once after an import, not forty-two
 * separate decisions.
 */
export async function moveSamplesToFolderAction(
  orgSlug: string,
  researchId: string,
  sampleIds: string[],
  folderId: string | null,
) {
  const auth = await tryResearchWrite(orgSlug, researchId);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  try {
    requireContribution(ctx);
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof AccessError ? error.message : "You cannot change this research.",
    };
  }

  if (sampleIds.length === 0) {
    return { success: false as const, error: "No samples selected." };
  }

  let folderName: string | null = null;
  if (folderId !== null) {
    const folder = await db.query.sampleFolder.findFirst({
      where: and(eq(sampleFolder.id, folderId), eq(sampleFolder.projectId, researchId)),
      columns: { name: true },
    });
    // A folder from another research would silently move samples out of this
    // one's arrangement and into a study the caller may not even be on.
    if (!folder) return { success: false as const, error: "Folder not found." };
    folderName = folder.name;
  }

  // Scoped to the research: an id from elsewhere simply matches nothing rather
  // than being filed into this study's folder.
  const moved = await db
    .update(sample)
    .set({ folderId, updatedAt: new Date() })
    .where(and(eq(sample.projectId, researchId), inArray(sample.id, sampleIds)))
    .returning({ id: sample.id });

  await logAuditEvent({
    action: "UPDATE",
    resourceType: "SAMPLE",
    resourceId: researchId,
    organizationId: ctx.organizationId,
    metadata: {
      change: folderId ? "samples filed" : "samples unfiled",
      folder: folderName,
      research: ctx.researchName,
      count: moved.length,
    },
  });

  revalidatePath(`/${orgSlug}/samples`);
  return { success: true as const, moved: moved.length };
}
