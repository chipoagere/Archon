"use server";

/**
 * Lab ID templates, and the accession allocation that makes an ID unique.
 *
 * The template itself is an admin-only configuration object — see
 * `src/lib/lab/lab-id.ts` for the token language and the pure rendering. What
 * lives here that cannot live there is `allocateAccession`, because uniqueness
 * is a property of the database, not of a string.
 */

import { revalidatePath } from "next/cache";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { labIdCounter, labIdTemplate, type AccessionReset, type LabIdTemplate } from "@/src/lib/db/schema";
import {
  isResearchScoped,
  tryResourceWrite,
  tryWriteAccess,
  type OrgContext,
} from "@/src/lib/auth/access";
import { labIdTemplateSchema } from "@/src/lib/validations/lab";
import {
  counterScopeKey,
  previewLabId,
  renderLabId,
  validateTemplate,
  type LabIdTemplateLike,
} from "@/src/lib/lab/lab-id";
import { getActiveLabIdTemplate, getLabIdTemplates } from "@/src/lib/db/queries/lab-config";
import { logAuditEvent } from "./audit";

function guardAdmin(ctx: OrgContext): string | null {
  if (isResearchScoped(ctx)) return "This is part of the laboratory's own configuration.";
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return "Only an owner or administrator may change how sample IDs are formed.";
  }
  return null;
}

/**
 * Take the next accession number for a template.
 *
 * One statement, atomic, no read-then-write. Two receptionists registering at
 * the same instant get consecutive numbers rather than the same one, which is
 * the whole requirement: in a clinical laboratory a duplicate lab number means
 * two patients' results filed under one identity.
 *
 * Exported because the registration action calls it; it is not a server action
 * in its own right and carries no authorization of its own, because its only
 * caller has already established one.
 */
export async function allocateAccession(
  organizationId: string,
  template: Pick<LabIdTemplate, "id" | "accessionReset">,
  at: Date = new Date(),
): Promise<number> {
  const scopeKey = counterScopeKey(template.id, template.accessionReset as AccessionReset, at);

  const [row] = await db
    .insert(labIdCounter)
    .values({
      id: crypto.randomUUID(),
      organizationId,
      scopeKey,
      value: 1,
      updatedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [labIdCounter.organizationId, labIdCounter.scopeKey],
      set: { value: sql`${labIdCounter.value} + 1`, updatedAt: new Date() },
    })
    .returning({ value: labIdCounter.value });

  if (!row) throw new Error("Failed to allocate an accession number");
  return row.value;
}

/** What the next ID will actually be, without consuming a number. */
export async function peekNextAccession(
  organizationId: string,
  template: Pick<LabIdTemplate, "id" | "accessionReset">,
  at: Date = new Date(),
): Promise<number> {
  const scopeKey = counterScopeKey(template.id, template.accessionReset as AccessionReset, at);
  const row = await db.query.labIdCounter.findFirst({
    where: and(eq(labIdCounter.organizationId, organizationId), eq(labIdCounter.scopeKey, scopeKey)),
  });
  return (row?.value ?? 0) + 1;
}

export async function listLabIdTemplatesAction(orgSlug: string) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const templates = await getLabIdTemplates(access.ctx.organizationId);
  const active = templates.find((t) => t.active) ?? null;

  return {
    success: true as const,
    templates,
    nextAccession: active
      ? await peekNextAccession(access.ctx.organizationId, active)
      : 1,
  };
}

export type LabIdTemplateFormInput = {
  orgSlug: string;
  name: string;
  pattern: string;
  labShortName?: string | null;
  customText?: string | null;
  dateFormat?: string;
  accessionDigits?: number;
  accessionReset?: string;
  /** Make it the template new samples are numbered with. */
  activate?: boolean;
};

function parseTemplateInput(input: LabIdTemplateFormInput) {
  const parsed = labIdTemplateSchema.safeParse({
    name: input.name,
    pattern: input.pattern,
    labShortName: input.labShortName ?? null,
    customText: input.customText ?? null,
    dateFormat: input.dateFormat ?? "YYYYMMDD",
    accessionDigits: input.accessionDigits ?? 5,
    accessionReset: input.accessionReset ?? "YEARLY",
  });
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message ?? "Invalid template" } as const;
  }

  // The token-level rules — a missing {Accession}, an unrecognised token, a
  // {LabName} with no short name — live in the pure module so the builder can
  // apply exactly the same rules live as the server applies on save.
  const problems = validateTemplate(parsed.data as LabIdTemplateLike);
  if (problems.length) return { error: problems[0].message } as const;

  return { data: parsed.data } as const;
}

export async function createLabIdTemplateAction(input: LabIdTemplateFormInput) {
  const access = await tryWriteAccess(input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const parsed = parseTemplateInput(input);
  if ("error" in parsed) return { error: parsed.error };
  const data = parsed.data;

  const id = crypto.randomUUID();
  const existing = await getLabIdTemplates(ctx.organizationId);
  // The first template a laboratory writes is the one it wants used; asking
  // them to then go and activate it would be a step with no decision in it.
  const shouldActivate = input.activate ?? existing.length === 0;

  await db.transaction(async (tx) => {
    if (shouldActivate) {
      await tx
        .update(labIdTemplate)
        .set({ active: false, updatedAt: new Date() })
        .where(eq(labIdTemplate.organizationId, ctx.organizationId));
    }
    await tx.insert(labIdTemplate).values({
      id,
      organizationId: ctx.organizationId,
      name: data.name.trim(),
      pattern: data.pattern.trim(),
      labShortName: data.labShortName?.trim() || null,
      customText: data.customText?.trim() || null,
      dateFormat: data.dateFormat,
      accessionDigits: data.accessionDigits,
      accessionReset: data.accessionReset,
      active: shouldActivate,
      createdBy: ctx.userId,
    });
  });

  await logAuditEvent({
    action: "CREATE_LAB_ID_TEMPLATE",
    resourceType: "LAB_ID_TEMPLATE",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: { name: data.name, pattern: data.pattern, active: shouldActivate },
  });

  revalidatePath(`/${input.orgSlug}/settings/lab`, "page");
  return { success: true as const, id, example: previewLabId(data as LabIdTemplateLike) };
}

/**
 * Edit a template.
 *
 * Editing changes how *future* IDs are formed and never rewrites one already
 * issued — the IDs live on their samples as plain text, so there is nothing to
 * rewrite even in principle. That is the point of the design, not an accident
 * of it.
 */
export async function updateLabIdTemplateAction(
  templateId: string,
  input: LabIdTemplateFormInput,
) {
  const access = await tryResourceWrite("labIdTemplate", templateId, input.orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const parsed = parseTemplateInput(input);
  if ("error" in parsed) return { error: parsed.error };
  const data = parsed.data;

  const before = await db.query.labIdTemplate.findFirst({
    where: eq(labIdTemplate.id, templateId),
  });
  if (!before) return { error: "Template not found" };

  await db
    .update(labIdTemplate)
    .set({
      name: data.name.trim(),
      pattern: data.pattern.trim(),
      labShortName: data.labShortName?.trim() || null,
      customText: data.customText?.trim() || null,
      dateFormat: data.dateFormat,
      accessionDigits: data.accessionDigits,
      accessionReset: data.accessionReset,
      updatedAt: new Date(),
    })
    .where(eq(labIdTemplate.id, templateId));

  await logAuditEvent({
    action: "UPDATE_LAB_ID_TEMPLATE",
    resourceType: "LAB_ID_TEMPLATE",
    resourceId: templateId,
    organizationId: ctx.organizationId,
    metadata: {
      before: { pattern: before.pattern, accessionDigits: before.accessionDigits, accessionReset: before.accessionReset },
      after: { pattern: data.pattern, accessionDigits: data.accessionDigits, accessionReset: data.accessionReset },
    },
  });

  revalidatePath(`/${input.orgSlug}/settings/lab`, "page");
  return { success: true as const };
}

export async function activateLabIdTemplateAction(templateId: string, orgSlug: string) {
  const access = await tryResourceWrite("labIdTemplate", templateId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };
  const { ctx } = access;

  const target = await db.query.labIdTemplate.findFirst({
    where: eq(labIdTemplate.id, templateId),
  });
  if (!target) return { error: "Template not found" };

  await db.transaction(async (tx) => {
    await tx
      .update(labIdTemplate)
      .set({ active: false, updatedAt: new Date() })
      .where(eq(labIdTemplate.organizationId, ctx.organizationId));
    await tx
      .update(labIdTemplate)
      .set({ active: true, updatedAt: new Date() })
      .where(eq(labIdTemplate.id, templateId));
  });

  await logAuditEvent({
    action: "ACTIVATE_LAB_ID_TEMPLATE",
    resourceType: "LAB_ID_TEMPLATE",
    resourceId: templateId,
    organizationId: ctx.organizationId,
    metadata: { name: target.name, pattern: target.pattern },
  });

  revalidatePath(`/${orgSlug}/settings/lab`, "page");
  return { success: true as const };
}

export async function deleteLabIdTemplateAction(templateId: string, orgSlug: string) {
  const access = await tryResourceWrite("labIdTemplate", templateId, orgSlug);
  if (!access.ok) return { error: access.error };
  const denied = guardAdmin(access.ctx);
  if (denied) return { error: denied };

  const target = await db.query.labIdTemplate.findFirst({
    where: eq(labIdTemplate.id, templateId),
  });
  if (!target) return { error: "Template not found" };
  if (target.active) {
    return { error: "This is the template in use. Activate another one first." };
  }

  await db.delete(labIdTemplate).where(eq(labIdTemplate.id, templateId));

  await logAuditEvent({
    action: "UPDATE_LAB_ID_TEMPLATE",
    resourceType: "LAB_ID_TEMPLATE",
    resourceId: templateId,
    organizationId: access.ctx.organizationId,
    metadata: { name: target.name, deleted: true },
  });

  revalidatePath(`/${orgSlug}/settings/lab`, "page");
  return { success: true as const };
}

/**
 * The exact next ID this laboratory would issue, read live.
 *
 * Distinct from `previewLabId`, which shows the admin an illustrative number
 * while they type. This one reads the counter so the registration page can
 * tell a receptionist what the specimen is about to be called — without
 * consuming it, which is why it is a peek and the allocation is separate.
 */
export async function previewNextLabIdAction(
  orgSlug: string,
  sampleTypeAbbreviation?: string,
) {
  const access = await tryWriteAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  if (isResearchScoped(access.ctx)) {
    return { error: "This is part of the laboratory's own configuration." };
  }

  const template = await getActiveLabIdTemplate(access.ctx.organizationId);
  if (!template) {
    return { success: true as const, template: null, nextId: null, nextAccession: null };
  }

  const accession = await peekNextAccession(access.ctx.organizationId, template);
  return {
    success: true as const,
    template,
    nextAccession: accession,
    nextId: renderLabId({
      template,
      sampleTypeAbbreviation: sampleTypeAbbreviation ?? null,
      accession,
    }),
  };
}
