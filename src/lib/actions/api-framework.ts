"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/src/lib/auth/get-session";
import { tryWriteAccess } from "@/src/lib/auth/access";
import { getMember } from "@/src/lib/db/queries/members";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import {
  createApiKey,
  revokeApiKey,
  createApiWebhook,
  updateApiWebhook,
  deleteApiWebhook,
  getApiWebhook,
  logWebhookDelivery,
} from "@/src/lib/db/queries/api-framework";

// ── Auth helper ───────────────────────────────────────────────────────────────

type AdminAuth =
  | { ok: false; error: string }
  | {
      ok: true;
      session: NonNullable<Awaited<ReturnType<typeof getSession>>>;
      org: NonNullable<Awaited<ReturnType<typeof getOrganizationBySlug>>>;
    };

async function requireAdmin(orgSlug: string): Promise<AdminAuth> {
  // Every action in this module writes — keys, webhooks, test deliveries — so
  // the licence check belongs in the shared preamble rather than in six places.
  const licensed = await tryWriteAccess(orgSlug);
  if (!licensed.ok) return { ok: false, error: licensed.error };

  const session = await getSession();
  if (!session) return { ok: false, error: "Unauthorized" };
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { ok: false, error: "Organization not found" };
  const member = await getMember(org.id, session.user.id);
  if (!member || (member.role !== "owner" && member.role !== "admin")) {
    return { ok: false, error: "Permission denied" };
  }
  return { ok: true, session, org };
}

// ── SHA-256 helper ────────────────────────────────────────────────────────────

async function sha256(text: string): Promise<string> {
  const encoder = new TextEncoder();
  const data = encoder.encode(text);
  const hashBuffer = await crypto.subtle.digest("SHA-256", data);
  const hashArray = Array.from(new Uint8Array(hashBuffer));
  return hashArray.map((b) => b.toString(16).padStart(2, "0")).join("");
}

function generateSecureKey(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
  return `ak_${hex}`;
}

// ── API Key Actions ───────────────────────────────────────────────────────────

export async function createApiKeyAction(
  orgSlug: string,
  name: string,
  scopes: string[],
  expiresAt?: Date | null
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { session, org } = auth;

  const plaintext = generateSecureKey();
  const keyHash = await sha256(plaintext);
  const keyPrefix = plaintext.slice(0, 10); // "ak_" + 7 chars

  try {
    const key = await createApiKey({
      organizationId: org.id,
      name,
      keyHash,
      keyPrefix,
      scopes,
      expiresAt: expiresAt ?? null,
      createdBy: session.user.id,
    });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    // Return the plaintext key ONCE — it cannot be retrieved again
    return { success: true, key, plaintext };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to create API key" };
  }
}

export async function revokeApiKeyAction(id: string, orgSlug: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  try {
    await revokeApiKey(id, org.id);
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to revoke API key" };
  }
}

// ── Webhook Actions ───────────────────────────────────────────────────────────

export async function createWebhookAction(
  orgSlug: string,
  data: { name: string; url: string; secret?: string; events: string[] }
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { session, org } = auth;

  try {
    const webhook = await createApiWebhook({
      organizationId: org.id,
      name: data.name,
      url: data.url,
      secret: data.secret || null,
      events: data.events,
      createdBy: session.user.id,
    });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, webhook };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to create webhook" };
  }
}

export async function updateWebhookAction(
  id: string,
  orgSlug: string,
  data: { name?: string; url?: string; secret?: string | null; events?: string[]; status?: string }
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const webhook = await getApiWebhook(id);
  if (!webhook || webhook.organizationId !== org.id) return { error: "Not found" };

  try {
    const updated = await updateApiWebhook(id, data);
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, webhook: updated };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to update webhook" };
  }
}

export async function deleteWebhookAction(id: string, orgSlug: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const webhook = await getApiWebhook(id);
  if (!webhook || webhook.organizationId !== org.id) return { error: "Not found" };

  try {
    await deleteApiWebhook(id, org.id);
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to delete webhook" };
  }
}

export async function testWebhookAction(id: string, orgSlug: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const webhook = await getApiWebhook(id);
  if (!webhook || webhook.organizationId !== org.id) return { error: "Not found" };

  const payload: Record<string, unknown> = {
    event: "ping",
    source: "archon",
    organization: org.name,
    timestamp: new Date().toISOString(),
  };

  let statusCode: number | null = null;
  let responseBody: string | null = null;
  let success = false;

  try {
    const headers: Record<string, string> = {
      "Content-Type": "application/json",
      "User-Agent": "Archon-Webhook/1.0",
      "X-Archon-Event": "ping",
    };
    if (webhook.secret) {
      headers["X-Webhook-Secret"] = webhook.secret;
    }

    const res = await fetch(webhook.url, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });

    statusCode = res.status;
    responseBody = await res.text().catch(() => null);
    success = res.ok;

    await updateApiWebhook(id, {
      lastTriggeredAt: new Date(),
      failureCount: success ? 0 : (webhook.failureCount ?? 0) + 1,
      status: success ? "active" : webhook.status,
    });
  } catch (err) {
    responseBody = err instanceof Error ? err.message : "Network error";
    await updateApiWebhook(id, {
      failureCount: (webhook.failureCount ?? 0) + 1,
    });
  }

  await logWebhookDelivery({
    webhookId: id,
    event: "ping",
    payload,
    statusCode,
    responseBody,
    success,
  });

  revalidatePath(`/${orgSlug}/settings/integrations`);
  return { success, statusCode, responseBody };
}
