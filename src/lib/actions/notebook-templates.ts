"use server";

import { revalidatePath } from "next/cache";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { notebook } from "@/src/lib/db/schema";
import { getSession } from "@/src/lib/auth/get-session";
import { tryOrgAccess, tryResourceAccess } from "@/src/lib/auth/access";
import { encryptField, decryptField } from "@/src/lib/crypto/field-encryption";
import {
  getLibraryTemplate,
  templateToEditorState,
  blankEditorState,
} from "@/src/lib/templates";
import { logAuditEvent } from "./audit";
import { recordNotebookVersion } from "@/src/lib/notebooks/versions";

/**
 * Where a new document's starting content comes from.
 *
 * `library` templates ship with Archon and are rendered from their declarative
 * definition at creation time. `organization` templates are notebooks the lab
 * itself marked as reusable.
 */
export type DocumentSource =
  | { kind: "blank" }
  | { kind: "library"; templateId: string }
  | { kind: "organization"; templateId: string };

/**
 * Create a notebook entry from a blank page or from a template.
 *
 * A single entry point for all three paths so that org scoping, audit logging
 * and the initial version snapshot cannot be forgotten by one of them.
 */
export async function createDocumentAction(data: {
  projectId: string;
  orgSlug: string;
  source: DocumentSource;
  title?: string;
  parentId?: string | null;
}) {
  const access = await tryResourceAccess("project", data.projectId, data.orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  let title = data.title?.trim() || "Untitled document";
  let content: string;
  let templateId: string | null = null;

  if (data.source.kind === "blank") {
    content = blankEditorState();
  } else if (data.source.kind === "library") {
    const template = getLibraryTemplate(data.source.templateId);
    if (!template) return { error: "Template not found in the library" };
    content = templateToEditorState(template);
    if (!data.title?.trim()) title = template.title;
  } else {
    const source = await db.query.notebook.findFirst({
      where: eq(notebook.id, data.source.templateId),
    });
    if (!source || !source.isTemplate) return { error: "Template not found" };

    // A template from another tenant must not be readable through this path.
    const sourceAccess = await tryResourceAccess("notebook", source.id, data.orgSlug);
    if (!sourceAccess.ok) return { error: "Template not found" };

    content = decryptField(source.content ?? "") ?? blankEditorState();
    templateId = source.id;
    if (!data.title?.trim()) title = source.title;
  }

  try {
    const id = crypto.randomUUID();
    const now = new Date();

    const [created] = await db
      .insert(notebook)
      .values({
        id,
        title,
        type: "ENTRY",
        projectId: data.projectId,
        parentId: data.parentId ?? null,
        status: "DRAFT",
        isTemplate: false,
        templateId,
        content: encryptField(content),
        createdBy: ctx.userId,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    // Version 1 is the document as created, so "what did this look like before
    // anyone edited it" is always answerable.
    try {
      await recordNotebookVersion({
        notebookId: id,
        userId: ctx.userId,
        content,
        title,
        label: data.source.kind === "blank" ? "Created" : "Created from template",
      });
    } catch (versionError) {
      console.error("Failed to record initial version:", versionError);
    }

    await logAuditEvent({
      action: data.source.kind === "blank" ? "CREATE" : "USE_TEMPLATE",
      resourceType: data.source.kind === "blank" ? "NOTEBOOK" : "NOTEBOOK_TEMPLATE",
      resourceId: data.source.kind === "blank" ? id : (templateId ?? (data.source as { templateId: string }).templateId),
      organizationId: ctx.organizationId,
      metadata: {
        notebookId: id,
        title,
        source: data.source.kind,
        templateId: data.source.kind === "blank" ? null : (data.source as { templateId: string }).templateId,
      },
    });

    revalidatePath(`/${data.orgSlug}/eln`, "page");
    return { success: true as const, data: { ...created, content } };
  } catch (error) {
    console.error("Failed to create document:", error);
    return { error: "Failed to create document" };
  }
}

/** Mark an existing entry as a reusable organization template. */
export async function saveAsTemplateAction(notebookId: string, orgSlug: string) {
  const access = await tryResourceAccess("notebook", notebookId, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await db
      .update(notebook)
      .set({ isTemplate: true, updatedAt: new Date() })
      .where(eq(notebook.id, notebookId));

    await logAuditEvent({
      action: "CREATE_TEMPLATE",
      resourceType: "NOTEBOOK_TEMPLATE",
      resourceId: notebookId,
      organizationId: access.ctx.organizationId,
      metadata: { source: "save_as_template" },
    });

    revalidatePath(`/${orgSlug}/eln`, "page");
    return { success: true as const };
  } catch {
    return { error: "Failed to save as template" };
  }
}

/** Stop offering an organization template in the gallery. */
export async function unmarkTemplateAction(notebookId: string, orgSlug: string) {
  const access = await tryResourceAccess("notebook", notebookId, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await db
      .update(notebook)
      .set({ isTemplate: false, updatedAt: new Date() })
      .where(eq(notebook.id, notebookId));

    await logAuditEvent({
      action: "DELETE_TEMPLATE",
      resourceType: "NOTEBOOK_TEMPLATE",
      resourceId: notebookId,
      organizationId: access.ctx.organizationId,
      metadata: { removedFromGallery: true },
    });

    revalidatePath(`/${orgSlug}/eln`, "page");
    return { success: true as const };
  } catch {
    return { error: "Failed to remove template" };
  }
}

/**
 * Kept for callers that create a standalone template document directly.
 */
export async function createTemplateAction(data: {
  title: string;
  projectId: string;
  content?: string;
  orgSlug: string;
}) {
  const access = await tryResourceAccess("project", data.projectId, data.orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const id = crypto.randomUUID();
    const [template] = await db
      .insert(notebook)
      .values({
        id,
        title: data.title,
        type: "ENTRY",
        projectId: data.projectId,
        status: "DRAFT",
        isTemplate: true,
        createdBy: access.ctx.userId,
        content: encryptField(data.content ?? blankEditorState()),
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();

    await logAuditEvent({
      action: "CREATE_TEMPLATE",
      resourceType: "NOTEBOOK_TEMPLATE",
      resourceId: id,
      organizationId: access.ctx.organizationId,
      metadata: { title: data.title },
    });

    revalidatePath(`/${data.orgSlug}/eln`, "page");
    return { success: true as const, data: template };
  } catch {
    return { error: "Failed to create template" };
  }
}

/** Templates the organization has saved, for the gallery's own-templates tab. */
export async function listOrgTemplatesAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const rows = await db.query.notebook.findMany({
    where: eq(notebook.isTemplate, true),
    columns: { id: true, title: true, projectId: true, updatedAt: true, createdBy: true },
    with: {
      project: { columns: { id: true, name: true, organizationId: true } },
      creator: { columns: { id: true, name: true } },
    },
  });

  const scoped = rows.filter((r) => r.project?.organizationId === access.ctx.organizationId);
  return { success: true as const, data: scoped };
}
