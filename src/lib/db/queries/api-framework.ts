import { db } from "..";
import { apiKey, apiWebhook, apiWebhookDelivery } from "../schema";
import { eq, and, desc } from "drizzle-orm";

// ── API Keys ──────────────────────────────────────────────────────────────────

export async function getApiKeys(orgId: string) {
  return db.query.apiKey.findMany({
    where: eq(apiKey.organizationId, orgId),
    orderBy: desc(apiKey.createdAt),
  });
}

export async function getApiKeyByHash(keyHash: string) {
  return db.query.apiKey.findFirst({
    where: eq(apiKey.keyHash, keyHash),
  });
}

export async function createApiKey(data: {
  organizationId: string;
  name: string;
  keyHash: string;
  keyPrefix: string;
  scopes: string[];
  expiresAt?: Date | null;
  createdBy: string;
}) {
  const [created] = await db
    .insert(apiKey)
    .values({
      id: crypto.randomUUID(),
      ...data,
      status: "active",
    })
    .returning();
  return created;
}

export async function revokeApiKey(id: string, orgId: string) {
  const [updated] = await db
    .update(apiKey)
    .set({ status: "revoked", updatedAt: new Date() })
    .where(and(eq(apiKey.id, id), eq(apiKey.organizationId, orgId)))
    .returning();
  return updated;
}

export async function updateApiKeyLastUsed(id: string) {
  await db
    .update(apiKey)
    .set({ lastUsedAt: new Date(), updatedAt: new Date() })
    .where(eq(apiKey.id, id));
}

// ── Webhooks ──────────────────────────────────────────────────────────────────

export async function getApiWebhooks(orgId: string) {
  return db.query.apiWebhook.findMany({
    where: eq(apiWebhook.organizationId, orgId),
    orderBy: desc(apiWebhook.createdAt),
  });
}

export async function getApiWebhook(id: string) {
  return db.query.apiWebhook.findFirst({
    where: eq(apiWebhook.id, id),
  });
}

export async function createApiWebhook(data: {
  organizationId: string;
  name: string;
  url: string;
  secret?: string | null;
  events: string[];
  createdBy: string;
}) {
  const [created] = await db
    .insert(apiWebhook)
    .values({
      id: crypto.randomUUID(),
      ...data,
      status: "active",
      failureCount: 0,
    })
    .returning();
  return created;
}

export async function updateApiWebhook(
  id: string,
  data: {
    name?: string;
    url?: string;
    secret?: string | null;
    events?: string[];
    status?: string;
    lastTriggeredAt?: Date;
    failureCount?: number;
  }
) {
  const [updated] = await db
    .update(apiWebhook)
    .set({ ...data, updatedAt: new Date() })
    .where(eq(apiWebhook.id, id))
    .returning();
  return updated;
}

export async function deleteApiWebhook(id: string, orgId: string) {
  const [deleted] = await db
    .delete(apiWebhook)
    .where(and(eq(apiWebhook.id, id), eq(apiWebhook.organizationId, orgId)))
    .returning();
  return deleted;
}

// ── Webhook Deliveries ────────────────────────────────────────────────────────

export async function logWebhookDelivery(data: {
  webhookId: string;
  event: string;
  payload: Record<string, unknown>;
  statusCode?: number | null;
  responseBody?: string | null;
  success: boolean;
}) {
  const [created] = await db
    .insert(apiWebhookDelivery)
    .values({
      id: crypto.randomUUID(),
      ...data,
      attemptedAt: new Date(),
    })
    .returning();
  return created;
}

export async function getWebhookDeliveries(webhookId: string, limit = 20) {
  return db.query.apiWebhookDelivery.findMany({
    where: eq(apiWebhookDelivery.webhookId, webhookId),
    orderBy: desc(apiWebhookDelivery.attemptedAt),
    limit,
  });
}
