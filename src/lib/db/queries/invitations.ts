import { db } from "..";
import { invitation, member, researchMember } from "../schema";
import { eq, and, or, isNull } from "drizzle-orm";

type OrgRole = "owner" | "admin" | "member" | "collaborator";
type ResearchRole = "lead" | "contributor" | "viewer";

/**
 * How much of the laboratory each standing opens up, highest first.
 *
 * Used when somebody who is already here accepts a research invitation: a
 * technician with the run of the laboratory who is then added to one study has
 * joined a study, not been demoted out of the building. Accepting must never
 * cost somebody access they already had.
 */
const ORG_ROLE_RANK: Record<OrgRole, number> = {
  owner: 3,
  admin: 2,
  member: 1,
  collaborator: 0,
};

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
      research: { columns: { id: true, name: true } },
    },
  });
  return orgInvitations;
}

/** Outstanding invitations into one research. */
export async function getResearchInvitations(projectId: string) {
  return await db.query.invitation.findMany({
    where: and(eq(invitation.projectId, projectId), eq(invitation.status, "pending")),
    with: { inviter: { columns: { id: true, name: true, email: true } } },
  });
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

/**
 * An outstanding invitation for this person, to this destination.
 *
 * Scoped by research as well as by laboratory, because "already invited" means
 * different things for the two. Somebody with a pending invitation to the
 * malaria study may perfectly well also be invited to the TB study; only a
 * second invitation to the *same* destination is a duplicate. Pass `null` to
 * ask about a laboratory-wide invitation.
 */
export async function getPendingInvitation(
  organizationId: string,
  email: string,
  projectId: string | null = null,
) {
  const invite = await db.query.invitation.findFirst({
    where: and(
      eq(invitation.organizationId, organizationId),
      eq(invitation.email, email),
      eq(invitation.status, "pending"),
      projectId === null ? isNull(invitation.projectId) : eq(invitation.projectId, projectId),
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
      research: { columns: { id: true, name: true, archivedAt: true } },
    },
  });
  return invite;
}

export async function createInvitation(data: {
  organizationId: string;
  email: string;
  role: OrgRole;
  inviterId: string;
  expiresAt: Date;
  /** Set to invite into one research rather than into the laboratory. */
  projectId?: string | null;
  researchRole?: ResearchRole | null;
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
      projectId: data.projectId ?? null,
      researchRole: data.researchRole ?? null,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();
  return newInvitation;
}

/**
 * Accept an invitation and create the access it grants.
 *
 * `acceptorEmail` is required and is checked inside the transaction. This is
 * the authorization for the whole operation: an invitation is a grant of access
 * to a named person, so the only thing that makes possession of its id
 * meaningful is that the person redeeming it is the one it was addressed to.
 * Callers used to be trusted to check that themselves, and one of the two did
 * not — so the check lives here now, where it cannot be skipped.
 *
 * A research invitation grants two things at once, and both must land or
 * neither: a standing in the laboratory (`collaborator`, unless the person
 * already has a larger one) and a place on the named research. Landing only the
 * first would leave somebody a member of a laboratory with nothing in it they
 * could open; landing only the second would put a name on a research access
 * list for a person who cannot sign in to the laboratory at all — and it is
 * that list an assessor reads. So they happen in one transaction.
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

    const grantedRole = (invite.role ?? "member") as OrgRole;

    // Re-accepting, or accepting a second invitation to the same organization,
    // must not create a duplicate membership row.
    const [existing] = await tx
      .select({ id: member.id, role: member.role })
      .from(member)
      .where(
        and(eq(member.organizationId, invite.organizationId), eq(member.userId, userId)),
      );

    if (!existing) {
      await tx.insert(member).values({
        id: crypto.randomUUID(),
        organizationId: invite.organizationId,
        userId: userId,
        role: grantedRole,
        createdAt: new Date(),
      });
    } else {
      // Widen, never narrow. See ORG_ROLE_RANK.
      const current = (existing.role ?? "member") as OrgRole;
      if ((ORG_ROLE_RANK[grantedRole] ?? 0) > (ORG_ROLE_RANK[current] ?? 0)) {
        await tx
          .update(member)
          .set({ role: grantedRole, updatedAt: new Date() })
          .where(eq(member.id, existing.id));
      }
    }

    // 2. If this was an invitation into one research, put them on it.
    if (invite.projectId) {
      await tx
        .insert(researchMember)
        .values({
          id: crypto.randomUUID(),
          projectId: invite.projectId,
          userId,
          role: (invite.researchRole ?? "contributor") as ResearchRole,
          addedBy: invite.inviterId,
          addedAt: new Date(),
        })
        // Already on the research — an invitation is not the place to change
        // somebody's role there, so an existing seat is left as it stands.
        .onConflictDoNothing({
          target: [researchMember.projectId, researchMember.userId],
        });
    }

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

/**
 * Withdraw a pending invitation into one research.
 *
 * Scoped to the research for the same reason the laboratory-wide version is
 * scoped to the organization: a lead is authorised over their own study, so the
 * delete must be too. Without the projectId in the WHERE clause, the lead of
 * one study could withdraw another study's invitations.
 */
export async function cancelResearchInvitation(invitationId: string, projectId: string) {
  const [cancelled] = await db
    .delete(invitation)
    .where(and(eq(invitation.id, invitationId), eq(invitation.projectId, projectId)))
    .returning();
  return cancelled;
}
