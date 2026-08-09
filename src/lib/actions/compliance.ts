"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/src/lib/auth/get-session";
import { getMember } from "@/src/lib/db/queries/members";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import {
  upsertComplianceCheck,
  upsertItemStatus,
  updateCheckOverallStatus,
  createCustomFramework,
  deleteCustomFramework,
  getComplianceCheckForOrg,
} from "@/src/lib/db/queries/compliance";
import { logAuditEvent } from "./audit";
import type { FrameworkRequirement } from "@/src/lib/db/schema";
import { tryOrgAccess, checkEntitlement } from "@/src/lib/auth/access";
import { FEATURES } from "@/src/lib/licence/types";

async function requireMember(orgSlug: string) {
  const session = await getSession();
  if (!session) return { ok: false as const, error: "Unauthorized" };
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { ok: false as const, error: "Organization not found" };
  const memberRecord = await getMember(org.id, session.user.id);
  if (!memberRecord) return { ok: false as const, error: "Not a member" };

  // Compliance is a paid capability. The gate lives in this shared preamble so
  // that an action added to this file later inherits it rather than having to
  // remember it — the page guard only renders a paywall, and a server action is
  // a network endpoint regardless of what the interface chose to show.
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { ok: false as const, error: access.error };
  const gate = checkEntitlement(access.ctx, FEATURES.ACCREDITATION);
  if (!gate.ok) return { ok: false as const, error: gate.error };

  return { ok: true as const, session, org, member: memberRecord };
}

export async function updateItemStatusAction(
  orgSlug: string,
  frameworkId: string,
  requirementKey: string,
  status: string,
  notes?: string,
  evidence?: string,
) {
  const auth = await requireMember(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { session, org } = auth;

  // Upsert the check first
  const check = await upsertComplianceCheck({
    organizationId: org.id,
    frameworkId,
  });

  const item = await upsertItemStatus({
    checkId: check.id,
    requirementKey,
    status,
    notes,
    evidence,
    updatedBy: session.user.id,
  });

  // Recompute overall status based on items
  const updatedCheck = await getComplianceCheckForOrg(org.id, frameworkId);
  if (updatedCheck && updatedCheck.items.length > 0) {
    const items = updatedCheck.items;
    const assessed = items.filter(
      (i) => i.status !== "NOT_ASSESSED" && i.status !== "NOT_APPLICABLE",
    );
    const met = assessed.filter((i) => i.status === "MET").length;
    const total = assessed.length;
    let overall = "NOT_ASSESSED";
    if (total > 0) {
      const pct = met / total;
      if (pct === 1) overall = "COMPLIANT";
      else if (pct >= 0.5) overall = "PARTIAL";
      else overall = "NON_COMPLIANT";
    }
    await updateCheckOverallStatus(updatedCheck.id, overall);
  }

  revalidatePath(`/${orgSlug}/compliance`);
  return { success: true, item };
}

export async function markFrameworkReviewedAction(
  orgSlug: string,
  frameworkId: string,
  notes?: string,
  nextReviewAt?: Date,
) {
  const auth = await requireMember(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { session, org } = auth;

  const check = await upsertComplianceCheck({
    organizationId: org.id,
    frameworkId,
    notes,
    reviewedBy: session.user.id,
    reviewedAt: new Date(),
    nextReviewAt,
  });

  await logAuditEvent({
    action: "UPDATE",
    resourceType: "COMPLIANCE_FRAMEWORK",
    resourceId: frameworkId,
    metadata: { orgId: org.id, notes },
  });

  revalidatePath(`/${orgSlug}/compliance`);
  return { success: true, check };
}

export async function createCustomFrameworkAction(
  orgSlug: string,
  data: {
    name: string;
    code: string;
    description?: string;
    category: string;
    version: string;
    requirements: FrameworkRequirement[];
  },
) {
  const auth = await requireMember(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { session, org } = auth;

  if (auth.member.role !== "owner" && auth.member.role !== "admin") {
    return { error: "Only admins can create compliance frameworks" };
  }

  const framework = await createCustomFramework({
    organizationId: org.id,
    ...data,
    createdBy: session.user.id,
  });

  await logAuditEvent({
    action: "CREATE",
    resourceType: "COMPLIANCE_FRAMEWORK",
    resourceId: framework.id,
    metadata: { name: framework.name, code: framework.code },
  });

  revalidatePath(`/${orgSlug}/compliance`);
  return { success: true, framework };
}

export async function deleteCustomFrameworkAction(orgSlug: string, frameworkId: string) {
  const auth = await requireMember(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  if (auth.member.role !== "owner" && auth.member.role !== "admin") {
    return { error: "Only admins can delete compliance frameworks" };
  }

  await deleteCustomFramework(frameworkId);

  await logAuditEvent({
    action: "DELETE",
    resourceType: "COMPLIANCE_FRAMEWORK",
    resourceId: frameworkId,
    metadata: { orgId: org.id },
  });

  revalidatePath(`/${orgSlug}/compliance`);
  return { success: true };
}
