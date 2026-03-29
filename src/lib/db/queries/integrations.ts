import { db } from "..";
import { orgIntegration } from "../schema";
import { eq } from "drizzle-orm";
import type { IntegrationConfig } from "../schema";

export async function getOrgIntegrations(organizationId: string) {
  return db.query.orgIntegration.findMany({
    where: eq(orgIntegration.organizationId, organizationId),
    orderBy: (t, { asc }) => [asc(t.type), asc(t.name)],
  });
}

export async function getOrgIntegration(id: string) {
  return db.query.orgIntegration.findFirst({
    where: eq(orgIntegration.id, id),
  });
}

export async function createOrgIntegration(data: {
  organizationId: string;
  type: string;
  name: string;
  config: IntegrationConfig;
  createdBy: string;
}) {
  const [created] = await db
    .insert(orgIntegration)
    .values({
      id: crypto.randomUUID(),
      ...data,
      status: "active",
    })
    .returning();
  return created;
}

export async function updateOrgIntegration(
  id: string,
  data: { name?: string; config?: IntegrationConfig; status?: string; lastTestedAt?: Date }
) {
  const [updated] = await db
    .update(orgIntegration)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(orgIntegration.id, id))
    .returning();
  return updated;
}

export async function deleteOrgIntegration(id: string) {
  const [deleted] = await db
    .delete(orgIntegration)
    .where(eq(orgIntegration.id, id))
    .returning();
  return deleted;
}
