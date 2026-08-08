import { db } from "..";
import { member, researchMember, user } from "../schema";
import { eq, and, inArray } from "drizzle-orm";
import { isResearchScoped, type OrgContext } from "@/src/lib/auth/access";

export async function getMembersByOrg(organizationId: string) {
  const orgMembers = await db.query.member.findMany({
    where: eq(member.organizationId, organizationId),
    with: {
      user: true,
    },
  });
  return orgMembers;
}

/**
 * The people this caller may assign work to, on a given research.
 *
 * For the laboratory's own staff that is everybody in it — an assignee picker
 * that hid colleagues would just be wrong. For somebody here on one study it is
 * that study's own people: a laboratory's staff directory, with everyone's name
 * and email in it, is a piece of the institution, and handing it to a
 * six-month attachment because they needed to assign a sample is exactly the
 * kind of quiet over-sharing the collaborator role exists to stop.
 */
export async function getAssignableMembers(ctx: OrgContext, projectId: string | null) {
  if (!isResearchScoped(ctx)) return getMembersByOrg(ctx.organizationId);
  if (!projectId) return [];

  const onResearch = await db
    .select({ userId: researchMember.userId })
    .from(researchMember)
    .where(eq(researchMember.projectId, projectId));

  if (onResearch.length === 0) return [];

  return await db.query.member.findMany({
    where: and(
      eq(member.organizationId, ctx.organizationId),
      inArray(
        member.userId,
        onResearch.map((r) => r.userId),
      ),
    ),
    with: { user: true },
  });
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
  role: "owner" | "admin" | "member" | "collaborator"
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
  role: "owner" | "admin" | "member" | "collaborator",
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