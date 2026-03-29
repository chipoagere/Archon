"use server";

import { revalidatePath } from "next/cache";
import {
  createSample as createSampleQuery,
  createSampleStages,
  updateSample as updateSampleQuery,
  updateSampleStage as updateSampleStageQuery,
  getSampleWithStages,
  deleteSample as deleteSampleQuery,
} from "@/src/lib/db/queries/samples";
import { getWorkflow } from "@/src/lib/db/queries/workflows";
import { createSampleSchema, updateSampleStageSchema, bulkCreateSamplesSchema } from "@/src/lib/validations/sample";
import { getSession } from "@/src/lib/auth/get-session";
import { logAuditEvent } from "./audit";
import type { StageDefinition } from "@/src/lib/db/schema";

export async function createSampleAction(data: {
  externalId: string;
  projectId: string;
  workflowId: string;
  assignedTo?: string | null;
  metadata?: Record<string, unknown>;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const validated = createSampleSchema.safeParse({
    externalId: data.externalId,
    projectId: data.projectId,
    workflowId: data.workflowId,
    assignedTo: data.assignedTo,
    metadata: data.metadata,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    const workflowData = await getWorkflow(validated.data.workflowId);
    if (!workflowData) return { error: "Workflow not found" };

    const stages = workflowData.stages as StageDefinition[];
    const firstStage = stages.sort((a, b) => a.order - b.order)[0];
    if (!firstStage) return { error: "Workflow has no stages" };

    const sampleId = crypto.randomUUID();
    const newSample = await createSampleQuery({
      id: sampleId,
      externalId: validated.data.externalId,
      projectId: validated.data.projectId,
      workflowId: validated.data.workflowId,
      currentStage: firstStage.key,
      status: "IN_PROGRESS",
      metadata: validated.data.metadata || {},
      assignedTo: validated.data.assignedTo || null,
      createdBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    // Create all stage rows as PENDING
    const stageRows = stages.map((stage) => ({
      id: crypto.randomUUID(),
      sampleId,
      stageKey: stage.key,
      status: "PENDING" as const,
      data: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    await createSampleStages(stageRows);

    await logAuditEvent({
      action: "CREATE",
      resourceType: "SAMPLE",
      resourceId: sampleId,
      metadata: { externalId: validated.data.externalId },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true, data: newSample };
  } catch (error) {
    console.error("Failed to create sample:", error);
    if (
      error instanceof Error &&
      error.message.includes("unique")
    ) {
      return { error: "A sample with this ID already exists in this project" };
    }
    return { error: "Failed to create sample" };
  }
}

export async function updateSampleStageAction(
  stageId: string,
  data: {
    data?: Record<string, unknown>;
    notes?: string | null;
    status?: "PENDING" | "IN_PROGRESS" | "COMPLETED" | "SKIPPED";
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const validated = updateSampleStageSchema.safeParse({
    data: data.data,
    notes: data.notes,
    status: data.status,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    const updateData: Record<string, unknown> = {};

    if (validated.data.data !== undefined) updateData.data = validated.data.data;
    if (validated.data.notes !== undefined) updateData.notes = validated.data.notes;
    if (validated.data.status) {
      updateData.status = validated.data.status;
      if (validated.data.status === "IN_PROGRESS" ) {
        updateData.startedBy = session.user.id;
        updateData.startedAt = new Date();
      }
      if (validated.data.status === "COMPLETED" || validated.data.status === "SKIPPED") {
        updateData.completedBy = session.user.id;
        updateData.completedAt = new Date();
      }
    }

    const updated = await updateSampleStageQuery(stageId, updateData);

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "SAMPLE",
      resourceId: stageId,
      metadata: { status: validated.data.status },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true, data: updated };
  } catch (error) {
    console.error("Failed to update sample stage:", error);
    return { error: "Failed to update sample stage" };
  }
}

export async function advanceSampleAction(
  sampleId: string,
  orgSlug: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    const sampleData = await getSampleWithStages(sampleId);
    if (!sampleData) return { error: "Sample not found" };

    const stages = (sampleData.workflow.stages as StageDefinition[]).sort(
      (a, b) => a.order - b.order,
    );
    const currentIndex = stages.findIndex(
      (s) => s.key === sampleData.currentStage,
    );

    if (currentIndex === -1) return { error: "Current stage not found" };

    // Mark current stage as completed
    const currentStageRow = sampleData.stages.find(
      (s) => s.stageKey === sampleData.currentStage,
    );
    if (currentStageRow) {
      await updateSampleStageQuery(currentStageRow.id, {
        status: "COMPLETED",
        completedBy: session.user.id,
        completedAt: new Date(),
      });
    }

    // Check if there's a next stage
    if (currentIndex >= stages.length - 1) {
      // This was the last stage - mark sample as completed
      await updateSampleQuery(sampleId, { status: "COMPLETED" });
    } else {
      const nextStage = stages[currentIndex + 1];
      await updateSampleQuery(sampleId, { currentStage: nextStage.key });
    }

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "SAMPLE",
      resourceId: sampleId,
      metadata: { action: "advance_stage" },
    });

    revalidatePath(`/${orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to advance sample:", error);
    return { error: "Failed to advance sample" };
  }
}

export async function bulkCreateSamplesAction(data: {
  projectId: string;
  workflowId: string;
  externalIds: string[];
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const validated = bulkCreateSamplesSchema.safeParse({
    projectId: data.projectId,
    workflowId: data.workflowId,
    externalIds: data.externalIds,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    const workflowData = await getWorkflow(validated.data.workflowId);
    if (!workflowData) return { error: "Workflow not found" };

    const stages = workflowData.stages as StageDefinition[];
    const firstStage = stages.sort((a, b) => a.order - b.order)[0];
    if (!firstStage) return { error: "Workflow has no stages" };

    let created = 0;
    const errors: string[] = [];

    for (const externalId of validated.data.externalIds) {
      try {
        const sampleId = crypto.randomUUID();
        await createSampleQuery({
          id: sampleId,
          externalId,
          projectId: validated.data.projectId,
          workflowId: validated.data.workflowId,
          currentStage: firstStage.key,
          status: "IN_PROGRESS",
          metadata: {},
          createdBy: session.user.id,
          createdAt: new Date(),
          updatedAt: new Date(),
        });

        const stageRows = stages.map((stage) => ({
          id: crypto.randomUUID(),
          sampleId,
          stageKey: stage.key,
          status: "PENDING" as const,
          data: {},
          createdAt: new Date(),
          updatedAt: new Date(),
        }));

        await createSampleStages(stageRows);
        created++;
      } catch (err) {
        errors.push(`${externalId}: ${err instanceof Error ? err.message : "Unknown error"}`);
      }
    }

    await logAuditEvent({
      action: "CREATE",
      resourceType: "SAMPLE",
      resourceId: "bulk",
      metadata: {
        count: created,
        total: validated.data.externalIds.length,
      },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return {
      success: true,
      data: { created, errors },
    };
  } catch (error) {
    console.error("Failed to bulk create samples:", error);
    return { error: "Failed to bulk create samples" };
  }
}

export async function deleteSampleAction(sampleId: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    await deleteSampleQuery(sampleId);

    await logAuditEvent({
      action: "DELETE",
      resourceType: "SAMPLE",
      resourceId: sampleId,
    });

    revalidatePath(`/${orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to delete sample:", error);
    return { error: "Failed to delete sample" };
  }
}
