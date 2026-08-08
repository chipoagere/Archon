import { db } from "..";
import { memberPermissions, member } from "../schema";
import type { MemberPermissionSet } from "../schema";
import { eq, and } from "drizzle-orm";

/**
 * Permission reads and writes are scoped to the organization, not just to the
 * member row id.
 *
 * `setMemberPermissions` already accepted an `orgId` but only used it when
 * inserting — the update branch matched on `memberId` alone, so an
 * administrator of one laboratory could rewrite the permission set of a member
 * belonging to another. The id is not the authorization; the organization the
 * caller was checked against is.
 */
export async function getMemberPermissions(memberId: string, orgId: string) {
  const record = await db.query.memberPermissions.findFirst({
    where: and(
      eq(memberPermissions.memberId, memberId),
      eq(memberPermissions.organizationId, orgId),
    ),
  });
  return record?.permissions ?? null;
}

export async function setMemberPermissions(
  memberId: string,
  orgId: string,
  permissions: MemberPermissionSet,
  updatedBy: string
) {
  // On first write there is no permissions row to scope against, so the
  // membership itself is what proves the target belongs to this organization.
  // Without this an administrator could create a permission row pointing at
  // another laboratory's member.
  const target = await db.query.member.findFirst({
    where: and(eq(member.id, memberId), eq(member.organizationId, orgId)),
  });
  if (!target) throw new Error("Member not found in this organization");

  const existing = await db.query.memberPermissions.findFirst({
    where: and(
      eq(memberPermissions.memberId, memberId),
      eq(memberPermissions.organizationId, orgId),
    ),
  });

  if (existing) {
    const [updated] = await db
      .update(memberPermissions)
      .set({ permissions, updatedBy, updatedAt: new Date() })
      .where(
        and(
          eq(memberPermissions.memberId, memberId),
          eq(memberPermissions.organizationId, orgId),
        ),
      )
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
