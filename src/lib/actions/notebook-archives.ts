"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/src/lib/db";
import { notebook, electronicSignature } from "@/src/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getSession } from "@/src/lib/auth/get-session";
import { tryResourceAccess } from "@/src/lib/auth/access";
import { decryptField } from "@/src/lib/crypto/field-encryption";
import { logAuditEvent } from "./audit";

/**
 * Read one archived entry for display.
 *
 * The archive is a reading room: this returns the finalized text and the
 * signature bound to it, and there is deliberately no counterpart that writes.
 * Opening a record is itself audited, because "who read this" is part of the
 * trail an inspector asks for.
 */
export async function getArchivedNotebookAction(id: string, orgSlug: string) {
  const access = await tryResourceAccess("notebook", id, orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  const nb = await db.query.notebook.findFirst({
    where: eq(notebook.id, id),
    with: {
      creator: { columns: { id: true, name: true, email: true } },
      project: { columns: { id: true, name: true } },
    },
  });

  if (!nb) return { error: "Notebook not found" };
  if (!nb.isArchived && nb.status !== "FINALIZED") {
    return { error: "This entry is not archived" };
  }

  const signatures = await db.query.electronicSignature.findMany({
    where: and(
      eq(electronicSignature.resourceType, "NOTEBOOK"),
      eq(electronicSignature.resourceId, id),
      eq(electronicSignature.organizationId, ctx.organizationId),
    ),
    orderBy: (s, { desc }) => desc(s.signedAt),
  });

  await logAuditEvent({
    action: "VIEW",
    resourceType: "NOTEBOOK_ARCHIVE",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { title: nb.title, readOnly: true },
  });

  return {
    success: true as const,
    data: {
      id: nb.id,
      title: nb.title,
      content: decryptField(nb.content ?? "") ?? "",
      status: nb.status,
      tags: (nb.tags as string[] | null) ?? [],
      createdAt: nb.createdAt,
      updatedAt: nb.updatedAt,
      finalizedAt: nb.finalizedAt,
      archivedAt: nb.archivedAt,
      currentVersion: nb.currentVersion,
      creatorName: nb.creator?.name ?? null,
      projectName: nb.project?.name ?? null,
      signatures: signatures.map((s) => ({
        id: s.id,
        signerName: s.signerName,
        signerEmail: s.signerEmail,
        signerRole: s.signerRole,
        meaning: s.meaning,
        statement: s.statement,
        reason: s.reason,
        contentHash: s.contentHash,
        signedAt: s.signedAt,
        invalidatedAt: s.invalidatedAt,
        invalidationReason: s.invalidationReason,
      })),
    },
  };
}

export async function archiveNotebookAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("notebook", id, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const [nb] = await db.select().from(notebook).where(eq(notebook.id, id)).limit(1);
    if (!nb) return { error: "Notebook not found" };
    if (nb.status !== "FINALIZED") return { error: "Only finalized notebooks can be archived" };

    await db.update(notebook).set({
      isArchived: true,
      archivedAt: new Date(),
      archivedBy: session.user.id,
      updatedAt: new Date(),
    }).where(eq(notebook.id, id));

    await logAuditEvent({
      action: "ARCHIVE_NOTEBOOK",
      resourceType: "NOTEBOOK_ARCHIVE",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}/eln`);
    revalidatePath(`/${orgSlug}/eln/archives`);
    return { success: true };
  } catch {
    return { error: "Failed to archive notebook" };
  }
}

export async function deleteArchivedNotebookAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  // Only admins/owners can permanently delete archived notebooks
  const { getOrganizationBySlug } = await import("@/src/lib/db/queries/organizations");
  const { getMember } = await import("@/src/lib/db/queries/members");
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found" };
  const member = await getMember(org.id, session.user.id);
  if (!member || (member.role !== "owner" && member.role !== "admin")) {
    return { error: "Only admins can permanently delete archived notebooks" };
  }

  try {
    const [nb] = await db.select().from(notebook).where(eq(notebook.id, id)).limit(1);
    if (!nb) return { error: "Notebook not found" };
    if (!nb.isArchived) return { error: "Notebook is not archived" };

    await db.delete(notebook).where(eq(notebook.id, id));

    await logAuditEvent({
      action: "DELETE",
      resourceType: "NOTEBOOK_ARCHIVE",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}/eln/archives`);
    return { success: true };
  } catch {
    return { error: "Failed to delete notebook" };
  }
}

export async function restoreNotebookAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("notebook", id, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await db.update(notebook).set({
      isArchived: false,
      archivedAt: null,
      archivedBy: null,
      updatedAt: new Date(),
    }).where(eq(notebook.id, id));

    await logAuditEvent({
      action: "RESTORE_NOTEBOOK",
      resourceType: "NOTEBOOK_ARCHIVE",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}/eln`);
    revalidatePath(`/${orgSlug}/eln/archives`);
    return { success: true };
  } catch {
    return { error: "Failed to restore notebook" };
  }
}
