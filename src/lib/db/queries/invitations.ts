import { db } from "..";
import { invitation, member } from "../schema";
import { eq, and, or } from "drizzle-orm";

function generateInviteCode(): string {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no ambiguous chars (0/O, 1/I)
  return Array.from({ length: 8 }, () => chars[Math.floor(Math.random() * chars.length)]).join("");
}

export async function getInvitationsByOrg(organizationId: string) {
  const orgInvitations = await db.query.invitation.findMany({
    where: eq(invitation.organizationId, organizationId),
    with: {
      inviter: true,
      organization: true,
    },
  });
  return orgInvitations;
}

export async function getInvitationsByEmail(email: string) {
  const userInvitations = await db.query.invitation.findMany({
    where: and(
      eq(invitation.email, email),
      eq(invitation.status, "pending")
    ),
    with: {
      organization: true,
      inviter: true,
    },
  });
  return userInvitations;
}

export async function getPendingInvitation(organizationId: string, email: string) {
  const invite = await db.query.invitation.findFirst({
    where: and(
      eq(invitation.organizationId, organizationId),
      eq(invitation.email, email),
      eq(invitation.status, "pending")
    ),
  });
  return invite;
}

export async function getInvitationByToken(token: string) {
  // Supports both UUID invite ID and short invite code
  const invite = await db.query.invitation.findFirst({
    where: or(eq(invitation.id, token), eq(invitation.inviteCode, token)),
    with: {
      organization: true,
      inviter: true,
    },
  });
  return invite;
}

export async function createInvitation(data: {
  organizationId: string;
  email: string;
  role: "owner" | "admin" | "member";
  inviterId: string;
  expiresAt: Date;
}) {
  const [newInvitation] = await db
    .insert(invitation)
    .values({
      id: crypto.randomUUID(),
      organizationId: data.organizationId,
      email: data.email,
      role: data.role,
      inviterId: data.inviterId,
      status: "pending",
      inviteCode: generateInviteCode(),
      expiresAt: data.expiresAt,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();
  return newInvitation;
}

/**
 * Accept an invitation and create the membership.
 *
 * `acceptorEmail` is required and is checked inside the transaction. This is
 * the authorization for the whole operation: an invitation is a grant of access
 * to a named person, so the only thing that makes possession of its id
 * meaningful is that the person redeeming it is the one it was addressed to.
 * Callers used to be trusted to check that themselves, and one of the two did
 * not — so the check lives here now, where it cannot be skipped.
 */
export async function acceptInvitation(
  invitationId: string,
  userId: string,
  acceptorEmail: string,
) {
  return await db.transaction(async (tx) => {
    // 1. Get invitation
    const [invite] = await tx
      .select()
      .from(invitation)
      .where(eq(invitation.id, invitationId));

    if (!invite || invite.status !== "pending") {
      throw new Error("Invitation not found or already processed");
    }

    if (invite.email.toLowerCase() !== acceptorEmail.toLowerCase()) {
      throw new Error("Invitation not found or already processed");
    }

    if (new Date() > invite.expiresAt) {
       await tx
        .update(invitation)
        .set({ status: "expired", updatedAt: new Date() })
        .where(eq(invitation.id, invitationId));
      throw new Error("Invitation expired");
    }

    // Re-accepting, or accepting a second invitation to the same organization,
    // must not create a duplicate membership row.
    const [existing] = await tx
      .select({ id: member.id })
      .from(member)
      .where(
        and(eq(member.organizationId, invite.organizationId), eq(member.userId, userId)),
      );

    if (existing) {
      const [already] = await tx
        .update(invitation)
        .set({ status: "accepted", updatedAt: new Date() })
        .where(eq(invitation.id, invitationId))
        .returning();
      return already;
    }

    // 2. Add member
    await tx.insert(member).values({
      id: crypto.randomUUID(),
      organizationId: invite.organizationId,
      userId: userId,
      role: (invite.role ?? "member") as "owner" | "admin" | "member",
      createdAt: new Date(),
    });

    // 3. Update invitation status
    const [acceptedInvitation] = await tx
      .update(invitation)
      .set({ status: "accepted", updatedAt: new Date() })
      .where(eq(invitation.id, invitationId))
      .returning();

    return acceptedInvitation;
  });
}

/**
 * Withdraw a pending invitation.
 *
 * Scoped to the organization for the same reason as the member writes: the
 * caller is authorised against an organization, so the delete must be too.
 * Without it an administrator of one laboratory could cancel another's
 * invitations and quietly block their onboarding.
 */
export async function cancelInvitation(invitationId: string, organizationId: string) {
  const [cancelledInvitation] = await db
    .delete(invitation)
    .where(
      and(eq(invitation.id, invitationId), eq(invitation.organizationId, organizationId)),
    )
    .returning();
  return cancelledInvitation;
}
