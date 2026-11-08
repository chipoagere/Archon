"use server";

/**
 * Patient registration, visits, and the multi-sample intake that routes a
 * specimen to its sample type's worksheet.
 *
 * `registerVisitAction` is the centre of the clinical flow and does, in one
 * authorized call, what the specification describes as one act at the desk:
 * find or create the patient, open a visit, and create one sample per
 * specimen — each with its own generated lab ID, its own stage workflow and
 * its own worksheet. The patient details carry across; only the test entry
 * form differs, because the form is assembled from the sample type.
 */

import { revalidatePath } from "next/cache";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  labSampleType,
  labTest,
  patient as patientTable,
  patientVisit,
  project as projectTable,
  sample as sampleTable,
  sampleStage,
  workflow as workflowTable,
  type LabSampleType,
  type StageDefinition,
} from "@/src/lib/db/schema";
import {
  isResearchScoped,
  tryResourceAccess,
  tryResourceWrite,
  tryWriteAccess,
  type OrgContext,
} from "@/src/lib/auth/access";
import { patientSchema, registerVisitSchema, visitSchema } from "@/src/lib/validations/lab";
import { coerceFieldValues, validateFieldValues, type FieldLike } from "@/src/lib/lab/field-types";
import { renderLabId } from "@/src/lib/lab/lab-id";
import { expandPanels, REQUESTED_TESTS_KEY } from "@/src/lib/lab/worksheet";
import { getActiveLabIdTemplate, getLabFields } from "@/src/lib/db/queries/lab-config";
import { getPatient, listPatients, searchPatients } from "@/src/lib/db/queries/patients";
import { encryptField } from "@/src/lib/crypto/field-encryption";
import { allocateAccession } from "./lab-id-templates";
import { logAuditEvent } from "./audit";
import { fireWebhookEvent } from "@/src/lib/webhooks/dispatch";

/**
 * Clinical records are the laboratory's, so a collaborator invited onto one
 * research has no standing in them. Unlike the configuration, registering and
 * resulting is ordinary bench work: an ordinary member may do it.
 */
function guardClinical(ctx: OrgContext): string | null {
  return isResearchScoped(ctx)
    ? "Patient records are part of the laboratory's own record. Your access is to the research you were invited to."
    : null;
}

function toFieldLike(rows: Awaited<ReturnType<typeof getLabFields>>): FieldLike[] {
  return rows.map((f) => ({
    id: f.id,
    label: f.label,
    fieldType: f.fieldType,
    config: f.config,
    required: f.required,
  }));
}

// ── Patients ──────────────────────────────────────────────────────────────────

export async function searchPatientsAction(orgSlug: string, query: string) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };

  const patients = await searchPatients(access.ctx.organizationId, query);
  return { success: true as const, patients };
}

export async function listPatientsAction(orgSlug: string, query = "") {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };

  const patients = await listPatients(access.ctx.organizationId, { query });
  return { success: true as const, patients };
}

export type PatientFormInput = {
  orgSlug: string;
  hospitalNumber?: string | null;
  fullName: string;
  sex?: "MALE" | "FEMALE" | "UNKNOWN";
  dateOfBirth?: string | null;
  phone?: string | null;
  email?: string | null;
  address?: string | null;
  fields?: Record<string, unknown>;
};

/**
 * Create or find the patient, inside whatever transaction the caller is using.
 *
 * Takes the already-validated input and returns the row, so both
 * `createPatientAction` and `registerVisitAction` go through exactly one place
 * where a patient comes into existence — including the duplicate check, which
 * is the whole reason the specification asks for patient search.
 */
async function upsertPatient(
  ctx: OrgContext,
  input: PatientFormInput,
  patientFields: FieldLike[],
): Promise<{ id: string } | { error: string }> {
  const parsed = patientSchema.safeParse({
    hospitalNumber: input.hospitalNumber ?? null,
    fullName: input.fullName,
    sex: input.sex ?? "UNKNOWN",
    dateOfBirth: input.dateOfBirth ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    address: input.address ?? null,
    fields: input.fields ?? {},
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid patient details" };
  }
  const data = parsed.data;

  const fieldErrors = validateFieldValues(patientFields, data.fields);
  if (fieldErrors.length) return { error: fieldErrors[0] };

  const hospitalNumber = data.hospitalNumber?.trim() || null;

  if (hospitalNumber) {
    const existing = await db.query.patient.findFirst({
      where: and(
        eq(patientTable.organizationId, ctx.organizationId),
        eq(patientTable.hospitalNumber, hospitalNumber),
      ),
    });
    if (existing) {
      return {
        error: `Hospital number ${hospitalNumber} is already registered to ${existing.fullName}. Search for them and add this visit to their record instead of creating a second one.`,
      };
    }
  }

  const id = crypto.randomUUID();
  await db.insert(patientTable).values({
    id,
    organizationId: ctx.organizationId,
    hospitalNumber,
    fullName: data.fullName.trim(),
    sex: data.sex,
    dateOfBirth: data.dateOfBirth || null,
    phone: data.phone?.trim() || null,
    email: encryptField(data.email?.trim() || null),
    address: encryptField(data.address?.trim() || null),
    fields: coerceFieldValues(patientFields, data.fields),
    active: true,
    createdBy: ctx.userId,
  });

  return { id };
}

export async function createPatientAction(input: PatientFormInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const patientFields = toFieldLike(await getLabFields(ctx.organizationId, "PATIENT"));
  const result = await upsertPatient(ctx, input, patientFields);
  if ("error" in result) return { error: result.error };

  await logAuditEvent({
    action: "REGISTER_PATIENT",
    resourceType: "PATIENT",
    resourceId: result.id,
    organizationId: ctx.organizationId,
    metadata: { hospitalNumber: input.hospitalNumber ?? null },
  });

  revalidatePath(`/${input.orgSlug}/clinical/patients`, "page");
  return { success: true as const, id: result.id };
}

export async function updatePatientAction(patientId: string, input: PatientFormInput) {
  const access = await tryResourceWrite("patient", patientId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const before = await getPatient(patientId);
  if (!before) return { error: "Patient not found" };

  const parsed = patientSchema.safeParse({
    hospitalNumber: input.hospitalNumber ?? null,
    fullName: input.fullName,
    sex: input.sex ?? before.sex,
    dateOfBirth: input.dateOfBirth ?? null,
    phone: input.phone ?? null,
    email: input.email ?? null,
    address: input.address ?? null,
    fields: input.fields ?? {},
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid patient details" };
  }
  const data = parsed.data;

  const patientFields = toFieldLike(
    await getLabFields(ctx.organizationId, "PATIENT", { activeOnly: false }),
  );
  const fieldErrors = validateFieldValues(
    patientFields.filter((f) => f.required),
    data.fields,
  );
  if (fieldErrors.length) return { error: fieldErrors[0] };

  try {
    await db
      .update(patientTable)
      .set({
        hospitalNumber: data.hospitalNumber?.trim() || null,
        fullName: data.fullName.trim(),
        sex: data.sex,
        dateOfBirth: data.dateOfBirth || null,
        phone: data.phone?.trim() || null,
        email: encryptField(data.email?.trim() || null),
        address: encryptField(data.address?.trim() || null),
        fields: coerceFieldValues(patientFields, data.fields),
        updatedAt: new Date(),
      })
      .where(eq(patientTable.id, patientId));
  } catch (error) {
    if (error instanceof Error && error.message.includes("unique")) {
      return { error: "Another patient is already registered under that hospital number." };
    }
    throw error;
  }

  // Sex and date of birth are what reference-range selection reads, so a
  // correction to either changes which range *future* results are judged
  // against. Results already recorded keep the range that was applied to them
  // — see the snapshot columns on `sampleResult` — so the two are logged
  // together to make that visible.
  const demographicsChanged =
    before.sex !== data.sex || String(before.dateOfBirth ?? "") !== String(data.dateOfBirth ?? "");

  await logAuditEvent({
    action: "UPDATE_PATIENT",
    resourceType: "PATIENT",
    resourceId: patientId,
    organizationId: ctx.organizationId,
    metadata: {
      demographicsChanged,
      before: { sex: before.sex, dateOfBirth: before.dateOfBirth, fullName: before.fullName },
      after: { sex: data.sex, dateOfBirth: data.dateOfBirth, fullName: data.fullName },
    },
  });

  revalidatePath(`/${input.orgSlug}/clinical/patients/${patientId}`, "page");
  return { success: true as const, demographicsChanged };
}

// ── Workflow and research resolution ──────────────────────────────────────────

/**
 * The stage workflow a sample of this type runs through.
 *
 * Resolution order: the type's own workflow, then one the laboratory already
 * has by the conventional name, then a newly created default. The third branch
 * exists because registration must not be blocked on a stage design nobody has
 * been asked for yet — a clinical laboratory wants to receive specimens on day
 * one, and the three stages created here (receive, test, report) are the
 * minimum that makes the quality gate and the report panel work. They are
 * ordinary workflow rows and the administrator can rewrite them.
 */
const DEFAULT_CLINICAL_WORKFLOW_NAME = "Clinical Sample Processing";

async function resolveWorkflowId(
  ctx: OrgContext,
  sampleType: LabSampleType,
): Promise<string> {
  if (sampleType.workflowId) return sampleType.workflowId;

  const existing = await db.query.workflow.findFirst({
    where: and(
      eq(workflowTable.organizationId, ctx.organizationId),
      eq(workflowTable.name, DEFAULT_CLINICAL_WORKFLOW_NAME),
    ),
  });
  if (existing) return existing.id;

  const id = crypto.randomUUID();
  const stages: StageDefinition[] = [
    {
      key: "receive",
      name: "Receive and check",
      order: 0,
      fields: [],
      // The accept/reject quality gate: a haemolysed or insufficient specimen
      // is stopped here rather than resulted and then contradicted.
      allowReject: true,
    },
    { key: "testing", name: "Testing", order: 1, fields: [] },
    { key: "report", name: "Report", order: 2, fields: [] },
  ];

  await db.insert(workflowTable).values({
    id,
    name: DEFAULT_CLINICAL_WORKFLOW_NAME,
    description:
      "Created automatically for clinical sample registration. Receive and check is a quality gate; results are entered on the sample type's worksheet.",
    organizationId: ctx.organizationId,
    stages,
    createdBy: ctx.userId,
  });

  await logAuditEvent({
    action: "CREATE",
    resourceType: "WORKFLOW",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { name: DEFAULT_CLINICAL_WORKFLOW_NAME, auto: true },
  });

  return id;
}

/**
 * Which research clinical samples are filed under.
 *
 * Every sample in Archon belongs to a research, because that is what carries
 * its organization, its access list and its datasets. Routine clinical work is
 * not a study, so one standing research holds it — created on demand under the
 * conventional name rather than forcing a receptionist to pick one.
 */
const CLINICAL_RESEARCH_NAME = "Clinical Service";

async function resolveClinicalResearchId(ctx: OrgContext): Promise<string> {
  const existing = await db.query.project.findFirst({
    where: and(
      eq(projectTable.organizationId, ctx.organizationId),
      eq(projectTable.name, CLINICAL_RESEARCH_NAME),
    ),
  });
  if (existing) return existing.id;

  const id = crypto.randomUUID();
  await db.insert(projectTable).values({
    id,
    name: CLINICAL_RESEARCH_NAME,
    description:
      "Routine diagnostic work. Clinical samples registered against a patient visit are filed here.",
    color: "#0ea5e9",
    status: "Active",
    organizationId: ctx.organizationId,
    createdBy: ctx.userId,
  });

  await logAuditEvent({
    action: "CREATE",
    resourceType: "PROJECT",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { name: CLINICAL_RESEARCH_NAME, auto: true },
  });

  return id;
}

/** The research clinical registration will use, resolving or creating it. */
export async function getClinicalResearchAction(orgSlug: string) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };

  const projectId = await resolveClinicalResearchId(access.ctx);
  return { success: true as const, projectId };
}

// ── Registration ──────────────────────────────────────────────────────────────

export type RegisterSampleRequest = {
  sampleTypeId: string;
  collectedAt?: string | null;
  requestedTestIds?: string[];
  requestedPanelIds?: string[];
  fields?: Record<string, unknown>;
};

export type RegisterVisitInputShape = {
  orgSlug: string;
  patientId?: string | null;
  patient?: PatientFormInput | null;
  visit: {
    visitDate?: string;
    referringClinician?: string | null;
    ward?: string | null;
    clinicalNotes?: string | null;
    fields?: Record<string, unknown>;
  };
  samples: RegisterSampleRequest[];
};

export type RegisteredSample = {
  sampleId: string;
  labId: string;
  sampleTypeId: string;
  sampleTypeName: string;
};

/**
 * Register one visit and every specimen taken at it.
 *
 * The lab IDs are allocated one per specimen from the active template's
 * counter, so the urine and the blood taken from the same patient at the same
 * moment come out as consecutive numbers rather than as the same one. A
 * collision on the unique index — possible if a template changed under a
 * counter that had already passed that point — is retried with a fresh
 * accession rather than failing the registration in front of the patient.
 */
export async function registerVisitAction(input: RegisterVisitInputShape) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const projectId = await resolveClinicalResearchId(ctx);

  const parsed = registerVisitSchema.safeParse({
    patientId: input.patientId ?? null,
    patient: input.patient
      ? {
          hospitalNumber: input.patient.hospitalNumber ?? null,
          fullName: input.patient.fullName,
          sex: input.patient.sex ?? "UNKNOWN",
          dateOfBirth: input.patient.dateOfBirth ?? null,
          phone: input.patient.phone ?? null,
          email: input.patient.email ?? null,
          address: input.patient.address ?? null,
          fields: input.patient.fields ?? {},
        }
      : null,
    visit: {
      visitDate: input.visit.visitDate,
      referringClinician: input.visit.referringClinician ?? null,
      ward: input.visit.ward ?? null,
      clinicalNotes: input.visit.clinicalNotes ?? null,
      fields: input.visit.fields ?? {},
    },
    samples: input.samples.map((s) => ({
      sampleTypeId: s.sampleTypeId,
      collectedAt: s.collectedAt ?? null,
      requestedTestIds: s.requestedTestIds ?? [],
      requestedPanelIds: s.requestedPanelIds ?? [],
      fields: s.fields ?? {},
    })),
    projectId,
  });

  if (!parsed.success) {
    return {
      error: parsed.error.issues[0]?.message ?? "Invalid registration",
      details: parsed.error.flatten(),
    };
  }
  const data = parsed.data;

  if (!data.patientId && !data.patient) {
    return { error: "Either find an existing patient or enter a new one." };
  }

  // Registration is happening right now — that moment is the receipt time.
  // A collection time after it would mean the specimen was taken in the
  // future relative to when it was logged in, which is never valid.
  const receivedAt = new Date();
  for (const s of data.samples) {
    if (s.collectedAt && new Date(s.collectedAt) > receivedAt) {
      return { error: "Collection time cannot be later than the registration (receipt) time." };
    }
  }

  const template = await getActiveLabIdTemplate(ctx.organizationId);
  if (!template) {
    return {
      error: "No lab ID format has been set up yet. An administrator sets one under Settings → Laboratory.",
    };
  }

  // Every sample type named must be this laboratory's and currently accepted.
  const typeIds = [...new Set(data.samples.map((s) => s.sampleTypeId))];
  const types = await db
    .select()
    .from(labSampleType)
    .where(
      and(
        eq(labSampleType.organizationId, ctx.organizationId),
        sql`${labSampleType.id} in (${sql.join(
          typeIds.map((id) => sql`${id}`),
          sql`, `,
        )})`,
      ),
    );

  if (types.length !== typeIds.length) {
    return { error: "One of those sample types is not this laboratory's." };
  }
  const inactive = types.filter((t) => !t.active);
  if (inactive.length) {
    return {
      error: `${inactive.map((t) => t.name).join(", ")} ${inactive.length === 1 ? "is" : "are"} no longer accepted for new samples.`,
    };
  }
  const typeById = new Map(types.map((t) => [t.id, t]));

  // Validate every dynamic field before writing anything: a registration that
  // creates the patient and then fails on the third specimen's field would
  // leave a patient with no visit.
  const [patientFields, visitFields] = await Promise.all([
    getLabFields(ctx.organizationId, "PATIENT").then(toFieldLike),
    getLabFields(ctx.organizationId, "VISIT").then(toFieldLike),
  ]);

  const visitErrors = validateFieldValues(visitFields, data.visit.fields);
  if (visitErrors.length) return { error: visitErrors[0] };

  const sampleFieldsByType = new Map<string, FieldLike[]>();
  for (const typeId of typeIds) {
    const fields = toFieldLike(
      await getLabFields(ctx.organizationId, "SAMPLE", { sampleTypeId: typeId }),
    );
    sampleFieldsByType.set(typeId, fields);
  }
  for (const request of data.samples) {
    const fields = sampleFieldsByType.get(request.sampleTypeId) ?? [];
    const errors = validateFieldValues(fields, request.fields);
    if (errors.length) {
      return { error: `${typeById.get(request.sampleTypeId)?.name}: ${errors[0]}` };
    }
  }

  // Resolve the patient first — existing or new — because every later step
  // hangs off it.
  let patientId: string;
  let createdPatient = false;

  if (data.patientId) {
    const owner = await tryResourceAccess("patient", data.patientId, input.orgSlug);
    if (!owner.ok) return { error: owner.error };
    patientId = data.patientId;
  } else {
    const created = await upsertPatient(ctx, input.patient!, patientFields);
    if ("error" in created) return { error: created.error };
    patientId = created.id;
    createdPatient = true;
  }

  const visitId = crypto.randomUUID();
  await db.insert(patientVisit).values({
    id: visitId,
    organizationId: ctx.organizationId,
    patientId,
    visitDate: data.visit.visitDate ? new Date(data.visit.visitDate) : new Date(),
    referringClinician: data.visit.referringClinician?.trim() || null,
    ward: data.visit.ward?.trim() || null,
    clinicalNotes: encryptField(data.visit.clinicalNotes?.trim() || null),
    fields: coerceFieldValues(visitFields, data.visit.fields),
    createdBy: ctx.userId,
  });

  const allTests = await db
    .select()
    .from(labTest)
    .where(
      sql`${labTest.sampleTypeId} in (${sql.join(
        typeIds.map((id) => sql`${id}`),
        sql`, `,
      )})`,
    );

  const registered: RegisteredSample[] = [];

  for (const request of data.samples) {
    const sampleType = typeById.get(request.sampleTypeId)!;
    const workflowId = await resolveWorkflowId(ctx, sampleType);

    const workflowRow = await db.query.workflow.findFirst({
      where: eq(workflowTable.id, workflowId),
    });
    const stages = ((workflowRow?.stages as StageDefinition[] | undefined) ?? []).sort(
      (a, b) => a.order - b.order,
    );
    if (stages.length === 0) {
      return { error: `The workflow for ${sampleType.name} has no stages.` };
    }

    const typeTests = allTests.filter((t) => t.sampleTypeId === sampleType.id);
    const requested = expandPanels(typeTests, request.requestedPanelIds, request.requestedTestIds);

    const metadata: Record<string, unknown> = {
      ...coerceFieldValues(sampleFieldsByType.get(request.sampleTypeId) ?? [], request.fields),
      [REQUESTED_TESTS_KEY]: requested,
    };

    const sampleId = crypto.randomUUID();
    let labId = "";

    // Retry rather than fail: the counter makes duplicates very unlikely, and
    // the one way to get one — a template edited back over ground a counter has
    // already covered — is an administrative act that must not cost a patient
    // their registration.
    for (let attempt = 0; attempt < 5; attempt++) {
      const accession = await allocateAccession(ctx.organizationId, template);
      labId = renderLabId({
        template,
        sampleTypeAbbreviation: sampleType.abbreviation,
        accession,
      });

      try {
        await db.insert(sampleTable).values({
          id: sampleId,
          externalId: labId,
          projectId: data.projectId,
          visitId,
          sampleTypeId: sampleType.id,
          collectedAt: request.collectedAt ? new Date(request.collectedAt) : null,
          folderId: null,
          workflowId,
          currentStage: stages[0].key,
          status: "IN_PROGRESS",
          metadata,
          assignedTo: null,
          createdBy: ctx.userId,
        });
        break;
      } catch (error) {
        const duplicate = error instanceof Error && error.message.includes("unique");
        if (!duplicate || attempt === 4) {
          console.error("Failed to register sample:", error);
          return {
            error: duplicate
              ? `Could not allocate a free lab ID for ${sampleType.name}. Check the ID template under Settings → Laboratory.`
              : `Failed to register the ${sampleType.name} sample.`,
          };
        }
      }
    }

    await db.insert(sampleStage).values(
      stages.map((stage) => ({
        id: crypto.randomUUID(),
        sampleId,
        stageKey: stage.key,
        status: "PENDING" as const,
        data: {},
      })),
    );

    registered.push({
      sampleId,
      labId,
      sampleTypeId: sampleType.id,
      sampleTypeName: sampleType.name,
    });
  }

  if (createdPatient) {
    await logAuditEvent({
      action: "REGISTER_PATIENT",
      resourceType: "PATIENT",
      resourceId: patientId,
      organizationId: ctx.organizationId,
      metadata: { hospitalNumber: input.patient?.hospitalNumber ?? null },
    });
  }

  await logAuditEvent({
    action: "CREATE_VISIT",
    resourceType: "PATIENT_VISIT",
    resourceId: visitId,
    organizationId: ctx.organizationId,
    metadata: { patientId, sampleCount: registered.length },
  });

  await logAuditEvent({
    action: "REGISTER_SAMPLES",
    resourceType: "PATIENT_VISIT",
    resourceId: visitId,
    organizationId: ctx.organizationId,
    metadata: {
      labIds: registered.map((r) => r.labId),
      sampleTypes: registered.map((r) => r.sampleTypeName),
    },
  });

  for (const row of registered) {
    await fireWebhookEvent(ctx.organizationId, "sample.created", {
      sampleId: row.sampleId,
      externalId: row.labId,
      projectId: data.projectId,
      sampleType: row.sampleTypeName,
      visitId,
    });
  }

  revalidatePath(`/${input.orgSlug}/clinical`, "page");
  revalidatePath(`/${input.orgSlug}/clinical/patients/${patientId}`, "page");
  revalidatePath(`/${input.orgSlug}/samples`, "page");

  return { success: true as const, patientId, visitId, samples: registered };
}

/**
 * Add more specimens to a visit already open.
 *
 * A clinician who asks for a blood culture an hour after the urine went in is
 * adding to the same attendance, not creating a second one — and the samples
 * should share the visit so the two results read as one episode.
 */
export async function addSamplesToVisitAction(input: {
  orgSlug: string;
  visitId: string;
  samples: RegisterSampleRequest[];
}) {
  const access = await tryResourceWrite("patientVisit", input.visitId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };

  const visit = await db.query.patientVisit.findFirst({
    where: eq(patientVisit.id, input.visitId),
  });
  if (!visit) return { error: "Visit not found" };

  // Re-uses registration wholesale rather than duplicating the ID allocation,
  // then re-parents the new samples onto the existing visit. The alternative —
  // a second copy of the allocate-render-insert-retry loop — is the kind of
  // duplication that drifts.
  const result = await registerVisitAction({
    orgSlug: input.orgSlug,
    patientId: visit.patientId,
    visit: {
      visitDate: visit.visitDate.toISOString(),
      referringClinician: visit.referringClinician,
      ward: visit.ward,
      clinicalNotes: visit.clinicalNotes,
      fields: visit.fields as Record<string, unknown>,
    },
    samples: input.samples,
  });

  if (!("success" in result) || !result.success) return result;

  await db
    .update(sampleTable)
    .set({ visitId: input.visitId, updatedAt: new Date() })
    .where(eq(sampleTable.visitId, result.visitId));

  // The throwaway visit created a moment ago now holds nothing.
  await db.delete(patientVisit).where(eq(patientVisit.id, result.visitId));

  revalidatePath(`/${input.orgSlug}/clinical/patients/${visit.patientId}`, "page");
  return { ...result, visitId: input.visitId };
}

export async function updateVisitAction(
  visitId: string,
  input: {
    orgSlug: string;
    referringClinician?: string | null;
    ward?: string | null;
    clinicalNotes?: string | null;
    fields?: Record<string, unknown>;
  },
) {
  const access = await tryResourceWrite("patientVisit", visitId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const before = await db.query.patientVisit.findFirst({ where: eq(patientVisit.id, visitId) });
  if (!before) return { error: "Visit not found" };

  const parsed = visitSchema.safeParse({
    referringClinician: input.referringClinician ?? null,
    ward: input.ward ?? null,
    clinicalNotes: input.clinicalNotes ?? null,
    fields: input.fields ?? {},
  });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Invalid visit" };

  const visitFields = toFieldLike(
    await getLabFields(ctx.organizationId, "VISIT", { activeOnly: false }),
  );
  const errors = validateFieldValues(visitFields.filter((f) => f.required), parsed.data.fields);
  if (errors.length) return { error: errors[0] };

  await db
    .update(patientVisit)
    .set({
      referringClinician: parsed.data.referringClinician?.trim() || null,
      ward: parsed.data.ward?.trim() || null,
      clinicalNotes: encryptField(parsed.data.clinicalNotes?.trim() || null),
      fields: coerceFieldValues(visitFields, parsed.data.fields),
      updatedAt: new Date(),
    })
    .where(eq(patientVisit.id, visitId));

  await logAuditEvent({
    action: "UPDATE_VISIT",
    resourceType: "PATIENT_VISIT",
    resourceId: visitId,
    organizationId: ctx.organizationId,
    metadata: { patientId: before.patientId },
  });

  revalidatePath(`/${input.orgSlug}/clinical/patients/${before.patientId}`, "page");
  return { success: true as const };
}

/**
 * How many clinical samples exist with no sample type — i.e. registered before
 * the type was configured, or imported. Surfaced on the worklist so they are
 * not silently invisible.
 */
export async function countUntypedClinicalSamplesAction(orgSlug: string) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardClinical(access.ctx);
  if (denied) return { error: denied };

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(sampleTable)
    .innerJoin(patientVisit, eq(sampleTable.visitId, patientVisit.id))
    .where(
      and(
        eq(patientVisit.organizationId, access.ctx.organizationId),
        isNull(sampleTable.sampleTypeId),
      ),
    );

  return { success: true as const, count: row?.count ?? 0 };
}
