"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/src/lib/db";
import { notebook } from "@/src/lib/db/schema";
import { eq, and } from "drizzle-orm";
import { getSession } from "@/src/lib/auth/get-session";
import { logAuditEvent } from "./audit";

export async function archiveNotebookAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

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
