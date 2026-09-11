"use server";

import { revalidatePath } from "next/cache";
import {
  createProtocolExecution as createExecutionQuery,
  updateProtocolExecution as updateExecutionQuery,
  getProtocolExecution,
} from "@/src/lib/db/queries/protocol-executions";
import { getProtocolTemplate } from "@/src/lib/db/queries/protocol-templates";
import {
  startProtocolExecutionSchema,
  updateProtocolStepSchema,
} from "@/src/lib/validations/protocol";
import { getSession } from "@/src/lib/auth/get-session";
import { tryResearchAccess, tryResourceAccess } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";
import { fireWebhookEvent } from "@/src/lib/webhooks/dispatch";
import { db } from "@/src/lib/db";
import { project as projectTable } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import type { ProtocolStep, StepExecutionData } from "@/src/lib/db/schema";

export async function startProtocolExecutionAction(data: {
  templateId: string;
  projectId: string;
  sampleStageId?: string | null;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const research = await tryResearchAccess(data.orgSlug, data.projectId);
  if (!research.ok) return { error: research.error };
  if (research.ctx.isArchived) {
    return { error: `"${research.ctx.researchName}" is archived. Reopen it to record new work.` };
  }
  if (!research.ctx.canContribute) {
    return { error: "You have read-only access to this research." };
  }

  const templateAccess = await tryResourceAccess("protocolTemplate", data.templateId, data.orgSlug);
  if (!templateAccess.ok) return { error: templateAccess.error };

  const validated = startProtocolExecutionSchema.safeParse({
    templateId: data.templateId,
    projectId: data.projectId,
    sampleStageId: data.sampleStageId,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    const template = await getProtocolTemplate(validated.data.templateId);
    if (!template) return { error: "Template not found" };

    // Initialize step data with all steps as pending
    const steps = template.steps as ProtocolStep[];
    const stepData: Record<string, StepExecutionData> = {};
    for (const step of steps) {
      stepData[step.id] = {
        status: "pending",
        fieldValues: {},
      };
    }

    const executionId = crypto.randomUUID();
    const execution = await createExecutionQuery({
      id: executionId,
      templateId: validated.data.templateId,
      projectId: validated.data.projectId,
      sampleStageId: validated.data.sampleStageId ?? null,
      status: "IN_PROGRESS",
      stepData,
      executedBy: session.user.id,
      startedAt: new Date(),
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({
      action: "CREATE",
      resourceType: "PROTOCOL_EXECUTION",
      resourceId: executionId,
      metadata: { templateName: template.name },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true, data: execution };
  } catch (error) {
    console.error("Failed to start protocol execution:", error);
    return { error: "Failed to start protocol execution" };
  }
}

export async function updateProtocolStepAction(
  executionId: string,
  data: {
    stepId: string;
    status: "pending" | "completed" | "skipped";
    fieldValues?: Record<string, unknown>;
    notes?: string;
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("protocolExecution", executionId, data.orgSlug);
  if (!access.ok) return { error: access.error };

  const validated = updateProtocolStepSchema.safeParse({
    stepId: data.stepId,
    status: data.status,
    fieldValues: data.fieldValues,
    notes: data.notes,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    const execution = await getProtocolExecution(executionId);
    if (!execution) return { error: "Execution not found" };

    const currentStepData = (execution.stepData as Record<string, StepExecutionData>) || {};
    currentStepData[validated.data.stepId] = {
      status: validated.data.status,
      fieldValues: validated.data.fieldValues || {},
      completedAt:
        validated.data.status === "completed"
          ? new Date().toISOString()
          : undefined,
      notes: validated.data.notes,
    };

    await updateExecutionQuery(executionId, {
      stepData: currentStepData,
    });

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "PROTOCOL_EXECUTION",
      resourceId: executionId,
      metadata: { stepId: validated.data.stepId, status: validated.data.status },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to update protocol step:", error);
    return { error: "Failed to update protocol step" };
  }
}

export async function completeProtocolExecutionAction(
  executionId: string,
  orgSlug: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("protocolExecution", executionId, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const execution = await getProtocolExecution(executionId);
    if (!execution) return { error: "Execution not found" };

    await updateExecutionQuery(executionId, {
      status: "COMPLETED",
      completedAt: new Date(),
    });

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "PROTOCOL_EXECUTION",
      resourceId: executionId,
      metadata: { action: "complete" },
    });

    const proj = execution.projectId
      ? await db.query.project.findFirst({ where: eq(projectTable.id, execution.projectId) })
      : null;
    if (proj) {
      await fireWebhookEvent(proj.organizationId, "protocol.executed", {
        executionId,
        templateId: execution.templateId,
        projectId: execution.projectId,
      });
    }

    revalidatePath(`/${orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to complete protocol execution:", error);
    return { error: "Failed to complete execution" };
  }
}

export async function abortProtocolExecutionAction(
  executionId: string,
  orgSlug: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("protocolExecution", executionId, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await updateExecutionQuery(executionId, {
      status: "ABORTED",
      completedAt: new Date(),
    });

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "PROTOCOL_EXECUTION",
      resourceId: executionId,
      metadata: { action: "abort" },
    });

    revalidatePath(`/${orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to abort protocol execution:", error);
    return { error: "Failed to abort execution" };
  }
}
