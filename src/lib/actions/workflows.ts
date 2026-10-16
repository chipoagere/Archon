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
import { AccessError, requireLabWide, tryResourceWrite, tryWriteAccess } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";
import { createProtocolTemplateAction } from "./protocol-templates";
import type { StageDefinition, ProtocolStep } from "@/src/lib/db/schema";

export async function createWorkflowAction(data: {
  name: string;
  description?: string;
  organizationId: string;
  stages: StageDefinition[];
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

  const access = await tryResourceWrite("workflow", id, data.orgSlug);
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

  const access = await tryResourceWrite("workflow", id, orgSlug);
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

  const access = await tryWriteAccess(orgSlug);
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

/**
 * Clinical sample workflow example — Receive → Process → Report.
 *
 * Built for a urinalysis panel because that is the request that motivated it,
 * but nothing here is urinalysis-specific: the shape (structured intake, an
 * accept/reject quality gate, a named reusable test panel with per-analyte
 * reference ranges, a verified report) is generic. A lab running a different
 * panel — a chemistry panel, a rapid antigen test, anything with a fixed list
 * of analytes and expected ranges — adapts this by editing the panel's fields
 * under Protocols, or by using it as a template for a workflow of their own.
 *
 * Idempotent like `seedMalariaWorkflowAction`: safe to click more than once.
 */
export async function seedClinicalWorkflowAction(
  organizationId: string,
  orgSlug: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };

  const existingWorkflows = await getOrganizationWorkflows(access.ctx.organizationId);
  const existing = existingWorkflows.find((w) => w.name === "Clinical Sample Workflow");
  if (existing) return { success: true, data: existing };

  // The panel is a named, reusable protocol template — not part of the
  // workflow definition itself — so any lab can define its own panel(s) the
  // same way and link them into a stage below.
  const urinalysisSteps: ProtocolStep[] = [
    {
      id: "urinalysis",
      order: 1,
      title: "Urinalysis Panel",
      instructions:
        "Dipstick and visual assessment. Record each analyte; out-of-range results are flagged automatically.",
      fields: [
        {
          id: "color",
          name: "Urine Colour",
          type: "select",
          options: ["Pale yellow", "Yellow", "Dark yellow", "Amber", "Red", "Brown"],
          required: true,
          referenceRange: { normalValues: ["Pale yellow", "Yellow"] },
        },
        {
          id: "wbc",
          name: "White Blood Cells",
          type: "number",
          unit: "/hpf",
          required: true,
          referenceRange: { min: 0, max: 5 },
        },
        {
          id: "rbc",
          name: "Red Blood Cells",
          type: "number",
          unit: "/hpf",
          required: true,
          referenceRange: { min: 0, max: 3 },
        },
        {
          id: "ph",
          name: "pH",
          type: "number",
          required: true,
          referenceRange: { min: 4.5, max: 8 },
        },
        {
          id: "glucose",
          name: "Glucose",
          type: "select",
          options: ["Negative", "Trace", "+", "++", "+++"],
          required: true,
          referenceRange: { normalValues: ["Negative"] },
        },
        {
          id: "nitrates",
          name: "Nitrates",
          type: "select",
          options: ["Negative", "Positive"],
          required: true,
          referenceRange: { normalValues: ["Negative"] },
        },
        {
          id: "nitrites",
          name: "Nitrites",
          type: "select",
          options: ["Negative", "Positive"],
          required: true,
          referenceRange: { normalValues: ["Negative"] },
        },
      ],
    },
  ];

  const existingTemplates = await import("@/src/lib/db/queries/protocol-templates").then((m) =>
    m.getOrganizationTemplates(access.ctx.organizationId),
  );
  let panelId: string | undefined = existingTemplates.find((t) => t.name === "Urinalysis Panel")?.id;

  if (!panelId) {
    const panelResult = await createProtocolTemplateAction({
      name: "Urinalysis Panel",
      description: "Clinical urinalysis: colour, WBC, RBC, pH, glucose, nitrates, nitrites.",
      category: "Clinical",
      organizationId: access.ctx.organizationId,
      steps: urinalysisSteps,
      isGlobal: false,
      orgSlug,
    });
    if ("error" in panelResult || !panelResult.data) {
      return { error: panelResult.error ?? "Failed to create the urinalysis panel" };
    }
    panelId = panelResult.data.id;
  }

  const stages: StageDefinition[] = [
    {
      key: "receive",
      name: "Receive",
      order: 1,
      fields: [
        { id: "patientName", name: "Patient Name", type: "text", required: true },
        { id: "age", name: "Age", type: "number", required: true },
        {
          id: "sex",
          name: "Sex",
          type: "select",
          options: ["Female", "Male", "Other"],
          required: true,
        },
        { id: "ward", name: "Ward", type: "text", required: true },
        { id: "sampleType", name: "Sample Type", type: "text", required: true },
      ],
    },
    {
      key: "process",
      name: "Process",
      order: 2,
      // The quality gate: this is where a sample can be rejected instead of
      // tested — see rejectSampleAction. The panel is auto-assigned, so
      // opening this stage on a new sample already has the test ready to run.
      allowReject: true,
      fields: [],
      protocolIds: [panelId],
    },
    {
      key: "report",
      name: "Report",
      order: 3,
      fields: [],
    },
  ];

  const workflowResult = await createWorkflowAction({
    name: "Clinical Sample Workflow",
    description:
      "Receive → Process (accept/reject + test panel) → Report (compile, verify, deliver). Example built around a urinalysis panel — swap the panel under Protocols to adapt it.",
    organizationId,
    stages,
    orgSlug,
  });

  return workflowResult;
}
