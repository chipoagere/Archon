"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/src/lib/auth/get-session";
import { getMember } from "@/src/lib/db/queries/members";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import {
  getMemberPermissions,
  setMemberPermissions,
} from "@/src/lib/db/queries/permissions";
import type { MemberPermissionSet } from "@/src/lib/db/schema";
import { logAuditEvent } from "./audit";

export async function setMemberPermissionsAction(
  memberId: string,
  orgSlug: string,
  permissions: MemberPermissionSet
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found" };

  const currentMember = await getMember(org.id, session.user.id);
  if (
    !currentMember ||
    (currentMember.role !== "owner" && currentMember.role !== "admin")
  ) {
    return { error: "You do not have permission to manage member permissions" };
  }

  try {
    await setMemberPermissions(memberId, org.id, permissions, session.user.id);

    // A permission change is a change to who can read and sign the laboratory's
    // records, so it belongs in that laboratory's audit trail.
    await logAuditEvent({
      action: "UPDATE",
      resourceType: "MEMBER",
      resourceId: memberId,
      organizationId: org.id,
      metadata: { permissions },
    });

    revalidatePath(`/${orgSlug}/settings/members`);
    return { success: true };
  } catch (error: unknown) {
    return {
      error:
        error instanceof Error
          ? error.message
          : "Failed to update permissions",
    };
  }
}

export async function getMemberPermissionsAction(
  memberId: string,
  orgSlug: string
) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized", permissions: null };

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found", permissions: null };

  const currentMember = await getMember(org.id, session.user.id);
  if (
    !currentMember ||
    (currentMember.role !== "owner" && currentMember.role !== "admin")
  ) {
    return { error: "Insufficient permissions", permissions: null };
  }

  try {
    const permissions = await getMemberPermissions(memberId, org.id);
    return { success: true, permissions };
  } catch (error: unknown) {
    return {
      error:
        error instanceof Error ? error.message : "Failed to fetch permissions",
      permissions: null,
    };
  }
}
