"use server";

import { revalidatePath } from "next/cache";
import { db } from "@/src/lib/db";
import { notebook } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import { getSession } from "@/src/lib/auth/get-session";
import { logAuditEvent } from "./audit";

export async function createTemplateAction(data: {
  title: string;
  projectId: string;
  content?: string;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    const id = crypto.randomUUID();
    const [template] = await db.insert(notebook).values({
      id,
      title: data.title,
      type: "ENTRY",
      projectId: data.projectId,
      status: "DRAFT",
      isTemplate: true,
      createdBy: session.user.id,
      content: data.content ?? "",
      createdAt: new Date(),
      updatedAt: new Date(),
    }).returning();

    await logAuditEvent({
      action: "CREATE_TEMPLATE",
      resourceType: "NOTEBOOK_TEMPLATE",
      resourceId: id,
      metadata: { title: data.title },
    });

    revalidatePath(`/${data.orgSlug}/eln/templates`);
    return { success: true, data: template };
  } catch {
    return { error: "Failed to create template" };
  }
}

export async function saveAsTemplateAction(notebookId: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    await db.update(notebook).set({ isTemplate: true, updatedAt: new Date() }).where(eq(notebook.id, notebookId));

    await logAuditEvent({
      action: "CREATE_TEMPLATE",
      resourceType: "NOTEBOOK_TEMPLATE",
      resourceId: notebookId,
      metadata: { source: "save_as_template" },
    });

    revalidatePath(`/${orgSlug}/eln/templates`);
    return { success: true };
  } catch {
    return { error: "Failed to save as template" };
  }
}

export async function applyTemplateAction(templateId: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    const [template] = await db.select().from(notebook).where(eq(notebook.id, templateId)).limit(1);
    if (!template) return { error: "Template not found" };

    const newId = crypto.randomUUID();
    const [newNotebook] = await db.insert(notebook).values({
      id: newId,
      title: `${template.title} (copy)`,
      type: "ENTRY",
      projectId: template.projectId,
      status: "DRAFT",
      isTemplate: false,
      templateId: templateId,
      content: template.content ?? "",
      tags: template.tags,
      createdBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    }).returning();

    await logAuditEvent({
      action: "USE_TEMPLATE",
      resourceType: "NOTEBOOK_TEMPLATE",
      resourceId: templateId,
      metadata: { newNotebookId: newId },
    });

    revalidatePath(`/${orgSlug}/eln`);
    return { success: true, data: newNotebook };
  } catch {
    return { error: "Failed to create notebook from template" };
  }
}

export async function deleteTemplateAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    await db.delete(notebook).where(eq(notebook.id, id));

    await logAuditEvent({
      action: "DELETE_TEMPLATE",
      resourceType: "NOTEBOOK_TEMPLATE",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}/eln/templates`);
    return { success: true };
  } catch {
    return { error: "Failed to delete template" };
  }
}
