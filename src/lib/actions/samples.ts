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
import { getWorkflow, getOrganizationWorkflows } from "@/src/lib/db/queries/workflows";
import { createProtocolExecution } from "@/src/lib/db/queries/protocol-executions";
import { createSopCompletion } from "@/src/lib/db/queries/sops";
import { createSampleSchema, updateSampleStageSchema, bulkCreateSamplesSchema } from "@/src/lib/validations/sample";
import { getSession } from "@/src/lib/auth/get-session";
import { logAuditEvent } from "./audit";
import { fireWebhookEvent } from "./webhooks";
import type { StageDefinition } from "@/src/lib/db/schema";
import { db } from "@/src/lib/db";
import { project as projectTable } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";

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

    // Auto-create protocol executions and SOP completions for linked stages
    for (const stage of stages) {
      const stageRow = stageRows.find((r) => r.stageKey === stage.key);
      if (!stageRow) continue;

      // Protocol executions
      for (const protocolId of stage.protocolIds ?? []) {
        await createProtocolExecution({
          id: crypto.randomUUID(),
          templateId: protocolId,
          sampleStageId: stageRow.id,
          projectId: validated.data.projectId,
          status: "IN_PROGRESS",
          stepData: {},
          executedBy: session.user.id,
          startedAt: new Date(),
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }

      // SOP completions (one per SOP, linked to this stage + the assigning user)
      for (const sopId of stage.sopIds ?? []) {
        await createSopCompletion({
          id: crypto.randomUUID(),
          sopId,
          sampleStageId: stageRow.id,
          userId: session.user.id,
          stepData: {},
          status: "pending",
          createdAt: new Date(),
          updatedAt: new Date(),
        });
      }
    }

    await logAuditEvent({
      action: "CREATE",
      resourceType: "SAMPLE",
      resourceId: sampleId,
      metadata: { externalId: validated.data.externalId },
    });

    // Fire webhook
    const proj = await db.query.project.findFirst({ where: eq(projectTable.id, validated.data.projectId) });
    if (proj) {
      await fireWebhookEvent(proj.organizationId, "sample.created", {
        sampleId,
        externalId: validated.data.externalId,
        projectId: validated.data.projectId,
        workflowId: validated.data.workflowId,
      });
    }

    revalidatePath(`/${data.orgSlug}/samples`, "page");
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

    // No revalidatePath — caller uses local state updates for responsiveness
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
    const isLastStage = currentIndex >= stages.length - 1;
    if (isLastStage) {
      await updateSampleQuery(sampleId, { status: "COMPLETED" });
    } else {
      const nextStage = stages[currentIndex + 1];
      await updateSampleQuery(sampleId, { currentStage: nextStage.key });
    }

    const proj = await db.query.project.findFirst({ where: eq(projectTable.id, sampleData.projectId) });
    if (proj) {
      const webhookEvent = isLastStage ? "sample.completed" : "sample.updated";
      await fireWebhookEvent(proj.organizationId, webhookEvent, {
        sampleId,
        externalId: sampleData.externalId,
        status: isLastStage ? "COMPLETED" : "IN_PROGRESS",
        currentStage: isLastStage ? null : stages[currentIndex + 1].key,
      });
    }

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "SAMPLE",
      resourceId: sampleId,
      metadata: { action: "advance_stage" },
    });

    revalidatePath(`/${orgSlug}/samples`, "page");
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

    revalidatePath(`/${data.orgSlug}/samples`, "page");
    return {
      success: true,
      data: { created, errors },
    };
  } catch (error) {
    console.error("Failed to bulk create samples:", error);
    return { error: "Failed to bulk create samples" };
  }
}

// ── Stage Compliance Check ─────────────────────────────────────────────────────
// Returns whether all required protocols and SOPs for a stage are completed.
export async function checkStageComplianceAction(
  sampleStageId: string,
  orgSlug: string,
): Promise<{
  success: boolean;
  compliant?: boolean;
  missing?: { protocols: Array<{ id: string; name: string }>; sops: Array<{ id: string; title: string }> };
  error?: string;
}> {
  const session = await getSession();
  if (!session) return { success: false, error: "Unauthorized" };

  try {
    const { protocolExecution: protocolExecutionTable, sopCompletion: sopCompletionTable, protocolTemplate: protocolTemplateTable, sop: sopTable } = await import("@/src/lib/db/schema");
    const { eq, and, inArray } = await import("drizzle-orm");

    // Get all protocol executions for this stage
    const executions = await db.query.protocolExecution.findMany({
      where: eq(protocolExecutionTable.sampleStageId, sampleStageId),
      with: { template: true },
    });

    // Get all SOP completions for this stage
    const completions = await db.query.sopCompletion.findMany({
      where: eq(sopCompletionTable.sampleStageId, sampleStageId),
      with: { sop: true },
    });

    // Find missing protocols (no COMPLETED execution)
    const missingProtocols: Array<{ id: string; name: string }> = [];
    for (const exec of executions) {
      if (exec.status !== "COMPLETED") {
        missingProtocols.push({ id: exec.templateId, name: exec.template?.name ?? exec.templateId });
      }
    }

    // Find missing SOPs (no completed sopCompletion)
    const missingSops: Array<{ id: string; title: string }> = [];
    for (const comp of completions) {
      if (comp.status !== "completed") {
        missingSops.push({ id: comp.sopId, title: comp.sop?.title ?? comp.sopId });
      }
    }

    const compliant = missingProtocols.length === 0 && missingSops.length === 0;
    return { success: true, compliant, missing: { protocols: missingProtocols, sops: missingSops } };
  } catch (error) {
    console.error("Failed to check stage compliance:", error);
    return { success: false, error: "Failed to check compliance" };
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

    revalidatePath(`/${orgSlug}/samples`, "page");
    return { success: true };
  } catch (error) {
    console.error("Failed to delete sample:", error);
    return { error: "Failed to delete sample" };
  }
}

// ── Demo seed ──────────────────────────────────────────────────────────────────
// Creates 4 fully-completed samples that walk through every stage of the first
// available workflow in the org. Useful for demos and onboarding.
export async function seedDemoSamplesAction(orgSlug: string, organizationId: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    // Find the first project in the org
    const [firstProject] = await db
      .select()
      .from(projectTable)
      .where(eq(projectTable.organizationId, organizationId))
      .limit(1);

    if (!firstProject) return { error: "Create a project first before seeding samples" };

    // Find or pick a workflow
    const workflows = await getOrganizationWorkflows(organizationId);
    if (workflows.length === 0) return { error: "Create a workflow first before seeding samples" };

    const workflow = workflows[0];
    const stages = (workflow.stages as StageDefinition[]).sort((a, b) => a.order - b.order);
    if (!stages.length) return { error: "Workflow has no stages" };

    const userId = session.user.id;
    const now = new Date();

    // Build realistic stage data keyed by field ID
    const buildStageData = (stage: StageDefinition, sampleIndex: number): Record<string, unknown> => {
      const data: Record<string, unknown> = {};
      const suffixes = ["Alpha", "Beta", "Gamma", "Delta"];
      const suffix = suffixes[sampleIndex] ?? `S${sampleIndex + 1}`;
      stage.fields.forEach((f) => {
        switch (f.type) {
          case "text":
            data[f.id] = `${f.name} data for sample ${suffix}`;
            break;
          case "number":
            data[f.id] = Math.round(10 + Math.random() * 90);
            break;
          case "date":
            data[f.id] = now.toISOString().slice(0, 10);
            break;
          case "select":
            data[f.id] = f.options?.[sampleIndex % (f.options.length || 1)] ?? "";
            break;
          default:
            data[f.id] = "";
        }
      });
      return data;
    };

    const created: string[] = [];
    const prefix = `DEMO-${Date.now().toString(36).toUpperCase().slice(-4)}`;

    for (let i = 0; i < 4; i++) {
      const sampleId = crypto.randomUUID();
      const externalId = `${prefix}-${String(i + 1).padStart(3, "0")}`;

      await createSampleQuery({
        id: sampleId,
        externalId,
        projectId: firstProject.id,
        workflowId: workflow.id,
        currentStage: stages[stages.length - 1].key, // already at last stage
        status: "COMPLETED",
        metadata: { seeded: true, sample_index: i + 1 },
        createdBy: userId,
        createdAt: new Date(now.getTime() - (4 - i) * 24 * 60 * 60 * 1000),
        updatedAt: now,
      });

      // Create all stage rows as COMPLETED with data
      const stageRows = stages.map((stage, si) => ({
        id: crypto.randomUUID(),
        sampleId,
        stageKey: stage.key,
        status: "COMPLETED" as const,
        data: buildStageData(stage, i),
        notes: `Stage ${stage.name} completed successfully for sample ${externalId}.`,
        startedBy: userId,
        startedAt: new Date(now.getTime() - (stages.length - si) * 3600 * 1000),
        completedBy: userId,
        completedAt: new Date(now.getTime() - (stages.length - si - 1) * 3600 * 1000),
        createdAt: new Date(now.getTime() - (4 - i) * 24 * 60 * 60 * 1000),
        updatedAt: now,
      }));

      await createSampleStages(stageRows);
      created.push(externalId);
    }

    await logAuditEvent({
      action: "CREATE",
      resourceType: "SAMPLE",
      resourceId: "seed",
      metadata: { count: 4, ids: created },
    });

    revalidatePath(`/${orgSlug}/samples`, "page");
    return { success: true, data: { created } };
  } catch (error) {
    console.error("Failed to seed demo samples:", error);
    return { error: "Failed to seed demo samples" };
  }
}
