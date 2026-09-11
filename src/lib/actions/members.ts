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
import { logAuditEvent } from "./audit";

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

    await logAuditEvent({
      action: "CREATE",
      resourceType: "INVITATION",
      resourceId: newInvite.id,
      organizationId: orgId,
      metadata: { email: data.email, role: data.role },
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

    // Check the invite is for this user's email. Matching the string alone is
    // not enough while sign-up does not require verification: anyone could
    // register with someone else's address and accept an invitation meant for
    // them. Require the address to actually be confirmed for this one path,
    // rather than blocking sign-in globally for every unverified account.
    if (invite.email.toLowerCase() !== session.user.email.toLowerCase()) {
      return { error: `This invitation was sent to ${invite.email}` };
    }
    if (!session.user.emailVerified) {
      return {
        error:
          "Verify your email address before accepting this invitation. Check your inbox for the verification link.",
      };
    }

    await acceptInvitationQuery(invitationId, session.user.id, session.user.email);

    // The moment a new person gains access — to the laboratory's records, or
    // to one study's. Which of the two it was is the part an assessor cares
    // about, so it goes in the entry rather than being inferred later.
    await logAuditEvent({
      action: "CREATE",
      resourceType: "MEMBER",
      resourceId: invite.id,
      organizationId: invite.organizationId,
      metadata: {
        email: invite.email,
        role: invite.role,
        userId: session.user.id,
        ...(invite.research
          ? {
              scope: "research-only",
              research: invite.research.name,
              researchId: invite.research.id,
              researchRole: invite.researchRole,
            }
          : { scope: "laboratory" }),
      },
    });

    revalidatePath(`/${invite.organization.slug}`);
    return {
      success: true,
      orgSlug: invite.organization.slug,
      researchId: invite.projectId ?? null,
    };
  } catch (error: unknown) {
    console.error("Accept invitation error:", error);
    return { error: error instanceof Error ? error.message : "Failed to accept invitation" };
  }
}

export async function updateMemberRoleAction(orgSlug: string, memberId: string, newRole: "owner" | "admin" | "member" | "collaborator") {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { error: "Organization not found" };

  const currentMember = await getMember(org.id, session.user.id);
  if (!currentMember || currentMember.role !== "owner") {
    return { error: "Only the organization owner can assign member roles" };
  }

  try {
    const updated = await updateMemberRoleQuery(memberId, newRole, org.id);
    if (!updated) return { error: "Member not found in this organization" };

    // Who may read a laboratory's data is the first thing an assessor asks
    // about, so every change to it belongs in that laboratory's own trail.
    await logAuditEvent({
      action: "UPDATE",
      resourceType: "MEMBER",
      resourceId: memberId,
      organizationId: org.id,
      metadata: { newRole, targetUserId: updated.userId },
    });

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
    const removed = await removeMemberQuery(memberId, org.id);
    if (!removed) return { error: "Member not found in this organization" };

    await logAuditEvent({
      action: "DELETE",
      resourceType: "MEMBER",
      resourceId: memberId,
      organizationId: org.id,
      metadata: { targetUserId: removed.userId, role: removed.role },
    });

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
    const cancelled = await cancelInvitationQuery(invitationId, org.id);
    if (!cancelled) return { error: "Invitation not found in this organization" };

    await logAuditEvent({
      action: "DELETE",
      resourceType: "INVITATION",
      resourceId: invitationId,
      organizationId: org.id,
      metadata: { email: cancelled.email, role: cancelled.role },
    });

    revalidatePath(`/${orgSlug}/settings/members`);
    return { success: true };
  } catch (error: unknown) {
    return { error: error instanceof Error ? error.message : "Failed to cancel invitation" };
  }
}
