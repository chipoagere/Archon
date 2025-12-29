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
      updatedAt: new Date(),
    })
    .returning();
  return newMember;
}

export async function updateMemberRole(
  memberId: string,
  role: "owner" | "admin" | "member"
) {
  const [updatedMember] = await db
    .update(member)
    .set({ role, updatedAt: new Date() })
    .where(eq(member.id, memberId))
    .returning();
  return updatedMember;
}

export async function removeMember(memberId: string) {
  const [deletedMember] = await db
    .delete(member)
    .where(eq(member.id, memberId))
    .returning();
  return deletedMember;
}