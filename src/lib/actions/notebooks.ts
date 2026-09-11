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
import { tryResourceAccess, tryResearchAccess } from "@/src/lib/auth/access";
import { signRecordAction } from "./signatures";
import { logAuditEvent } from "./audit";
import { fireWebhookEvent } from "@/src/lib/webhooks/dispatch";
import { db } from "@/src/lib/db";
import { project as projectTable } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import { encryptField, decryptField } from "@/src/lib/crypto/field-encryption";
import { recordNotebookVersion } from "@/src/lib/notebooks/versions";

/**
 * Verify the caller may write to this notebook.
 *
 * Two distinct checks, in order:
 *   1. Tenancy — the notebook must belong to the organization in the URL.
 *      Possession of an id is not authorization.
 *   2. Immutability — a finalized or archived entry may only be modified by an
 *      administrator, and that override is recorded as its own audit action.
 */
async function requireNotebookWriteAccess(notebookId: string, orgSlug: string) {
  const access = await tryResourceAccess("notebook", notebookId, orgSlug);
  if (!access.ok) return { error: access.error };

  const nb = await getNotebookById(notebookId);
  if (!nb) return { error: "Notebook not found" as const };

  const isImmutable = nb.isArchived || nb.status === "FINALIZED";
  if (!isImmutable) return { ok: true as const, notebook: nb, ctx: access.ctx };

  if (access.ctx.role !== "owner" && access.ctx.role !== "admin") {
    return { error: "Only admins can edit finalized or archived notebooks" as const };
  }

  return { ok: true as const, notebook: nb, ctx: access.ctx, adminOverride: true };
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

  const research = await tryResearchAccess(data.orgSlug, data.projectId);
  if (!research.ok) return { error: research.error };
  if (research.ctx.isArchived) {
    return { error: `"${research.ctx.researchName}" is archived. Reopen it to record new work.` };
  }
  if (!research.ctx.canContribute) {
    return { error: "You have read-only access to this research." };
  }

  if (data.parentId) {
    const parentAccess = await tryResourceAccess("notebook", data.parentId, data.orgSlug);
    if (!parentAccess.ok) return { error: parentAccess.error };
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
  const guard = await requireNotebookWriteAccess(id, data.orgSlug);
  if ("error" in guard) return { error: guard.error };
  const { ctx } = guard;

  // Finalization is a signed act — it must go through finalizeNotebookAction so
  // that an electronic signature is captured. Allowing it here would let a
  // record become immutable with no attributable signatory.
  if (data.status === "FINALIZED") {
    return { error: "Use the finalize action so that an electronic signature is recorded." };
  }

  // Reopening a finalized record is an administrator override and is audited as
  // its own event, never as a routine update.
  if (data.status === "DRAFT" && guard.notebook.status === "FINALIZED") {
    if (ctx.role !== "owner" && ctx.role !== "admin") {
      return { error: "Only an owner or administrator may reopen a finalized entry." };
    }
  }

  try {
    const updatePayload: Record<string, unknown> = {};
    if (data.title !== undefined) updatePayload.title = data.title;
    if (data.content !== undefined) updatePayload.content = encryptField(data.content);
    if (data.status !== undefined) updatePayload.status = data.status;

    if (data.status === "DRAFT") {
      updatePayload.isArchived = false;
      updatePayload.archivedAt = null;
      updatePayload.archivedBy = null;
      updatePayload.finalizedAt = null;
      updatePayload.finalizedBy = null;
    }

    const updated = await updateNotebookQuery(id, updatePayload as any);

    // Snapshot the saved text so the entry has a recoverable history. Identical
    // consecutive saves are discarded inside recordNotebookVersion, and a
    // failure here must not lose the user's work — the save already succeeded.
    if (data.content !== undefined) {
      try {
        await recordNotebookVersion({
          notebookId: id,
          userId: ctx.userId,
          content: data.content,
          title: data.title ?? updated.title,
          label: guard.adminOverride ? "Saved (admin override)" : "Saved",
        });
      } catch (versionError) {
        console.error("Failed to record notebook version:", versionError);
      }
    }

    await logAuditEvent({
      action: guard.adminOverride ? "ADMIN_OVERRIDE_IMMUTABLE" : "UPDATE",
      resourceType: "NOTEBOOK",
      resourceId: id,
      organizationId: ctx.organizationId,
      metadata: {
        title: data.title,
        status: data.status,
        adminOverride: guard.adminOverride ?? false,
        reopened: data.status === "DRAFT" && guard.notebook.status === "FINALIZED",
        previousStatus: guard.notebook.status,
        editedBy: ctx.userId,
      },
    });

    revalidatePath(`/${data.orgSlug}/eln`, "page");
    revalidatePath(`/${data.orgSlug}/eln/archives`, "page");
    return { success: true, data: updated };
  } catch (error) {
    console.error("Failed to update notebook:", error);
    return { error: "Failed to update notebook" };
  }
}

/**
 * Finalize a notebook entry against an electronic signature.
 *
 * Finalization makes a record immutable and is the moment the laboratory
 * asserts it is complete and accurate. 21 CFR Part 11 §11.50 requires that
 * assertion to carry an attributable signature with a stated meaning, and
 * §11.70 requires the signature to be bound to the content so later alteration
 * is detectable. Both happen here, in one operation: if the signature fails,
 * nothing is finalized.
 */
export async function finalizeNotebookAction(data: {
  id: string;
  orgSlug: string;
  content?: string;
  password: string;
  meaning?: "AUTHORSHIP" | "REVIEW" | "APPROVAL" | "VERIFICATION" | "RESPONSIBILITY" | "WITNESS";
  reason?: string;
}) {
  const guard = await requireNotebookWriteAccess(data.id, data.orgSlug);
  if ("error" in guard) return { error: guard.error };
  const { ctx, notebook: nb } = guard;

  if (nb.status === "FINALIZED") {
    return { error: "This entry is already finalized." };
  }

  // Persist any unsaved edits first, so the signature binds to what the signer
  // is actually looking at rather than to a stale stored version.
  const contentToSign = data.content ?? decryptField(nb.content ?? "") ?? "";
  if (data.content !== undefined) {
    await updateNotebookQuery(data.id, { content: encryptField(data.content) } as any);
  }

  // The digest covers title and body — the substance of the record.
  const signedPayload = JSON.stringify({ title: nb.title, content: contentToSign });

  const signature = await signRecordAction({
    orgSlug: data.orgSlug,
    resourceKind: "notebook",
    resourceType: "NOTEBOOK",
    resourceId: data.id,
    content: signedPayload,
    meaning: data.meaning ?? "AUTHORSHIP",
    password: data.password,
    reason: data.reason,
  });

  if ("error" in signature) {
    // Signature refused — the record stays in draft.
    return { error: signature.error };
  }

  // The signed text becomes a permanent point in the history, marked as the
  // version the signature was taken against.
  try {
    await recordNotebookVersion({
      notebookId: data.id,
      userId: ctx.userId,
      content: contentToSign,
      title: nb.title,
      label: "Finalized",
    });
  } catch (versionError) {
    console.error("Failed to record finalized version:", versionError);
  }

  const now = new Date();
  const updated = await updateNotebookQuery(data.id, {
    status: "FINALIZED",
    isArchived: true,
    archivedAt: now,
    archivedBy: ctx.userId,
    finalizedAt: now,
    finalizedBy: ctx.userId,
  } as any);

  await logAuditEvent({
    action: "FINALIZE_NOTEBOOK",
    resourceType: "NOTEBOOK",
    resourceId: data.id,
    organizationId: ctx.organizationId,
    metadata: {
      title: nb.title,
      meaning: data.meaning ?? "AUTHORSHIP",
      signatureId: signature.signature?.id,
      contentHash: signature.signature?.contentHash,
    },
  });

  await fireWebhookEvent(ctx.organizationId, "notebook.finalized", {
    notebookId: data.id,
    title: nb.title,
    projectId: nb.projectId,
    signedBy: ctx.userName,
  });

  revalidatePath(`/${data.orgSlug}/eln`, "page");
  revalidatePath(`/${data.orgSlug}/eln/archives`, "page");

  return { success: true, data: updated, signature: signature.signature };
}

export async function moveNotebookAction(id: string, parentId: string | null, orgSlug: string) {
  const guard = await requireNotebookWriteAccess(id, orgSlug);
  if ("error" in guard) return { error: guard.error };

  if (parentId) {
    const parentAccess = await tryResourceAccess("notebook", parentId, orgSlug);
    if (!parentAccess.ok) return { error: parentAccess.error };
  }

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
  const guard = await requireNotebookWriteAccess(id, orgSlug);
  if ("error" in guard) return { error: guard.error };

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

  const access = await tryResourceAccess("notebook", notebookId, orgSlug);
  if (!access.ok) return { error: access.error };

  await logAuditEvent({
    action: "CREATE",
    resourceType: "ATTACHMENT",
    resourceId: notebookId,
    metadata: { filename: file.name, notebookId, uploadedBy: session.user.id }
  });

  revalidatePath(`/${orgSlug}/eln`, "page");
  return { success: true };
}
