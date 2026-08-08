/**
 * Notebook version snapshots.
 *
 * SECURITY: this deliberately does NOT live in a `"use server"` module.
 *
 * `recordNotebookVersion` takes both the `notebookId` to write into and the
 * `userId` to attribute the snapshot to. Exported from a `"use server"` file it
 * was a callable RPC endpoint with no guard, which meant anyone could append a
 * snapshot to any laboratory's document history *and choose whose name went on
 * it*. In a product whose value is that the record can be trusted at audit,
 * forgeable authorship is the worst possible bug.
 *
 * It is only ever called from actions that have already authorised the caller
 * against the notebook, so it belongs in a plain module that is unreachable
 * from the network.
 */

import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { notebook, notebookVersion } from "@/src/lib/db/schema";
import { encryptField, decryptField } from "@/src/lib/crypto/field-encryption";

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
