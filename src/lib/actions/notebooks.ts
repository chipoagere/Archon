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
    const newNotebook = await createNotebookQuery({
      id: crypto.randomUUID(),
      title: validated.data.title,
      type: validated.data.type,
      projectId: validated.data.projectId,
      parentId: validated.data.parentId,
      createdBy: session.user.id,
      content: validated.data.type === "ENTRY" ? "" : null,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    revalidatePath(`/${data.orgSlug}/eln`, "page");
    return { success: true, data: newNotebook };
  } catch (error) {
    console.error("Failed to create notebook:", error);
    return { error: "Failed to create notebook" };
  }
}

export async function updateNotebookAction(id: string, data: { title?: string; content?: string; status?: "DRAFT" | "FINALIZED"; orgSlug: string }) {
  const session = await getSession();
  if (!session) {
    return { error: "Unauthorized" };
  }

  try {
    const updated = await updateNotebookQuery(id, {
        title: data.title,
        content: data.content,
        status: data.status,
    });
    revalidatePath(`/${data.orgSlug}/eln`, "page");
    return { success: true, data: updated };
  } catch (error) {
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
    revalidatePath(`/${orgSlug}/eln`, "page");
    return { success: true };
  } catch (error) {
    return { error: "Failed to delete notebook" };
  }
}