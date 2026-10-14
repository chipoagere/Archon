"use server";

/**
 * The dynamic field registry.
 *
 * This is the module that answers "Archon only supports text and number
 * fields". A laboratory administrator creates, edits, reorders and retires the
 * questions their forms ask; nothing in the application code knows what those
 * questions are.
 *
 * Two rules hold throughout:
 *
 *   1. **Deactivate, never delete, a field that has been used.** Historical
 *      records carry values keyed by a field's id. Deleting the definition
 *      would leave those values unlabelled — data that exists but can no
 *      longer be read, which is the one outcome a notebook must never produce.
 *   2. **Changing a field's type is refused once it has data.** A number field
 *      that becomes a dropdown would make every number already recorded under
 *      it an invalid option. The admin is told to retire it and add a new one,
 *      which is also what leaves an honest trail of the change.
 */

import { revalidatePath } from "next/cache";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  labFieldDefinition,
  labSampleType,
  patient as patientTable,
  patientVisit,
  sample as sampleTable,
  type LabFieldScope,
} from "@/src/lib/db/schema";
import {
  isResearchScoped,
  tryResourceWrite,
  tryWriteAccess,
  type OrgContext,
} from "@/src/lib/auth/access";
import { labFieldSchema } from "@/src/lib/validations/lab";
import { getAllLabFields, getLabField } from "@/src/lib/db/queries/lab-config";
import { fieldTypeMeta } from "@/src/lib/lab/field-types";
import { logAuditEvent } from "./audit";

function isManager(role: string) {
  return role === "owner" || role === "admin";
}

/**
 * The field registry describes the laboratory's own practice, so it is closed
 * to somebody who is here only for a named study — and to an ordinary member,
 * because a field added mid-week changes what every colleague is asked for.
 */
function guardAdmin(ctx: OrgContext): string | null {
  if (isResearchScoped(ctx)) return "This is part of the laboratory's own configuration.";
  if (!isManager(ctx.role)) {
    return "Only an owner or administrator may change the laboratory's data-entry fields.";
  }
  return null;
}

function revalidateConfig(orgSlug: string) {
  revalidatePath(`/${orgSlug}/settings/lab`, "page");
  revalidatePath(`/${orgSlug}/clinical`, "page");
  revalidatePath(`/${orgSlug}/clinical/register`, "page");
}

/** How many saved records carry a value for this field. */
async function countFieldUsage(
  scope: LabFieldScope,
  organizationId: string,
  fieldId: string,
): Promise<number> {
  // `?` is the jsonb key-exists operator: the question is whether the field was
  // ever answered, which is not the same as whether it currently has a value.
  if (scope === "PATIENT") {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(patientTable)
      .where(
        and(
          eq(patientTable.organizationId, organizationId),
          sql`${patientTable.fields} ? ${fieldId}`,
        ),
      );
    return row?.count ?? 0;
  }

  if (scope === "VISIT") {
    const [row] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(patientVisit)
      .where(
        and(
          eq(patientVisit.organizationId, organizationId),
          sql`${patientVisit.fields} ? ${fieldId}`,
        ),
      );
    return row?.count ?? 0;
  }

  const [row] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(sampleTable)
    .where(sql`${sampleTable.metadata} ? ${fieldId}`);
  return row?.count ?? 0;
}

export async function listLabFieldsAction(orgSlug: string) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const fields = await getAllLabFields(access.ctx.organizationId);
  return { success: true as const, fields };
}

export type LabFieldFormInput = {
  orgSlug: string;
  scope: LabFieldScope;
  sampleTypeId?: string | null;
  label: string;
  fieldType: string;
  config?: Record<string, unknown>;
  required?: boolean;
};

export async function createLabFieldAction(input: LabFieldFormInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const parsed = labFieldSchema.safeParse({
    scope: input.scope,
    sampleTypeId: input.sampleTypeId ?? null,
    label: input.label,
    fieldType: input.fieldType,
    config: input.config ?? {},
    required: input.required ?? false,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid field", details: parsed.error.flatten() };
  }

  const data = parsed.data;

  const configError = checkConfigComplete(data.fieldType, data.config);
  if (configError) return { error: configError };

  // A sample-type-specific field must name a sample type that is actually this
  // laboratory's — passing another tenant's id would otherwise file a field
  // under a type the caller cannot see.
  if (data.sampleTypeId) {
    const owner = await tryResourceWrite("labSampleType", data.sampleTypeId, input.orgSlug);
    if (!owner.ok) return { error: owner.error };
    if (data.scope !== "SAMPLE") {
      return { error: "Only a sample field can be narrowed to one sample type." };
    }
  }

  const [{ nextPosition }] = await db
    .select({ nextPosition: sql<number>`coalesce(max(${labFieldDefinition.position}), -1) + 1` })
    .from(labFieldDefinition)
    .where(
      and(
        eq(labFieldDefinition.organizationId, ctx.organizationId),
        eq(labFieldDefinition.scope, data.scope),
      ),
    );

  const id = crypto.randomUUID();
  await db.insert(labFieldDefinition).values({
    id,
    organizationId: ctx.organizationId,
    scope: data.scope,
    sampleTypeId: data.sampleTypeId ?? null,
    label: data.label.trim(),
    fieldType: data.fieldType,
    config: data.config,
    required: data.required,
    position: nextPosition,
    active: true,
    createdBy: ctx.userId,
  });

  await logAuditEvent({
    action: "CREATE_LAB_FIELD",
    resourceType: "LAB_FIELD",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { label: data.label, fieldType: data.fieldType, scope: data.scope },
  });

  revalidateConfig(input.orgSlug);
  return { success: true as const, id };
}

/**
 * A type whose configuration is incomplete would render an unusable control —
 * a dropdown with nothing to choose, an auto field with no rule. Caught here
 * rather than at render time so the admin is told at the moment they can fix it.
 */
function checkConfigComplete(
  fieldType: string,
  config: Record<string, unknown>,
): string | null {
  if (fieldType === "SELECT" || fieldType === "MULTISELECT") {
    const options = (config.options as string[] | undefined) ?? [];
    if (options.length === 0) return "A dropdown needs at least one option.";
    const unique = new Set(options.map((o) => o.trim().toLowerCase()));
    if (unique.size !== options.length) return "Two options cannot be the same.";
  }
  if (fieldType === "AUTO" && !config.autoRule) {
    return "An auto-generated field needs a rule saying what fills it.";
  }
  if (
    typeof config.min === "number" &&
    typeof config.max === "number" &&
    config.min > config.max
  ) {
    return "The minimum is above the maximum.";
  }
  return null;
}

export async function updateLabFieldAction(
  fieldId: string,
  input: Omit<LabFieldFormInput, "scope"> & { scope?: LabFieldScope },
) {
  const access = await tryResourceWrite("labFieldDefinition", fieldId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const existing = await getLabField(fieldId);
  if (!existing) return { error: "Field not found" };

  const parsed = labFieldSchema.safeParse({
    scope: existing.scope,
    sampleTypeId: input.sampleTypeId ?? existing.sampleTypeId,
    label: input.label,
    fieldType: input.fieldType,
    config: input.config ?? {},
    required: input.required ?? existing.required,
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid field", details: parsed.error.flatten() };
  }
  const data = parsed.data;

  const configError = checkConfigComplete(data.fieldType, data.config);
  if (configError) return { error: configError };

  if (data.fieldType !== existing.fieldType) {
    const used = await countFieldUsage(existing.scope, ctx.organizationId, fieldId);
    if (used > 0) {
      return {
        error: `"${existing.label}" has been answered on ${used} record${used === 1 ? "" : "s"}, so its type can no longer change — the values already recorded would stop being valid. Deactivate it and add a replacement instead.`,
      };
    }
  }

  // Narrowing a dropdown is the quiet version of the same problem: an option
  // that has been chosen cannot simply disappear from the definition.
  if (
    (data.fieldType === "SELECT" || data.fieldType === "MULTISELECT") &&
    existing.config.options?.length
  ) {
    const kept = new Set(data.config.options ?? []);
    const removed = existing.config.options.filter((o) => !kept.has(o));
    if (removed.length) {
      const used = await countFieldUsage(existing.scope, ctx.organizationId, fieldId);
      if (used > 0) {
        return {
          error: `Removing ${removed.join(", ")} would orphan answers already recorded under "${existing.label}". Add options freely; to stop one being offered, rename the field and add a new one.`,
        };
      }
    }
  }

  await db
    .update(labFieldDefinition)
    .set({
      label: data.label.trim(),
      fieldType: data.fieldType,
      config: data.config,
      required: data.required,
      sampleTypeId: data.sampleTypeId ?? null,
      updatedAt: new Date(),
    })
    .where(eq(labFieldDefinition.id, fieldId));

  await logAuditEvent({
    action: "UPDATE_LAB_FIELD",
    resourceType: "LAB_FIELD",
    resourceId: fieldId,
    organizationId: ctx.organizationId,
    metadata: {
      label: data.label,
      before: { label: existing.label, fieldType: existing.fieldType, required: existing.required },
      after: { label: data.label, fieldType: data.fieldType, required: data.required },
    },
  });

  revalidateConfig(input.orgSlug);
  return { success: true as const };
}

/**
 * Retire a field, or bring it back.
 *
 * The record it was collected on keeps the value either way. This is the
 * "deactivate without deleting historical data" requirement, and it is why
 * there is no delete action for a field that has been used.
 */
export async function setLabFieldActiveAction(
  fieldId: string,
  active: boolean,
  orgSlug: string,
) {
  const access = await tryResourceWrite("labFieldDefinition", fieldId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const existing = await getLabField(fieldId);
  if (!existing) return { error: "Field not found" };

  await db
    .update(labFieldDefinition)
    .set({ active, updatedAt: new Date() })
    .where(eq(labFieldDefinition.id, fieldId));

  await logAuditEvent({
    action: "DEACTIVATE_LAB_FIELD",
    resourceType: "LAB_FIELD",
    resourceId: fieldId,
    organizationId: access.ctx.organizationId,
    metadata: { label: existing.label, active },
  });

  revalidateConfig(orgSlug);
  return { success: true as const };
}

/**
 * Delete a field outright. Permitted only while nothing has answered it —
 * which is the case the admin actually wants it for: a field added by mistake
 * five minutes ago.
 */
export async function deleteLabFieldAction(fieldId: string, orgSlug: string) {
  const access = await tryResourceWrite("labFieldDefinition", fieldId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const existing = await getLabField(fieldId);
  if (!existing) return { error: "Field not found" };

  const used = await countFieldUsage(existing.scope, access.ctx.organizationId, fieldId);
  if (used > 0) {
    return {
      error: `"${existing.label}" has been answered on ${used} record${used === 1 ? "" : "s"}. Deactivate it instead — deleting it would leave those answers with no label.`,
    };
  }

  await db.delete(labFieldDefinition).where(eq(labFieldDefinition.id, fieldId));

  await logAuditEvent({
    action: "UPDATE_LAB_FIELD",
    resourceType: "LAB_FIELD",
    resourceId: fieldId,
    organizationId: access.ctx.organizationId,
    metadata: { label: existing.label, deleted: true },
  });

  revalidateConfig(orgSlug);
  return { success: true as const };
}

/**
 * Put the fields of one scope in a new order.
 *
 * Takes the complete ordered list rather than a move instruction: a drag that
 * lands between two fields is one new arrangement, and sending the whole
 * arrangement means two administrators reordering at once cannot interleave
 * into a third order neither of them chose.
 */
export async function reorderLabFieldsAction(
  orgSlug: string,
  scope: LabFieldScope,
  orderedIds: string[],
) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  if (orderedIds.length === 0) return { success: true as const };

  const owned = await db
    .select({ id: labFieldDefinition.id })
    .from(labFieldDefinition)
    .where(
      and(
        eq(labFieldDefinition.organizationId, ctx.organizationId),
        eq(labFieldDefinition.scope, scope),
        inArray(labFieldDefinition.id, orderedIds),
      ),
    );

  if (owned.length !== orderedIds.length) {
    return { error: "That list contains a field which is not part of this form." };
  }

  await db.transaction(async (tx) => {
    for (const [index, id] of orderedIds.entries()) {
      await tx
        .update(labFieldDefinition)
        .set({ position: index, updatedAt: new Date() })
        .where(eq(labFieldDefinition.id, id));
    }
  });

  await logAuditEvent({
    action: "REORDER_LAB_FIELDS",
    resourceType: "LAB_FIELD",
    resourceId: scope,
    organizationId: ctx.organizationId,
    metadata: { scope, count: orderedIds.length },
  });

  revalidateConfig(orgSlug);
  return { success: true as const };
}

/**
 * Create the fields a clinical laboratory almost always wants, in one click.
 *
 * Seed data, not built-in behaviour: every row it writes is an ordinary
 * `labFieldDefinition` the administrator can rename, retype, reorder or retire
 * afterwards. It exists because an empty registry is a cold start, not because
 * Archon has an opinion about what a patient form contains.
 */
export async function seedStarterFieldsAction(orgSlug: string) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const existing = await getAllLabFields(ctx.organizationId);
  if (existing.length > 0) {
    return { error: "This laboratory already has fields defined." };
  }

  const starters: {
    scope: LabFieldScope;
    label: string;
    fieldType: Parameters<typeof fieldTypeMeta>[0];
    config?: Record<string, unknown>;
    required?: boolean;
  }[] = [
    { scope: "PATIENT", label: "Next of kin", fieldType: "TEXT", config: { maxLength: 120 } },
    {
      scope: "PATIENT",
      label: "Pregnant",
      fieldType: "CHECKBOX",
      config: { helpText: "Affects the reference range applied to several tests." },
    },
    {
      scope: "VISIT",
      label: "Priority",
      fieldType: "SELECT",
      config: { options: ["Routine", "Urgent", "Stat"] },
      required: true,
    },
    { scope: "VISIT", label: "Provisional diagnosis", fieldType: "TEXTAREA", config: { maxLength: 1000 } },
    {
      scope: "SAMPLE",
      label: "Date and time of collection",
      fieldType: "DATETIME",
      config: { dateRange: "past" },
      required: true,
    },
    { scope: "SAMPLE", label: "Collected by", fieldType: "TEXT", config: { maxLength: 120 } },
    {
      scope: "SAMPLE",
      label: "Specimen condition on receipt",
      fieldType: "SELECT",
      config: { options: ["Satisfactory", "Haemolysed", "Clotted", "Insufficient", "Leaking"] },
    },
  ];

  const byScope: Record<string, number> = {};
  const rows = starters.map((s) => {
    const position = byScope[s.scope] ?? 0;
    byScope[s.scope] = position + 1;
    return {
      id: crypto.randomUUID(),
      organizationId: ctx.organizationId,
      scope: s.scope,
      sampleTypeId: null,
      label: s.label,
      fieldType: s.fieldType,
      config: s.config ?? {},
      required: s.required ?? false,
      position,
      active: true,
      createdBy: ctx.userId,
    };
  });

  await db.insert(labFieldDefinition).values(rows);

  await logAuditEvent({
    action: "CREATE_LAB_FIELD",
    resourceType: "LAB_FIELD",
    resourceId: "starter-set",
    organizationId: ctx.organizationId,
    metadata: { count: rows.length, seeded: true },
  });

  revalidateConfig(orgSlug);
  return { success: true as const, created: rows.length };
}

/** The sample types a field may be narrowed to, for the field editor. */
export async function listSampleTypeOptionsAction(orgSlug: string) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const types = await db
    .select({ id: labSampleType.id, name: labSampleType.name })
    .from(labSampleType)
    .where(
      and(
        eq(labSampleType.organizationId, access.ctx.organizationId),
        eq(labSampleType.active, true),
      ),
    )
    .orderBy(asc(labSampleType.position));

  return { success: true as const, types };
}
