import { db } from "..";
import { externalConnector, connectorEndpoint, connectorSyncLog } from "../schema";
import { eq, desc } from "drizzle-orm";

// ── Connectors ────────────────────────────────────────────────────────────────

export async function getConnectors(orgId: string) {
  return db.query.externalConnector.findMany({
    where: eq(externalConnector.organizationId, orgId),
    with: { endpoints: true },
    orderBy: desc(externalConnector.createdAt),
  });
}

export async function getConnector(id: string) {
  return db.query.externalConnector.findFirst({
    where: eq(externalConnector.id, id),
    with: { endpoints: true },
  });
}

export async function createConnector(data: typeof externalConnector.$inferInsert) {
  const [created] = await db.insert(externalConnector).values(data).returning();
  return created;
}

export async function updateConnector(id: string, data: Partial<typeof externalConnector.$inferInsert>) {
  const [updated] = await db
    .update(externalConnector)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(externalConnector.id, id))
    .returning();
  return updated;
}

export async function deleteConnector(id: string) {
  const [deleted] = await db
    .delete(externalConnector)
    .where(eq(externalConnector.id, id))
    .returning();
  return deleted;
}

// ── Endpoints ─────────────────────────────────────────────────────────────────

export async function getEndpoints(connectorId: string) {
  return db.query.connectorEndpoint.findMany({
    where: eq(connectorEndpoint.connectorId, connectorId),
    orderBy: desc(connectorEndpoint.createdAt),
  });
}

export async function createEndpoint(data: typeof connectorEndpoint.$inferInsert) {
  const [created] = await db.insert(connectorEndpoint).values(data).returning();
  return created;
}

export async function updateEndpoint(id: string, data: Partial<typeof connectorEndpoint.$inferInsert>) {
  const [updated] = await db
    .update(connectorEndpoint)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(connectorEndpoint.id, id))
    .returning();
  return updated;
}

export async function deleteEndpoint(id: string) {
  const [deleted] = await db
    .delete(connectorEndpoint)
    .where(eq(connectorEndpoint.id, id))
    .returning();
  return deleted;
}

// ── Sync Logs ─────────────────────────────────────────────────────────────────

export async function getSyncLogs(connectorId: string, limit = 20) {
  return db.query.connectorSyncLog.findMany({
    where: eq(connectorSyncLog.connectorId, connectorId),
    orderBy: desc(connectorSyncLog.executedAt),
    limit,
  });
}

export async function createSyncLog(data: typeof connectorSyncLog.$inferInsert) {
  const [created] = await db.insert(connectorSyncLog).values(data).returning();
  return created;
}
