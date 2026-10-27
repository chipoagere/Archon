"use server";

import { revalidatePath } from "next/cache";
import {
  createProtocolTemplate as createTemplateQuery,
  updateProtocolTemplate as updateTemplateQuery,
  deleteProtocolTemplate as deleteTemplateQuery,
} from "@/src/lib/db/queries/protocol-templates";
import { createProtocolTemplateSchema } from "@/src/lib/validations/protocol";
import { getSession } from "@/src/lib/auth/get-session";
import { AccessError, requireLabWide, tryResourceWrite, tryWriteAccess } from "@/src/lib/auth/access";
import { logAuditEvent } from "./audit";
import { db } from "@/src/lib/db";
import { protocolExecution, type ProtocolStep } from "@/src/lib/db/schema";
import { eq, sql } from "drizzle-orm";

export async function createProtocolTemplateAction(data: {
  name: string;
  description?: string;
  category?: string;
  organizationId: string;
  steps: ProtocolStep[];
  isGlobal?: boolean;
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

  const validated = createProtocolTemplateSchema.safeParse({
    name: data.name,
    description: data.description,
    category: data.category,
    organizationId: access.ctx.organizationId,
    steps: data.steps,
    isGlobal: data.isGlobal,
  });

  if (!validated.success) {
    return { error: "Invalid fields", details: validated.error.flatten() };
  }

  try {
    const templateId = crypto.randomUUID();
    const created = await createTemplateQuery({
      id: templateId,
      name: validated.data.name,
      description: validated.data.description,
      category: validated.data.category,
      organizationId: validated.data.organizationId,
      steps: validated.data.steps as ProtocolStep[],
      isGlobal: validated.data.isGlobal ?? false,
      createdBy: session.user.id,
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    await logAuditEvent({
      action: "CREATE",
      resourceType: "PROTOCOL_TEMPLATE",
      resourceId: templateId,
      metadata: { name: validated.data.name },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true, data: created };
  } catch (error) {
    console.error("Failed to create protocol template:", error);
    return { error: "Failed to create protocol template" };
  }
}

export async function updateProtocolTemplateAction(
  id: string,
  data: {
    name?: string;
    description?: string;
    category?: string;
    steps?: ProtocolStep[];
    isGlobal?: boolean;
    orgSlug: string;
  },
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("protocolTemplate", id, data.orgSlug);
  if (!access.ok) return { error: access.error };

  try {
    await updateTemplateQuery(id, {
      name: data.name,
      description: data.description,
      category: data.category,
      steps: data.steps,
      isGlobal: data.isGlobal,
    });

    await logAuditEvent({
      action: "UPDATE",
      resourceType: "PROTOCOL_TEMPLATE",
      resourceId: id,
      metadata: { name: data.name },
    });

    revalidatePath(`/${data.orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to update protocol template:", error);
    return { error: "Failed to update protocol template" };
  }
}

export async function deleteProtocolTemplateAction(
  id: string,
  orgSlug: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const access = await tryResourceWrite("protocolTemplate", id, orgSlug);
  if (!access.ok) return { error: access.error };

  // Executions keep a hard reference to the template they ran (the DB has no
  // cascade here on purpose — a report that quoted a protocol's steps must
  // keep meaning something even after the template changes). Check first so
  // the refusal names the actual reason rather than a bare "failed to delete".
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(protocolExecution)
    .where(eq(protocolExecution.templateId, id));
  if (count > 0) {
    return {
      error: `This template has ${count} execution${count === 1 ? "" : "s"} recorded against it and can't be deleted — that would orphan real work history. Edit it instead if the steps just need correcting.`,
    };
  }

  try {
    await deleteTemplateQuery(id);

    await logAuditEvent({
      action: "DELETE",
      resourceType: "PROTOCOL_TEMPLATE",
      resourceId: id,
    });

    revalidatePath(`/${orgSlug}`, "layout");
    return { success: true };
  } catch (error) {
    console.error("Failed to delete protocol template:", error);
    return { error: "Failed to delete protocol template" };
  }
}

export async function seedProtocolTemplatesAction(
  organizationId: string,
  orgSlug: string,
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const templates = [
    {
      name: "Master Mix Preparation",
      description: "Prepare PCR master mix with calculated volumes for N reactions",
      category: "PCR",
      steps: [
        {
          id: "calc",
          order: 1,
          title: "Calculate Volumes",
          instructions: "Calculate reagent volumes based on reaction count and target volume.",
          fields: [
            { id: "reactionCount", name: "Number of Reactions", type: "number" as const, required: true },
            { id: "targetVolume", name: "Target Volume per Reaction", type: "volume" as const, unit: "µL", required: true },
            { id: "dnaConcentration", name: "DNA Concentration", type: "concentration" as const, unit: "ng/µL" },
            { id: "primerConcentration", name: "Primer Concentration", type: "concentration" as const, unit: "µM" },
            { id: "taqUnits", name: "Taq Units per Reaction", type: "number" as const },
          ],
        },
        {
          id: "prep",
          order: 2,
          title: "Prepare Reagents",
          instructions: "Thaw reagents on ice. Vortex and spin down primers and dNTPs.",
          fields: [
            { id: "reagentsThawed", name: "Reagents Thawed", type: "checkbox" as const },
          ],
        },
        {
          id: "combine",
          order: 3,
          title: "Combine Reagents",
          instructions: "Add reagents to master mix tube in order: water, buffer, dNTPs, primers, Taq.",
          fields: [
            { id: "notes", name: "Preparation Notes", type: "text" as const },
          ],
        },
        {
          id: "vortex",
          order: 4,
          title: "Vortex & Spin",
          instructions: "Vortex briefly and spin down the master mix.",
          fields: [],
          duration: "1 min",
        },
        {
          id: "aliquot",
          order: 5,
          title: "Aliquot",
          instructions: "Distribute master mix into PCR tubes/strips.",
          fields: [
            { id: "volumePerTube", name: "Volume per Tube", type: "volume" as const, unit: "µL" },
          ],
        },
      ] as ProtocolStep[],
    },
    {
      name: "PCR Setup & Run",
      description: "Load samples and run PCR thermal cycler program",
      category: "PCR",
      steps: [
        {
          id: "load",
          order: 1,
          title: "Load Samples",
          instructions: "Add template DNA to each master mix tube. Include positive and negative controls.",
          fields: [
            { id: "templateVolume", name: "Template Volume", type: "volume" as const, unit: "µL" },
          ],
        },
        {
          id: "program",
          order: 2,
          title: "Set Cycler Program",
          instructions: "Program the thermal cycler with the following parameters.",
          fields: [
            { id: "denaturationTemp", name: "Denaturation Temperature", type: "temperature" as const, unit: "°C", required: true },
            { id: "annealingTemp", name: "Annealing Temperature", type: "temperature" as const, unit: "°C", required: true },
            { id: "extensionTemp", name: "Extension Temperature", type: "temperature" as const, unit: "°C", required: true },
            { id: "cycleCount", name: "Number of Cycles", type: "number" as const, required: true },
            { id: "holdTemp", name: "Hold Temperature", type: "temperature" as const, unit: "°C" },
          ],
        },
        {
          id: "run",
          order: 3,
          title: "Run PCR",
          instructions: "Place tubes in cycler and start the program.",
          fields: [
            { id: "startTime", name: "Start Time", type: "text" as const },
          ],
          duration: "2-3 hours",
        },
        {
          id: "verify",
          order: 4,
          title: "Verify Completion",
          instructions: "Check that the program completed successfully. Note any errors.",
          fields: [
            { id: "completionNotes", name: "Completion Notes", type: "text" as const },
          ],
        },
      ] as ProtocolStep[],
    },
    {
      name: "Gel Electrophoresis",
      description: "Run agarose gel electrophoresis to verify PCR products",
      category: "Electrophoresis",
      steps: [
        {
          id: "prepare_gel",
          order: 1,
          title: "Prepare Gel",
          instructions: "Prepare agarose gel at the specified concentration. Add ethidium bromide or safe stain.",
          fields: [
            { id: "agarosePercent", name: "Agarose %", type: "number" as const, required: true },
            { id: "gelVolume", name: "Gel Volume", type: "volume" as const, unit: "mL" },
          ],
        },
        {
          id: "load_samples",
          order: 2,
          title: "Load Samples",
          instructions: "Mix samples with loading dye. Load into wells along with DNA ladder.",
          fields: [
            { id: "loadingVolume", name: "Loading Volume", type: "volume" as const, unit: "µL" },
            { id: "ladderType", name: "Ladder Type", type: "text" as const },
          ],
        },
        {
          id: "run_gel",
          order: 3,
          title: "Run Gel",
          instructions: "Run the gel at the specified voltage for the specified time.",
          fields: [
            { id: "voltage", name: "Voltage", type: "number" as const, unit: "V", required: true },
            { id: "runTime", name: "Run Time", type: "text" as const, required: true },
          ],
          duration: "30-60 min",
        },
        {
          id: "image",
          order: 4,
          title: "Image Gel",
          instructions: "Image the gel under UV light. Save the image.",
          fields: [
            { id: "gelImage", name: "Gel Image", type: "image" as const },
            { id: "notes", name: "Observation Notes", type: "text" as const },
          ],
        },
      ] as ProtocolStep[],
    },
  ];

  const results = [];
  for (const template of templates) {
    const result = await createProtocolTemplateAction({
      ...template,
      organizationId,
      orgSlug,
    });
    results.push(result);
  }

  return { success: true, data: results };
}
