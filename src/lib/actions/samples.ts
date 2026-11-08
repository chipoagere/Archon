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
import { getSampleResults } from "@/src/lib/db/queries/lab-results";
import { createSampleSchema, updateSampleStageSchema, bulkCreateSamplesSchema } from "@/src/lib/validations/sample";
import { getSession } from "@/src/lib/auth/get-session";
import { tryResearchWrite, tryResourceAccess, tryResourceWrite } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";
import { fireWebhookEvent } from "@/src/lib/webhooks/dispatch";
import type { StageDefinition } from "@/src/lib/db/schema";
import { db } from "@/src/lib/db";
import { project as projectTable, sample as sampleTable } from "@/src/lib/db/schema";
import { eq, and, gte, desc } from "drizzle-orm";

/**
 * The next auto-generated sample ID for a project, e.g. "S-20260919-0007".
 *
 * Sequential per project per day — mirrors how purchase order references are
 * generated in `src/lib/inventory/reorder.ts`. A lab that would rather choose
 * its own scheme keeps the manual-entry option in the create-sample dialog;
 * this exists for the lab that just wants intake to never block on "what do
 * we call this one".
 */
async function generateSampleExternalId(projectId: string): Promise<string> {
  const day = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const prefix = `S-${day}-`;

  const midnight = new Date();
  midnight.setHours(0, 0, 0, 0);

  const todays = await db.query.sample.findMany({
    where: and(eq(sampleTable.projectId, projectId), gte(sampleTable.createdAt, midnight)),
    columns: { externalId: true },
    orderBy: desc(sampleTable.createdAt),
    limit: 500,
  });

  let highest = 0;
  for (const row of todays) {
    if (!row.externalId.startsWith(prefix)) continue;
    const n = parseInt(row.externalId.slice(prefix.length), 10);
    if (Number.isFinite(n) && n > highest) highest = n;
  }

  return `${prefix}${String(highest + 1).padStart(4, "0")}`;
}

export async function createSampleAction(data: {
  /** Omit (or leave blank) to have Archon assign one — see generateSampleExternalId. */
  externalId?: string;
  projectId: string;
  workflowId: string;
  folderId?: string | null;
  assignedTo?: string | null;
  metadata?: Record<string, unknown>;
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const research = await tryResearchWrite(data.orgSlug, data.projectId);
  if (!research.ok) return { error: research.error };
  if (research.ctx.isArchived) {
    return { error: `"${research.ctx.researchName}" is archived. Reopen it to record new work.` };
  }
  if (!research.ctx.canContribute) {
    return { error: "You have read-only access to this research." };
  }

  const workflowAccess = await tryResourceWrite("workflow", data.workflowId, data.orgSlug);
  if (!workflowAccess.ok) return { error: workflowAccess.error };

  // Assigning an ID happens before validation so a blank/omitted externalId
  // — the "auto-generate" choice — still satisfies the schema's min-length
  // requirement rather than needing a parallel "optional at intake" schema.
  const externalId = data.externalId?.trim() || (await generateSampleExternalId(data.projectId));

  const validated = createSampleSchema.safeParse({
    externalId,
    projectId: data.projectId,
    workflowId: data.workflowId,
    folderId: data.folderId ?? null,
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
      folderId: validated.data.folderId ?? null,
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

  const access = await tryResourceWrite("sampleStage", stageId, data.orgSlug);
  if (!access.ok) return { error: access.error };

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

  const access = await tryResourceWrite("sample", sampleId, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    const sampleData = await getSampleWithStages(sampleId);
    if (!sampleData) return { error: "Sample not found" };

    if (sampleData.status === "REJECTED") {
      return { error: "This sample was rejected and cannot be advanced further." };
    }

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

    // A clinical (dynamic-LIMS) specimen has requested tests attached at
    // registration — see `expandPanels` in `patients.ts`. Letting the last
    // stage complete with nothing in `sampleResult` would release a report
    // with no results in it, silently skipping "enter results" and
    // "technical verification". Research samples (`sampleTypeId` null) are
    // untouched — they drive completion through `protocolExecution`, not
    // this table.
    if (isLastStage && sampleData.sampleTypeId) {
      const results = await getSampleResults(sampleId);
      if (results.length === 0) {
        return {
          error:
            "This specimen has no results entered yet. Enter results before completing the final stage.",
        };
      }
    }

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

/**
 * Reject a sample at a quality-gate stage.
 *
 * Only a stage the workflow marked `allowReject` may be rejected from — see
 * `StageDefinition.allowReject` — so this is not specific to any one named
 * stage or workflow. Stops the sample where it stands: the stage is marked
 * REJECTED (not COMPLETED, so the timeline shows where it happened) and
 * `sample.status` becomes REJECTED, which `advanceSampleAction` refuses to
 * move past. The reason is required and recorded on the stage the same way
 * any other stage note is — no parallel place to look for it.
 */
export async function rejectSampleAction(
  sampleId: string,
  reason: string,
  orgSlug: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("sample", sampleId, orgSlug);
  if (!access.ok) return { error: access.error };

  const trimmedReason = reason.trim();
  if (!trimmedReason) return { error: "A rejection reason is required." };

  try {
    const sampleData = await getSampleWithStages(sampleId);
    if (!sampleData) return { error: "Sample not found" };

    if (sampleData.status === "REJECTED" || sampleData.status === "COMPLETED") {
      return { error: `This sample is already ${sampleData.status.toLowerCase()}.` };
    }

    const stages = (sampleData.workflow.stages as StageDefinition[]).sort(
      (a, b) => a.order - b.order,
    );
    const currentStageDef = stages.find((s) => s.key === sampleData.currentStage);
    if (!currentStageDef) return { error: "Current stage not found" };
    if (!currentStageDef.allowReject) {
      return { error: `"${currentStageDef.name}" is not a quality-gate stage — it cannot reject a sample.` };
    }

    const currentStageRow = sampleData.stages.find((s) => s.stageKey === sampleData.currentStage);
    if (currentStageRow) {
      await updateSampleStageQuery(currentStageRow.id, {
        status: "REJECTED",
        notes: trimmedReason,
        completedBy: session.user.id,
        completedAt: new Date(),
      });
    }

    await updateSampleQuery(sampleId, { status: "REJECTED" });

    const proj = await db.query.project.findFirst({ where: eq(projectTable.id, sampleData.projectId) });
    if (proj) {
      await fireWebhookEvent(proj.organizationId, "sample.rejected", {
        sampleId,
        externalId: sampleData.externalId,
        stageKey: currentStageDef.key,
        reason: trimmedReason,
      });
    }

    await logAuditEvent({
      action: "REJECT_SAMPLE",
      resourceType: "SAMPLE",
      resourceId: sampleId,
      metadata: { stageKey: currentStageDef.key, reason: trimmedReason },
    });

    revalidatePath(`/${orgSlug}/samples`, "page");
    return { success: true };
  } catch (error) {
    console.error("Failed to reject sample:", error);
    return { error: "Failed to reject sample" };
  }
}

export async function bulkCreateSamplesAction(data: {
  projectId: string;
  workflowId: string;
  folderId?: string | null;
  externalIds: string[];
  orgSlug: string;
}) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const research = await tryResearchWrite(data.orgSlug, data.projectId);
  if (!research.ok) return { error: research.error };
  if (research.ctx.isArchived) {
    return { error: `"${research.ctx.researchName}" is archived. Reopen it to record new work.` };
  }
  if (!research.ctx.canContribute) {
    return { error: "You have read-only access to this research." };
  }

  const workflowAccess = await tryResourceWrite("workflow", data.workflowId, data.orgSlug);
  if (!workflowAccess.ok) return { error: workflowAccess.error };

  const validated = bulkCreateSamplesSchema.safeParse({
    projectId: data.projectId,
    workflowId: data.workflowId,
    folderId: data.folderId ?? null,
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
          folderId: validated.data.folderId ?? null,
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

  const access = await tryResourceAccess("sampleStage", sampleStageId, orgSlug);
  if (!access.ok) return { success: false, error: access.error };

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

  const access = await tryResourceWrite("sample", sampleId, orgSlug);
  if (!access.ok) return { error: access.error };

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
