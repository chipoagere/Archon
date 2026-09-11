"use server";

import { revalidatePath } from "next/cache";
import {
  createSop as createSopQuery,
  updateSop as updateSopQuery,
  deleteSop as deleteSopQuery,
  updateSopCompletion,
  createSopCompletion,
} from "@/src/lib/db/queries/sops";
import { getSession } from "@/src/lib/auth/get-session";
import { tryOrgAccess, tryResourceAccess, requireLabWide, AccessError } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";
import type { SopStep, SopStepCompletion } from "@/src/types";
import { db } from "@/src/lib/db";
import { sopCompletion } from "@/src/lib/db/schema";
import { and, eq } from "drizzle-orm";
import { encryptJson, decryptJson } from "@/src/lib/crypto/field-encryption";

export async function createSopAction(data: {
  title: string;
  description?: string;
  category?: string;
  version?: string;
  organizationId: string;
  sopType?: "file" | "steps";
  steps?: SopStep[];
  fileUrl?: string;
  fileName?: string;
  fileMimeType?: string;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryOrgAccess(data.orgSlug);
  if (!access.ok) return { error: access.error };
  try {
    requireLabWide(access.ctx);
  } catch (error) {
    return { error: error instanceof AccessError ? error.message : "Forbidden" };
  }

  try {
    const sopId = crypto.randomUUID();
    const newSop = await createSopQuery({
      id: sopId,
      title: data.title,
      description: data.description,
      category: data.category,
      version: data.version ?? "v1.0",
      organizationId: access.ctx.organizationId,
      sopType: data.sopType ?? "file",
      steps: data.steps ?? [],
      fileUrl: data.fileUrl,
      fileName: data.fileName,
      fileMimeType: data.fileMimeType,
      createdBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({
      action: "CREATE",
      resourceType: "SOP",
      resourceId: sopId,
      metadata: { title: data.title, sopType: data.sopType },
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
    sopType?: "file" | "steps";
    steps?: SopStep[];
    fileUrl?: string;
    fileName?: string;
    fileMimeType?: string;
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("sop", id, data.orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await updateSopQuery(id, {
      title: data.title,
      description: data.description ?? undefined,
      category: data.category ?? undefined,
      version: data.version,
      sopType: data.sopType,
      steps: data.steps,
      fileUrl: data.fileUrl,
      fileName: data.fileName,
      fileMimeType: data.fileMimeType,
    });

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

  const access = await tryResourceAccess("sop", id, orgSlug);
  if (!access.ok) return { error: access.error };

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

/** Update a SOP completion record directly (used by the compliance panel) */
export async function updateSopCompletionAction(
  completionId: string,
  data: {
    stepData: Record<string, SopStepCompletion>;
    status: "pending" | "completed";
    completedAt: Date | null;
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { success: false as const, error: "Unauthorized" };

  const access = await tryResourceAccess("sopCompletion", completionId, data.orgSlug);
  if (!access.ok) return { success: false as const, error: access.error };

  try {
    const updated = await updateSopCompletion(completionId, {
      stepData: data.stepData,
      status: data.status,
      completedAt: data.completedAt ?? undefined,
    });

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "SOP",
      resourceId: completionId,
      metadata: { status: data.status, completedBy: session.user.id },
    });

    return { success: true as const, data: updated };
  } catch (error) {
    console.error("Failed to update SOP completion:", error);
    return { success: false as const, error: "Failed to update SOP completion" };
  }
}

/** Toggle a single SOP step as checked/unchecked for the current user */
export async function toggleSopStepAction(
  completionId: string,
  stepId: string,
  checked: boolean,
  orgSlug: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("sopCompletion", completionId, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const [existing] = await db
      .select()
      .from(sopCompletion)
      .where(eq(sopCompletion.id, completionId))
      .limit(1);

    if (!existing) return { error: "SOP completion record not found" };

    const stepData: Record<string, SopStepCompletion> = {
      ...(existing.stepData as Record<string, SopStepCompletion>),
      [stepId]: {
        stepId,
        checked,
        checkedAt: checked ? new Date().toISOString() : undefined,
      },
    };

    // Check if all steps completed
    const sop = await db.query.sop.findFirst({ where: (s, { eq }) => eq(s.id, existing.sopId) });
    const steps = (sop?.steps ?? []) as SopStep[];
    const allChecked = steps.every((s) => stepData[s.id]?.checked);

    await updateSopCompletion(completionId, {
      stepData,
      status: allChecked ? "completed" : "pending",
      completedAt: allChecked ? new Date() : undefined,
    });

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "SOP",
      resourceId: existing.sopId,
      metadata: { stepId, checked, completionId, completedBy: session.user.id },
    });

    revalidatePath(`/${orgSlug}`, "layout");
    return { success: true, allCompleted: allChecked };
  } catch (error) {
    console.error("Failed to toggle SOP step:", error);
    return { error: "Failed to update SOP step" };
  }
}
