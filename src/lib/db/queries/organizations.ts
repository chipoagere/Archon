import { db } from "..";
import { organization, member } from "../schema";
import { eq, and } from "drizzle-orm";

export async function getOrganizationBySlug(slug: string) {
  const org = await db.query.organization.findFirst({
    where: eq(organization.slug, slug),
  });
  return org;
}

export async function getOrganizationById(id: string) {
  const org = await db.query.organization.findFirst({
    where: eq(organization.id, id),
  });
  return org;
}

export async function getUserOrganizations(userId: string) {
  const userOrgs = await db.query.member.findMany({
    where: eq(member.userId, userId),
    with: {
      organization: true,
    },
  });
  return userOrgs.map((m) => ({ ...m.organization, role: m.role }));
}

export async function createOrganization(
  data: { name: string; slug: string; logo?: string; metadata?: unknown },
  ownerId: string
) {
  return await db.transaction(async (tx) => {
    const newOrgId = crypto.randomUUID();
    
    // Create organization
    const [org] = await tx
      .insert(organization)
      .values({
        id: newOrgId,
        name: data.name,
        slug: data.slug,
        logo: data.logo,
        metadata: data.metadata as string | undefined,
        createdAt: new Date(),
      })
      .returning();

    // Add owner as member
    await tx.insert(member).values({
      id: crypto.randomUUID(),
      organizationId: org.id,
      userId: ownerId,
      role: "owner",
      createdAt: new Date(),
    });

    return org;
  });
}

export async function updateOrganization(
  id: string,
  data: {
    name?: string;
    slug?: string;
    logo?: string;
    metadata?: string | null;
    description?: string;
    defaultRole?: string;
    contactEmail?: string | null;
    contactAddress?: string | null;
  }
) {
  const [updatedOrg] = await db
    .update(organization)
    .set(data)
    .where(eq(organization.id, id))
    .returning();
  return updatedOrg;
}

export async function deleteOrganization(id: string) {
  const [deletedOrg] = await db
    .delete(organization)
    .where(eq(organization.id, id))
    .returning();
  return deletedOrg;
}