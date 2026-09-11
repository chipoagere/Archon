"use server";

import { revalidatePath } from "next/cache";
import {
  createWorkflow as createWorkflowQuery,
  updateWorkflow as updateWorkflowQuery,
  deleteWorkflow as deleteWorkflowQuery,
  getOrganizationWorkflows,
} from "@/src/lib/db/queries/workflows";
import { createWorkflowSchema } from "@/src/lib/validations/sample";
import { getSession } from "@/src/lib/auth/get-session";
import { tryOrgAccess, tryResourceAccess, requireLabWide, AccessError } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";
import type { StageDefinition } from "@/src/lib/db/schema";

export async function createWorkflowAction(data: {
  name: string;
  description?: string;
  organizationId: string;
  stages: StageDefinition[];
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

  const validated = createWorkflowSchema.safeParse({
    name: data.name,
    description: data.description,
    organizationId: access.ctx.organizationId,
    stages: data.stages,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    const workflowId = crypto.randomUUID();
    const newWorkflow = await createWorkflowQuery({
      id: workflowId,
      name: validated.data.name,
      description: validated.data.description,
      organizationId: validated.data.organizationId,
      stages: validated.data.stages as StageDefinition[],
      createdBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({
      action: "CREATE",
      resourceType: "WORKFLOW",
      resourceId: workflowId,
      metadata: { name: validated.data.name },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true, data: newWorkflow };
  } catch (error) {
    console.error("Failed to create workflow:", error);
    return { error: "Failed to create workflow" };
  }
}

export async function updateWorkflowAction(
  id: string,
  data: {
    name?: string;
    description?: string;
    stages?: StageDefinition[];
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("workflow", id, data.orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await updateWorkflowQuery(id, {
      name: data.name,
      description: data.description,
      stages: data.stages,
    });

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "WORKFLOW",
      resourceId: id,
      metadata: { name: data.name },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to update workflow:", error);
    return { error: "Failed to update workflow" };
  }
}

export async function deleteWorkflowAction(id: string, orgSlug: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceAccess("workflow", id, orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await deleteWorkflowQuery(id);

    await logAuditEvent({
      action: "DELETE",
      resourceType: "WORKFLOW",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to delete workflow:", error);
    return { error: "Failed to delete workflow" };
  }
}

export async function seedMalariaWorkflowAction(
  organizationId: string,
  orgSlug: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  // Check if a malaria workflow already exists
  const existing = await getOrganizationWorkflows(access.ctx.organizationId);
  if (existing.some((w) => w.name === "Malaria Sample Pipeline")) {
    return { success: true, data: existing.find((w) => w.name === "Malaria Sample Pipeline") };
  }

  const stages: StageDefinition[] = [
    {
      key: "collection",
      name: "Sample Collection",
      order: 1,
      fields: [
        { id: "mosquitoId", name: "Mosquito ID", type: "text", required: true },
        { id: "collectorId", name: "Collector ID", type: "text", required: true },
        { id: "district", name: "District", type: "text", required: true },
        { id: "collectionDate", name: "Collection Date", type: "date", required: true },
      ],
    },
    {
      key: "morphology",
      name: "Morphology ID",
      order: 2,
      fields: [
        {
          id: "speciesType",
          name: "Species Type",
          type: "select",
          options: ["An. gambiae", "An. funestus", "An. arabiensis", "Other"],
          required: true,
        },
        { id: "dichotomousResult", name: "Dichotomous Key Result", type: "text" },
        { id: "notes", name: "Notes", type: "text" },
      ],
    },
    {
      key: "pcr",
      name: "PCR / DNA ID",
      order: 3,
      fields: [
        { id: "masterMixDetails", name: "Master Mix Details", type: "text" },
        { id: "cycleCount", name: "Cycle Count", type: "number" },
        { id: "temperatures", name: "Temperatures", type: "text" },
        { id: "gelImage", name: "Gel Image", type: "image" },
        { id: "ladderComparison", name: "Ladder Comparison", type: "text" },
      ],
    },
    {
      key: "sequencing",
      name: "Sequencing",
      order: 4,
      skippable: true,
      fields: [
        { id: "sequenceData", name: "Sequence Data", type: "text" },
        { id: "method", name: "Method", type: "text" },
      ],
    },
    {
      key: "parasite_id",
      name: "Parasite ID",
      order: 5,
      fields: [
        { id: "parasiteSpecies", name: "Parasite Species", type: "text", required: true },
        {
          id: "method",
          name: "Method",
          type: "select",
          options: ["Microscopy", "RDT", "PCR", "ELISA"],
        },
        { id: "result", name: "Result", type: "text", required: true },
      ],
    },
    {
      key: "data_entry",
      name: "Data Entry & M&E",
      order: 6,
      fields: [
        { id: "summary", name: "Summary", type: "text" },
        { id: "finalClassification", name: "Final Classification", type: "text", required: true },
      ],
    },
  ];

  return createWorkflowAction({
    name: "Malaria Sample Pipeline",
    description:
      "End-to-end malaria sample tracking: Collection → Morphology → PCR → Sequencing → Parasite ID → Data Entry",
    organizationId,
    stages,
    orgSlug,
  });
}
