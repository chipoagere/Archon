"use server";

import { revalidatePath } from "next/cache";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { complianceAiFinding } from "@/src/lib/db/schema";
import { checkEntitlement, requireRole, tryOrgAccess, tryWriteAccess } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";
import { isAiEnabled, env } from "@/src/lib/env";
import { runAiComplianceScan } from "@/src/lib/compliance/ai-scan";
import { modelFor, describeAiError } from "@/src/lib/ai/openrouter";
import { logAuditEvent } from "./audit";

/**
 * Run an AI compliance scan.
 *
 * Restricted to admins, unlike the deterministic sweep which any member can
 * trigger — a deterministic sweep only measures, but this sends laboratory
 * content (in cloud mode) to an external model, which is a decision an
 * administrator should be making, not every member incidentally.
 */
export async function runAiComplianceScanAction(orgSlug: string) {
  const auth = await tryWriteAccess(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  try {
    requireRole(ctx, "owner", "admin");
  } catch {
    return { success: false as const, error: "Running an AI scan requires the owner or admin role." };
  }

  const gate = checkEntitlement(ctx, FEATURES.ACCREDITATION);
  if (!gate.ok) return { success: false as const, error: gate.error };

  if (!isAiEnabled()) {
    return {
      success: false as const,
      error: "The AI assistant is not configured for this deployment. Set it up in Settings first.",
    };
  }

  try {
    const result = await runAiComplianceScan(ctx.organizationId);

    for (const finding of result.findings) {
      await db
        .insert(complianceAiFinding)
        .values({
          id: crypto.randomUUID(),
          organizationId: ctx.organizationId,
          sourceType: finding.sourceType,
          sourceId: finding.sourceId,
          sourceLabel: finding.sourceLabel,
          severity: finding.severity,
          title: finding.title,
          summary: finding.summary,
          frameworkCodes: finding.frameworkCodes,
          model: result.model,
          status: "open",
        })
        .onConflictDoUpdate({
          target: [
            complianceAiFinding.organizationId,
            complianceAiFinding.sourceType,
            complianceAiFinding.sourceId,
            complianceAiFinding.title,
          ],
          // A finding that reappears on re-scan is worth re-surfacing even if a
          // human had dismissed the earlier one — the underlying text may have
          // changed and still trips the same concern.
          set: {
            summary: finding.summary,
            severity: finding.severity,
            frameworkCodes: finding.frameworkCodes,
            model: result.model,
            status: "open",
            dismissedBy: null,
            dismissedAt: null,
            updatedAt: new Date(),
          },
        });
    }

    // What was sent where is exactly the kind of event an assessor asks about
    // when AI touches laboratory content — recorded regardless of AI_MODE.
    await logAuditEvent({
      action: "AI_COMPLIANCE_SCAN",
      resourceType: "COMPLIANCE_AI_FINDING",
      resourceId: ctx.organizationId,
      organizationId: ctx.organizationId,
      metadata: {
        itemsScanned: result.itemsScanned,
        findingsCount: result.findings.length,
        model: result.model,
        aiMode: env.AI_MODE,
      },
    });

    revalidatePath(`/${orgSlug}/compliance`);

    return { success: true as const, itemsScanned: result.itemsScanned, findingsCount: result.findings.length };
  } catch (error) {
    const described = describeAiError(error);
    return { success: false as const, error: described.message };
  }
}

/** Dismiss a finding. Does not delete it — a re-scan can still resurface it if the underlying text still trips the same concern. */
export async function dismissAiFindingAction(orgSlug: string, findingId: string) {
  const auth = await tryWriteAccess(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  const [existing] = await db
    .select({ id: complianceAiFinding.id })
    .from(complianceAiFinding)
    .where(and(eq(complianceAiFinding.id, findingId), eq(complianceAiFinding.organizationId, ctx.organizationId)))
    .limit(1);
  if (!existing) return { success: false as const, error: "Finding not found." };

  await db
    .update(complianceAiFinding)
    .set({ status: "dismissed", dismissedBy: ctx.userId, dismissedAt: new Date() })
    .where(eq(complianceAiFinding.id, findingId));

  revalidatePath(`/${orgSlug}/compliance`);
  return { success: true as const };
}

export async function getAiFindingsAction(orgSlug: string) {
  const auth = await tryOrgAccess(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error, findings: [] };
  const { ctx } = auth;

  const findings = await db.query.complianceAiFinding.findMany({
    where: eq(complianceAiFinding.organizationId, ctx.organizationId),
    orderBy: desc(complianceAiFinding.createdAt),
    limit: 100,
  });

  return {
    success: true as const,
    findings,
    aiEnabled: isAiEnabled(),
    aiMode: env.AI_MODE,
    model: modelFor("classification"),
  };
}
