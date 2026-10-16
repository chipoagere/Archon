"use server";

import { revalidatePath } from "next/cache";
import { createDataSet, deleteDataSet, getDataSetById } from "@/src/lib/db/queries/datasets";
import { getSession } from "@/src/lib/auth/get-session";
import { AccessError, requireLabWide, tryResourceWrite, tryWriteAccess } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";

export async function createDataSetAction(data: {
  name: string;
  description?: string;
  fileName: string;
  originalName: string;
  mimeType: string;
  size: number;
  storagePath: string;
  category?: string;
  tags?: string[];
  projectId?: string;
  organizationId: string;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryWriteAccess(data.orgSlug);
  if (!access.ok) return { error: access.error };
  try {
    requireLabWide(access.ctx);
  } catch (error) {
    return { error: error instanceof AccessError ? error.message : "Forbidden" };
  }

  if (data.projectId) {
    const projectAccess = await tryResourceWrite("project", data.projectId, data.orgSlug);
    if (!projectAccess.ok) return { error: projectAccess.error };
  }

  try {
    const id = crypto.randomUUID();
    const created = await createDataSet({
      id,
      name: data.name,
      description: data.description,
      fileName: data.fileName,
      originalName: data.originalName,
      mimeType: data.mimeType,
      size: data.size,
      storagePath: data.storagePath,
      category: data.category,
      tags: data.tags ?? [],
      projectId: data.projectId,
      organizationId: access.ctx.organizationId,
      uploadedBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({
      action: "UPLOAD_DATASET",
      resourceType: "DATASET",
      resourceId: id,
      metadata: { name: data.name, size: data.size },
    });

    revalidatePath(`/${data.orgSlug}/research/datasets`);
    return { success: true, data: created };
  } catch {
    return { error: "Failed to create dataset" };
  }
}

export async function deleteDataSetAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("dataset", id, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await deleteDataSet(id);

    await logAuditEvent({
      action: "DELETE_DATASET",
      resourceType: "DATASET",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}/research/datasets`);
    return { success: true };
  } catch {
    return { error: "Failed to delete dataset" };
  }
}

export async function logDataSetDownloadAction(id: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  await logAuditEvent({
    action: "DOWNLOAD_DATASET",
    resourceType: "DATASET",
    resourceId: id,
  });

  return { success: true };
}
