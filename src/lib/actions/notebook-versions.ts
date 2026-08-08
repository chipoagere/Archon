"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { notebook, notebookVersion } from "@/src/lib/db/schema";
import { tryResourceAccess } from "@/src/lib/auth/access";
import { getNotebookById, updateNotebook } from "@/src/lib/db/queries/notebooks";
import {
  getNotebookVersion,
  getNotebookVersions,
  getLatestVersionNumber,
} from "@/src/lib/db/queries/notebook-versions";
import { encryptField, decryptField } from "@/src/lib/crypto/field-encryption";
import { logAuditEvent } from "./audit";

/**
 * Document version history.
 *
 * A snapshot is written on every save, on finalization, and before a restore.
 * Versions are append-only and are never edited or removed: the point of the
 * history is that it can be trusted at audit, which it cannot be if a later
 * author can quietly rewrite it. Restoring an old version therefore adds a new
 * version rather than rolling the chain back.
 *
 * Bodies are stored through the same field encryption as the live notebook, so
 * a database dump leaks no more from the history than from the current text.
 */

/**
 * Record a snapshot. Called from within other actions, after the write that
 * produced the content has succeeded.
 *
 * Returns the version number written, or null when nothing was recorded —
 * either because there is no content or because it is byte-identical to the
 * previous snapshot. Skipping identical snapshots keeps the history readable;
 * an autosave that changed nothing is noise, not history.
 */
export async function recordNotebookVersion(params: {
  notebookId: string;
  userId: string;
  /** Plaintext editor state. Encrypted here before storage. */
  content: string;
  title: string;
  label: string;
}): Promise<number | null> {
  const { notebookId, userId, content, title, label } = params;

  if (!content || content.trim() === "") return null;

  const previous = await db.query.notebookVersion.findFirst({
    where: eq(notebookVersion.notebookId, notebookId),
    orderBy: (v, { desc }) => desc(v.versionNumber),
  });

  if (previous) {
    const previousContent = decryptField(previous.content) ?? "";
    if (previousContent === content && previous.title === title) return null;
  }

  const versionNumber = (previous?.versionNumber ?? 0) + 1;

  // `content` is non-empty by the guard above, so encryptField never returns
  // null here; the fallback keeps the non-null column honest either way.
  await db.insert(notebookVersion).values({
    id: crypto.randomUUID(),
    notebookId,
    content: encryptField(content) ?? content,
    versionNumber,
    title,
    label,
    createdBy: userId,
    createdAt: new Date(),
  });

  await db
    .update(notebook)
    .set({ currentVersion: versionNumber })
    .where(eq(notebook.id, notebookId));

  return versionNumber;
}

/** History list for the sidebar. Metadata only — no document bodies. */
export async function listNotebookVersionsAction(notebookId: string, orgSlug: string) {
  const access = await tryResourceAccess("notebook", notebookId, orgSlug);
  if (!access.ok) return { error: access.error };

  const versions = await getNotebookVersions(notebookId);
  return { success: true as const, data: versions };
}

/** One version's content, for preview or comparison. */
export async function getNotebookVersionAction(
  notebookId: string,
  versionId: string,
  orgSlug: string,
) {
  const access = await tryResourceAccess("notebook", notebookId, orgSlug);
  if (!access.ok) return { error: access.error };

  const version = await getNotebookVersion(notebookId, versionId);
  if (!version) return { error: "Version not found" };

  await logAuditEvent({
    action: "VIEW",
    resourceType: "NOTEBOOK_VERSION",
    resourceId: versionId,
    organizationId: access.ctx.organizationId,
    metadata: { notebookId, versionNumber: version.versionNumber },
  });

  return {
    success: true as const,
    data: { ...version, content: decryptField(version.content) ?? "" },
  };
}

/**
 * Restore a previous version as the current document.
 *
 * The current text is snapshotted first, so restoring is itself undoable, and
 * the restore is then written as a further version. A finalized entry is not
 * restorable — that record has been signed, and rewriting its body would
 * invalidate the signature bound to it.
 */
export async function restoreNotebookVersionAction(
  notebookId: string,
  versionId: string,
  orgSlug: string,
) {
  const access = await tryResourceAccess("notebook", notebookId, orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const nb = await getNotebookById(notebookId);
  if (!nb) return { error: "Notebook not found" };

  if (nb.status === "FINALIZED" || nb.isArchived) {
    return {
      error:
        "This entry is finalized. Its content is bound to an electronic signature and cannot be restored to an earlier version.",
    };
  }

  const version = await getNotebookVersion(notebookId, versionId);
  if (!version) return { error: "Version not found" };

  const restoredContent = decryptField(version.content) ?? "";
  const restoredTitle = version.title ?? nb.title;

  // Snapshot what is about to be overwritten, so the restore can be undone.
  await recordNotebookVersion({
    notebookId,
    userId: ctx.userId,
    content: decryptField(nb.content ?? "") ?? "",
    title: nb.title,
    label: "Before restore",
  });

  await updateNotebook(notebookId, {
    content: encryptField(restoredContent),
    title: restoredTitle,
  } as never);

  const newVersionNumber = await recordNotebookVersion({
    notebookId,
    userId: ctx.userId,
    content: restoredContent,
    title: restoredTitle,
    label: `Restored from v${version.versionNumber}`,
  });

  await logAuditEvent({
    action: "RESTORE_VERSION",
    resourceType: "NOTEBOOK",
    resourceId: notebookId,
    organizationId: ctx.organizationId,
    metadata: {
      restoredFromVersion: version.versionNumber,
      restoredFromVersionId: versionId,
      newVersion: newVersionNumber ?? (await getLatestVersionNumber(notebookId)),
      title: restoredTitle,
    },
  });

  revalidatePath(`/${orgSlug}/eln`, "page");

  return {
    success: true as const,
    data: { content: restoredContent, title: restoredTitle },
  };
}
