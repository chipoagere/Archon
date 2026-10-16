"use server";

import { revalidatePath } from "next/cache";
import { createProject as createProjectQuery, deleteProject as deleteProjectQuery, getProjectById } from "@/src/lib/db/queries/projects";
import { createProjectSchema } from "@/src/lib/validations/project";
import { getSession } from "@/src/lib/auth/get-session";
import { getMember } from "@/src/lib/db/queries/members";
import { checkRecordingForOrg } from "@/src/lib/auth/access";
import { db } from "@/src/lib/db";
import { project } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import { logAuditEvent } from "./audit";

export async function createProjectAction(data: {
  name: string;
  description?: string;
  color?: string;
  status?: "Active" | "Archived" | "Completed";
  isStarred?: boolean;
  organizationId: string;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const member = await getMember(data.organizationId, session.user.id);
  if (!member) return { error: "Not a member of this organization" };

  const licensed = await checkRecordingForOrg(data.organizationId);
  if (!licensed.ok) return { error: licensed.error };

  const validated = createProjectSchema.safeParse({
    name: data.name,
    description: data.description,
    color: data.color,
    status: data.status,
    isStarred: data.isStarred,
    organizationId: data.organizationId,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    const projectId = crypto.randomUUID();
    await createProjectQuery({
      id: projectId,
      name: validated.data.name,
      description: validated.data.description,
      color: validated.data.color || "#3b82f6",
      status: validated.data.status as "Active" | "Archived" | "Completed",
      isStarred: validated.data.isStarred,
      organizationId: validated.data.organizationId,
      createdBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({ action: "CREATE", resourceType: "PROJECT", resourceId: projectId, metadata: { name: validated.data.name } });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to create project:", error);
    return { error: "Failed to create project" };
  }
}

export async function toggleProjectStarAction(projectId: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    const existing = await getProjectById(projectId);
    if (!existing) return { error: "Project not found" };

    const member = await getMember(existing.organizationId, session.user.id);
    if (!member) return { error: "Not a member of this organization" };

    const licensed = await checkRecordingForOrg(existing.organizationId);
    if (!licensed.ok) return { error: licensed.error };

    const newStarredState = !existing.isStarred;
    await db.update(project).set({ isStarred: newStarredState, updatedAt: new Date() }).where(eq(project.id, projectId));

    await logAuditEvent({ action: "UPDATE", resourceType: "PROJECT", resourceId: projectId, metadata: { field: "isStarred", value: newStarredState } });

    revalidatePath(`/${orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    return { error: "Failed to update project" };
  }
}

export async function updateProjectAction(id: string, data: { name?: string; description?: string; color?: string; orgSlug: string }) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const existing = await getProjectById(id);
  if (!existing) return { error: "Project not found" };

  const member = await getMember(existing.organizationId, session.user.id);
  if (!member) return { error: "Not a member of this organization" };

  const licensed = await checkRecordingForOrg(existing.organizationId);
  if (!licensed.ok) return { error: licensed.error };

  try {
    await db.update(project).set({ name: data.name, description: data.description, color: data.color, updatedAt: new Date() }).where(eq(project.id, id));

    await logAuditEvent({ action: "UPDATE", resourceType: "PROJECT", resourceId: id, metadata: data });

    revalidatePath(`/${data.orgSlug}`, "layout");
    revalidatePath(`/${data.orgSlug}/eln`, "page");
    return { success: true };
  } catch (error) {
    return { error: "Failed to update project" };
  }
}

export async function deleteProjectAction(projectId: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const existing = await getProjectById(projectId);
  if (!existing) return { error: "Project not found" };

  const member = await getMember(existing.organizationId, session.user.id);
  if (!member || (member.role !== "owner" && member.role !== "admin")) {
    return { error: "Only admins and owners can delete projects" };
  }

  const licensed = await checkRecordingForOrg(existing.organizationId);
  if (!licensed.ok) return { error: licensed.error };

  try {
    await deleteProjectQuery(projectId);
    await logAuditEvent({ action: "DELETE", resourceType: "PROJECT", resourceId: projectId });
    revalidatePath(`/${orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    return { error: "Failed to delete project" };
  }
}
