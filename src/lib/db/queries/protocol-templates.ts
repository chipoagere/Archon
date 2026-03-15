import { db } from "..";
import { protocolTemplate } from "../schema";
import { eq, desc, or } from "drizzle-orm";
import { NewProtocolTemplate } from "@/src/types";

export async function getOrganizationTemplates(organizationId: string) {
  return await db.query.protocolTemplate.findMany({
    where: or(
      eq(protocolTemplate.organizationId, organizationId),
      eq(protocolTemplate.isGlobal, true),
    ),
    orderBy: desc(protocolTemplate.updatedAt),
    with: {
      creator: true,
    },
  });
}

export async function getProtocolTemplate(id: string) {
  return await db.query.protocolTemplate.findFirst({
    where: eq(protocolTemplate.id, id),
    with: {
      creator: true,
    },
  });
}

export async function createProtocolTemplate(data: NewProtocolTemplate) {
  const [created] = await db.insert(protocolTemplate).values(data).returning();
  return created;
}

export async function updateProtocolTemplate(
  id: string,
  data: Partial<Pick<NewProtocolTemplate, "name" | "description" | "category" | "steps" | "isGlobal">>,
) {
  const [updated] = await db
    .update(protocolTemplate)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(protocolTemplate.id, id))
    .returning();
  return updated;
}

export async function deleteProtocolTemplate(id: string) {
  return await db.delete(protocolTemplate).where(eq(protocolTemplate.id, id));
}
