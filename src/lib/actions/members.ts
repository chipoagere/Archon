"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getSession } from "@/src/lib/auth/get-session";
import { 
  getMembersByOrg, 
  getMember, 
  updateMemberRole as updateMemberRoleQuery, 
  removeMember as removeMemberQuery 
} from "@/src/lib/db/queries/members";
import { 
  createInvitation as createInvitationQuery, 
  getPendingInvitation, 
  cancelInvitation as cancelInvitationQuery 
} from "@/src/lib/db/queries/invitations";
import { getOrganizationById, getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { inviteMemberSchema } from "@/src/lib/validations/member";

export async function inviteMemberAction(orgId: string, data: z.infer<typeof inviteMemberSchema>) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  // Check permissions: Only owner or admin can invite
  const currentMember = await getMember(orgId, session.user.id);
  if (!currentMember || (currentMember.role !== "owner" && currentMember.role !== "admin")) {
    return { error: "You do not have permission to invite members" };
  }

  const validation = inviteMemberSchema.safeParse(data);
  if (!validation.success) {
    return { error: "Invalid input", details: validation.error.flatten() };
  }

  // Check if already a member
  const members = await getMembersByOrg(orgId);
  const existingMember = members.find(m => m.user.email === data.email);
  if (existingMember) {
    return { error: "User is already a member of this organization" };
  }

  // Check if already invited
  const existingInvite = await getPendingInvitation(orgId, data.email);
  if (existingInvite) {
    return { error: "User has already been invited" };
  }

  try {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7); // 7 days expiry

    const newInvite = await createInvitationQuery({
      organizationId: orgId,
      email: data.email,
      role: data.role,
      inviterId: session.user.id,
      expiresAt: expiresAt,
    });

    const org = await getOrganizationById(orgId);
    
    // In a real app, send email here
    console.log(`[DEV] Invitation Link: http://localhost:3000/invite/${newInvite.id}`);

    revalidatePath(`/${org?.slug}/settings/members`);
    return { success: true, invitation: newInvite };
  } catch (error: unknown) {
    console.error("Invite member error:", error);
    return { error: error instanceof Error ? error.message : "Failed to invite member" };
  }
}

export async function updateMemberRoleAction(orgSlug: string, memberId: string, newRole: "owner" | "admin" | "member") {
    const session = await getSession();
    if (!session) return { error: "Unauthorized" };

    const org = await getOrganizationBySlug(orgSlug);
    if (!org) return { error: "Organization not found" };

    // Check permissions
    const currentMember = await getMember(org.id, session.user.id);
    if (!currentMember || (currentMember.role !== "owner" && currentMember.role !== "admin")) {
        return { error: "You do not have permission to update roles" };
    }

    // Only owner can assign owner role
    if (newRole === "owner" && currentMember.role !== "owner") {
         return { error: "Only owners can assign the owner role" };
    }

    try {
        await updateMemberRoleQuery(memberId, newRole);
        revalidatePath(`/${orgSlug}/settings/members`);
        return { success: true };
    } catch (error: unknown) {
        return { error: error instanceof Error ? error.message : "Failed to update member role" };
    }
}

export async function removeMemberAction(orgSlug: string, memberId: string) {
    const session = await getSession();
    if (!session) return { error: "Unauthorized" };

    const org = await getOrganizationBySlug(orgSlug);
    if (!org) return { error: "Organization not found" };

    // Check permissions
    const currentMember = await getMember(org.id, session.user.id);
    if (!currentMember || (currentMember.role !== "owner" && currentMember.role !== "admin")) {
        return { error: "You do not have permission to remove members" };
    }

    try {
        await removeMemberQuery(memberId);
        revalidatePath(`/${orgSlug}/settings/members`);
        return { success: true };
    } catch (error: unknown) {
        return { error: error instanceof Error ? error.message : "Failed to remove member" };
    }
}

export async function cancelInvitationAction(orgSlug: string, invitationId: string) {
    const session = await getSession();
    if (!session) return { error: "Unauthorized" };

    const org = await getOrganizationBySlug(orgSlug);
    if (!org) return { error: "Organization not found" };

    // Check permissions
    const currentMember = await getMember(org.id, session.user.id);
    if (!currentMember || (currentMember.role !== "owner" && currentMember.role !== "admin")) {
        return { error: "You do not have permission to cancel invitations" };
    }

    try {
        await cancelInvitationQuery(invitationId);
        revalidatePath(`/${orgSlug}/settings/members`);
        return { success: true };
    } catch (error: unknown) {
        return { error: error instanceof Error ? error.message : "Failed to cancel invitation" };
    }
}
