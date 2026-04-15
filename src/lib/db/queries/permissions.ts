import { db } from "..";
import { memberPermissions, member } from "../schema";
import type { MemberPermissionSet } from "../schema";
import { eq, and } from "drizzle-orm";

export async function getMemberPermissions(memberId: string) {
  const record = await db.query.memberPermissions.findFirst({
    where: eq(memberPermissions.memberId, memberId),
  });
  return record?.permissions ?? null;
}

export async function setMemberPermissions(
  memberId: string,
  orgId: string,
  permissions: MemberPermissionSet,
  updatedBy: string
) {
  const existing = await db.query.memberPermissions.findFirst({
    where: eq(memberPermissions.memberId, memberId),
  });

  if (existing) {
    const [updated] = await db
      .update(memberPermissions)
      .set({ permissions, updatedBy, updatedAt: new Date() })
      .where(eq(memberPermissions.memberId, memberId))
      .returning();
    return updated;
  } else {
    const [created] = await db
      .insert(memberPermissions)
      .values({
        id: crypto.randomUUID(),
        memberId,
        organizationId: orgId,
        permissions,
        updatedBy,
        createdAt: new Date(),
        updatedAt: new Date(),
      })
      .returning();
    return created;
  }
}

export async function getMemberWithPermissions(userId: string, orgId: string) {
  const foundMember = await db.query.member.findFirst({
    where: and(
      eq(member.userId, userId),
      eq(member.organizationId, orgId)
    ),
    with: {
      user: true,
    },
  });

  if (!foundMember) return null;

  const permsRecord = await db.query.memberPermissions.findFirst({
    where: eq(memberPermissions.memberId, foundMember.id),
  });

  return {
    ...foundMember,
    permissions: permsRecord?.permissions ?? null,
  };
}
