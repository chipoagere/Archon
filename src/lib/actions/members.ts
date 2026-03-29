"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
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
  cancelInvitation as cancelInvitationQuery,
  acceptInvitation as acceptInvitationQuery,
  getInvitationByToken,
} from "@/src/lib/db/queries/invitations";
import { getOrganizationById, getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { inviteMemberSchema } from "@/src/lib/validations/member";
import { sendEmail, invitationEmailHtml } from "@/src/lib/email/mailer";

export async function inviteMemberAction(orgId: string, data: z.infer<typeof inviteMemberSchema>) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const currentMember = await getMember(orgId, session.user.id);
  if (!currentMember || (currentMember.role !== "owner" && currentMember.role !== "admin")) {
    return { error: "You do not have permission to invite members" };
  }

  const validation = inviteMemberSchema.safeParse(data);
  if (!validation.success) {
    return { error: "Invalid input", details: validation.error.flatten() };
  }

  const members = await getMembersByOrg(orgId);
  const existingMember = members.find(m => m.user.email === data.email);
  if (existingMember) {
    return { error: "User is already a member of this organization" };
  }

  const existingInvite = await getPendingInvitation(orgId, data.email);
  if (existingInvite) {
    return { error: "User has already been invited" };
  }

  try {
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + 7);

    const newInvite = await createInvitationQuery({
      organizationId: orgId,
      email: data.email,
      role: data.role,
      inviterId: session.user.id,
      expiresAt,
    });

    const org = await getOrganizationById(orgId);
    const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
    const inviteUrl = `${appUrl}/invite/${newInvite.id}`;

    // Send invitation email (falls back to console log if SMTP not configured)
    const emailContent = invitationEmailHtml({
      inviterName: session.user.name,
      orgName: org?.name ?? "the organization",
      role: data.role,
      inviteUrl,
      expiresAt,
    });
    await sendEmail({
      to: data.email,
      subject: `You're invited to join ${org?.name ?? "Archon"}`,
      html: emailContent.html,
      text: emailContent.text,
    });

    revalidatePath(`/${org?.slug}/settings/members`);
    return { success: true, invitation: newInvite, inviteUrl };
  } catch (error: unknown) {
    console.error("Invite member error:", error);
    return { error: error instanceof Error ? error.message : "Failed to invite member" };
  }
}

export async function acceptInvitationAction(invitationId: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  try {
    const invite = await getInvitationByToken(invitationId);
    if (!invite) return { error: "Invitation not found" };
    if (invite.status !== "pending") return { error: `Invitation is ${invite.status}` };
    if (new Date() > invite.expiresAt) return { error: "Invitation has expired" };

    // Check the invite is for this user's email
    if (invite.email.toLowerCase() !== session.user.email.toLowerCase()) {
      return { error: `This invitation was sent to ${invite.email}` };
    }

    await acceptInvitationQuery(invitationId, session.user.id);

    revalidatePath(`/${invite.organization.slug}`);
    return { success: true, orgSlug: invite.organization.slug };
  } catch (error: unknown) {
    console.error("Accept invitation error:", error);
    return { error: error instanceof Error ? error.message : "Failed to accept invitation" };
  }
}

export async function updateMemberRoleAction(orgSlug: string, memberId: string, newRole: "owner" | "admin" | "member") {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found" };

  const currentMember = await getMember(org.id, session.user.id);
  if (!currentMember || currentMember.role !== "owner") {
    return { error: "Only the organization owner can assign member roles" };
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
