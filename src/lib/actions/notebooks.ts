"use server";

import { revalidatePath } from "next/cache";
import {
  createNotebook as createNotebookQuery,
  deleteNotebook as deleteNotebookQuery,
  updateNotebook as updateNotebookQuery,
  getNotebookById
} from "@/src/lib/db/queries/notebooks";
import { createNotebookSchema } from "@/src/lib/validations/notebook";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getMember } from "@/src/lib/db/queries/members";
import { logAuditEvent } from "./audit";
import { fireWebhookEvent } from "./webhooks";
import { db } from "@/src/lib/db";
import { project as projectTable } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import { encryptField, decryptField } from "@/src/lib/crypto/field-encryption";

async function requireAdminForImmutable(notebookId: string, orgSlug: string) {
  const nb = await getNotebookById(notebookId);
  if (!nb) return { error: "Notebook not found" as const };

  const isImmutable = nb.isArchived || nb.status === "FINALIZED";
  if (!isImmutable) return { ok: true as const, notebook: nb };

  // Immutable — require admin
  const session = await getSession();
  if (!session) return { error: "Unauthorized" as const };

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found" as const };

  const member = await getMember(org.id, session.user.id);
  if (!member || (member.role !== "owner" && member.role !== "admin")) {
    return { error: "Only admins can edit finalized or archived notebooks" as const };
  }

  return { ok: true as const, notebook: nb, adminOverride: true };
}

export async function createNotebookAction(data: {
  title: string;
  type: "FOLDER" | "ENTRY";
  projectId: string;
  parentId?: string | null;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) {
    return { error: "Unauthorized" };
  }

  const validated = createNotebookSchema.safeParse({
    title: data.title,
    type: data.type,
    projectId: data.projectId,
    parentId: data.parentId,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    const notebookId = crypto.randomUUID();
    const newNotebook = await createNotebookQuery({
      id: notebookId,
      title: validated.data.title,
      type: validated.data.type,
      projectId: validated.data.projectId,
      parentId: validated.data.parentId,
      createdBy: session.user.id,
      content: validated.data.type === "ENTRY" ? encryptField("") : null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({
      action: "CREATE",
      resourceType: "NOTEBOOK",
      resourceId: notebookId,
      metadata: { title: validated.data.title, type: validated.data.type }
    });

    const proj = await db.query.project.findFirst({ where: eq(projectTable.id, validated.data.projectId) });
    if (proj) {
      await fireWebhookEvent(proj.organizationId, "notebook.created", {
        notebookId,
        title: validated.data.title,
        type: validated.data.type,
        projectId: validated.data.projectId,
      });
    }

    revalidatePath(`/${data.orgSlug}/eln`, "page");
    return { success: true, data: newNotebook };
  } catch (error) {
    console.error("Failed to create notebook:", error);
    return { error: "Failed to create notebook" };
  }
}

export async function updateNotebookAction(
  id: string,
  data: { title?: string; content?: string; status?: "DRAFT" | "FINALIZED"; orgSlug: string }
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  // Check immutability guard
  const guard = await requireAdminForImmutable(id, data.orgSlug);
  if ("error" in guard) return { error: guard.error };

  try {
    const updatePayload: Record<string, unknown> = {};
    if (data.title !== undefined) updatePayload.title = data.title;
    if (data.content !== undefined) updatePayload.content = encryptField(data.content);
    if (data.status !== undefined) updatePayload.status = data.status;

    // If finalizing, also archive immediately
    if (data.status === "FINALIZED") {
      updatePayload.isArchived = true;
      updatePayload.archivedAt = new Date();
      updatePayload.archivedBy = session.user.id;
      updatePayload.finalizedAt = new Date();
      updatePayload.finalizedBy = session.user.id;
    }

    // If unlocking (DRAFT), un-archive too
    if (data.status === "DRAFT") {
      updatePayload.isArchived = false;
      updatePayload.archivedAt = null;
      updatePayload.archivedBy = null;
      updatePayload.finalizedAt = null;
      updatePayload.finalizedBy = null;
    }

    const updated = await updateNotebookQuery(id, updatePayload as any);

    // Audit: log admin override if this was an immutable notebook
    const auditAction = guard.adminOverride ? "ADMIN_EDIT_IMMUTABLE" : "UPDATE";
    await logAuditEvent({
      action: auditAction as "UPDATE",
      resourceType: "NOTEBOOK",
      resourceId: id,
      metadata: {
        title: data.title,
        status: data.status,
        adminOverride: guard.adminOverride ?? false,
        editedBy: session.user.id,
      }
    });

    if (data.status === "FINALIZED") {
      const nb = guard.notebook;
      const proj = nb.projectId ? await db.query.project.findFirst({ where: eq(projectTable.id, nb.projectId) }) : null;
      if (proj) {
        await fireWebhookEvent(proj.organizationId, "notebook.finalized", {
          notebookId: id,
          title: nb.title,
          projectId: nb.projectId,
        });
      }
    }

    revalidatePath(`/${data.orgSlug}/eln`, "page");
    revalidatePath(`/${data.orgSlug}/eln/archives`, "page");
    return { success: true, data: updated };
  } catch (error) {
    console.error("Failed to update notebook:", error);
    return { error: "Failed to update notebook" };
  }
}

export async function moveNotebookAction(id: string, parentId: string | null, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    if (parentId) {
        const parent = await getNotebookById(parentId);
        if (!parent || parent.type !== "FOLDER") {
            return { error: "Target must be a folder" };
        }
    }

    await updateNotebookQuery(id, { parentId, updatedAt: new Date() });

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "NOTEBOOK",
      resourceId: id,
      metadata: { field: "parentId", value: parentId }
    });

    revalidatePath(`/${orgSlug}/eln`, "page");
    return { success: true };
  } catch (error) {
    return { error: "Failed to move notebook" };
  }
}

export async function deleteNotebookAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) {
    return { error: "Unauthorized" };
  }

  try {
    await deleteNotebookQuery(id);

    await logAuditEvent({
      action: "DELETE",
      resourceType: "NOTEBOOK",
      resourceId: id
    });

    revalidatePath(`/${orgSlug}/eln`, "page");
    return { success: true };
  } catch (error) {
    return { error: "Failed to delete notebook" };
  }
}

export async function addNotebookAttachmentAction(
  notebookId: string,
  orgSlug: string,
  file: { name: string; url: string; size: number; mimeType: string }
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  await logAuditEvent({
    action: "CREATE",
    resourceType: "ATTACHMENT",
    resourceId: notebookId,
    metadata: { filename: file.name, notebookId, uploadedBy: session.user.id }
  });

  revalidatePath(`/${orgSlug}/eln`, "page");
  return { success: true };
}
