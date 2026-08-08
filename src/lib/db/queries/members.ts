import { db } from "..";
import { member, user } from "../schema";
import { eq, and } from "drizzle-orm";

export async function getMembersByOrg(organizationId: string) {
  const orgMembers = await db.query.member.findMany({
    where: eq(member.organizationId, organizationId),
    with: {
      user: true,
    },
  });
  return orgMembers;
}

export async function getMember(organizationId: string, userId: string) {
  const foundMember = await db.query.member.findFirst({
    where: and(
      eq(member.organizationId, organizationId),
      eq(member.userId, userId)
    ),
  });
  return foundMember;
}

export async function getMemberWithUser(organizationId: string, userId: string) {
  const foundMember = await db.query.member.findFirst({
    where: and(
      eq(member.organizationId, organizationId),
      eq(member.userId, userId)
    ),
    with: {
      user: true,
    },
  });
  return foundMember;
}

export async function addMember(
  organizationId: string,
  userId: string,
  role: "owner" | "admin" | "member"
) {
  const [newMember] = await db
    .insert(member)
    .values({
      id: crypto.randomUUID(),
      organizationId,
      userId,
      role,
      createdAt: new Date(),
    })
    .returning();
  return newMember;
}

/**
 * Both writes below are keyed on the organization as well as the member row.
 *
 * The calling actions authorise against an `orgSlug` and then used to pass only
 * a `memberId`, so the check and the write were about different things: an
 * owner of any organization — including a free one they made for themselves —
 * could pass another laboratory's member id and demote or remove its staff,
 * up to locking that lab out of its own records. Scoping the write to the
 * organization that was actually authorised makes the mismatch impossible.
 */
export async function updateMemberRole(
  memberId: string,
  role: "owner" | "admin" | "member",
  organizationId: string,
) {
  const [updatedMember] = await db
    .update(member)
    .set({ role, updatedAt: new Date() })
    .where(and(eq(member.id, memberId), eq(member.organizationId, organizationId)))
    .returning();
  return updatedMember;
}

export async function removeMember(memberId: string, organizationId: string) {
  const [deletedMember] = await db
    .delete(member)
    .where(and(eq(member.id, memberId), eq(member.organizationId, organizationId)))
    .returning();
  return deletedMember;
}