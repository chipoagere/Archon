"use server";

import { revalidatePath } from "next/cache";
import {
  createSop as createSopQuery,
  updateSop as updateSopQuery,
  deleteSop as deleteSopQuery,
} from "@/src/lib/db/queries/sops";
import { createSopSchema, updateSopSchema } from "@/src/lib/validations/sop";
import { getSession } from "@/src/lib/auth/get-session";
import { logAuditEvent } from "./audit";

export async function createSopAction(data: {
  title: string;
  description?: string;
  category?: string;
  version?: string;
  organizationId: string;
  fileUrl?: string;
  fileName?: string;
  fileMimeType?: string;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const validated = createSopSchema.safeParse({
    title: data.title,
    description: data.description,
    category: data.category,
    version: data.version,
    organizationId: data.organizationId,
    fileUrl: data.fileUrl,
    fileName: data.fileName,
    fileMimeType: data.fileMimeType,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    const sopId = crypto.randomUUID();
    const newSop = await createSopQuery({
      id: sopId,
      ...validated.data,
      createdBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({
      action: "CREATE",
      resourceType: "SOP",
      resourceId: sopId,
      metadata: { title: validated.data.title },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true, data: newSop };
  } catch (error) {
    console.error("Failed to create SOP:", error);
    return { error: "Failed to create SOP" };
  }
}

export async function updateSopAction(
  id: string,
  data: {
    title?: string;
    description?: string | null;
    category?: string | null;
    version?: string;
    fileUrl?: string;
    fileName?: string;
    fileMimeType?: string;
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const validated = updateSopSchema.safeParse({
    title: data.title,
    description: data.description,
    category: data.category,
    version: data.version,
    fileUrl: data.fileUrl,
    fileName: data.fileName,
    fileMimeType: data.fileMimeType,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    await updateSopQuery(id, validated.data);

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "SOP",
      resourceId: id,
      metadata: { title: data.title },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to update SOP:", error);
    return { error: "Failed to update SOP" };
  }
}

export async function deleteSopAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    await deleteSopQuery(id);

    await logAuditEvent({
      action: "DELETE",
      resourceType: "SOP",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to delete SOP:", error);
    return { error: "Failed to delete SOP" };
  }
}
