"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/src/lib/auth/get-session";
import { getMember } from "@/src/lib/db/queries/members";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import {
  getConnectors,
  getConnector,
  createConnector,
  updateConnector,
  deleteConnector,
  createEndpoint,
  updateEndpoint,
  deleteEndpoint,
  createSyncLog,
  getSyncLogs,
} from "@/src/lib/db/queries/connectors";
import type { ConnectorAuth, ConnectorDirection, ConnectorResourceType } from "@/src/lib/db/schema";

// ── Auth helper ───────────────────────────────────────────────────────────────

async function requireAdmin(orgSlug: string) {
  const session = await getSession();
  if (!session) return { ok: false as const, error: "Unauthorized" };
  const org = await getOrganizationBySlug(orgSlug);
  if (!org) return { ok: false as const, error: "Organization not found" };
  const member = await getMember(org.id, session.user.id);
  if (!member || (member.role !== "owner" && member.role !== "admin"))
    return { ok: false as const, error: "Permission denied" };
  return { ok: true as const, session, org };
}

// ── Build request headers from connector auth ────────────────────────────────

function buildAuthHeaders(auth: ConnectorAuth): Record<string, string> {
  switch (auth.type) {
    case "bearer":
      return { Authorization: `Bearer ${auth.token}` };
    case "api_key":
      return { [auth.headerName]: auth.value };
    case "basic": {
      const encoded = Buffer.from(`${auth.username}:${auth.password}`).toString("base64");
      return { Authorization: `Basic ${encoded}` };
    }
    case "none":
    default:
      return {};
  }
}

// ── Template interpolation: replace {{field}} with values ────────────────────

function interpolate(template: string, vars: Record<string, string>): string {
  return template.replace(/\{\{(\w+)\}\}/g, (_, key) => vars[key] ?? "");
}

function interpolateObj(obj: unknown, vars: Record<string, string>): unknown {
  if (typeof obj === "string") return interpolate(obj, vars);
  if (Array.isArray(obj)) return obj.map((v) => interpolateObj(v, vars));
  if (obj && typeof obj === "object") {
    return Object.fromEntries(
      Object.entries(obj as Record<string, unknown>).map(([k, v]) => [k, interpolateObj(v, vars)])
    );
  }
  return obj;
}

// ── Connector CRUD ────────────────────────────────────────────────────────────

export async function createConnectorAction(
  orgSlug: string,
  data: {
    name: string;
    description?: string;
    baseUrl: string;
    auth: ConnectorAuth;
    defaultHeaders?: Record<string, string>;
  }
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { session, org } = auth;

  try {
    const connector = await createConnector({
      id: crypto.randomUUID(),
      organizationId: org.id,
      name: data.name,
      description: data.description ?? null,
      baseUrl: data.baseUrl.replace(/\/$/, ""),
      auth: data.auth,
      defaultHeaders: data.defaultHeaders ?? {},
      status: "active",
      createdBy: session.user.id,
    });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, connector };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to create connector" };
  }
}

export async function updateConnectorAction(
  orgSlug: string,
  connectorId: string,
  data: {
    name?: string;
    description?: string;
    baseUrl?: string;
    auth?: ConnectorAuth;
    defaultHeaders?: Record<string, string>;
    status?: string;
  }
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const existing = await getConnector(connectorId);
  if (!existing || existing.organizationId !== org.id) return { error: "Not found" };

  try {
    const updated = await updateConnector(connectorId, {
      ...data,
      baseUrl: data.baseUrl ? data.baseUrl.replace(/\/$/, "") : undefined,
    });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, connector: updated };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to update connector" };
  }
}

export async function deleteConnectorAction(orgSlug: string, connectorId: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const existing = await getConnector(connectorId);
  if (!existing || existing.organizationId !== org.id) return { error: "Not found" };

  try {
    await deleteConnector(connectorId);
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to delete connector" };
  }
}

export async function getConnectorsAction(orgSlug: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;
  const connectors = await getConnectors(org.id);
  return { success: true, connectors };
}

// ── Test connector (ping the base URL) ───────────────────────────────────────

export async function testConnectorAction(orgSlug: string, connectorId: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org, session } = auth;

  const connector = await getConnector(connectorId);
  if (!connector || connector.organizationId !== org.id) return { error: "Not found" };

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "Archon-Connector/1.0",
    ...connector.defaultHeaders,
    ...buildAuthHeaders(connector.auth as ConnectorAuth),
  };

  let statusCode: number | null = null;
  let responseSnippet: string | null = null;
  let ok = false;
  let errorMessage: string | null = null;

  try {
    const res = await fetch(connector.baseUrl, {
      method: "GET",
      headers,
      signal: AbortSignal.timeout(10_000),
    });
    statusCode = res.status;
    const text = await res.text().catch(() => "");
    responseSnippet = text.slice(0, 500);
    ok = res.ok;
    if (!ok) errorMessage = `HTTP ${res.status}`;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Network error";
  }

  await createSyncLog({
    id: crypto.randomUUID(),
    connectorId: connector.id,
    endpointId: null,
    direction: "outbound",
    status: ok ? "success" : "error",
    statusCode,
    requestUrl: connector.baseUrl,
    requestBody: null,
    responseBody: responseSnippet ? { snippet: responseSnippet } : null,
    errorMessage,
    recordsAffected: 0,
    triggeredBy: session.user.id,
  });

  await updateConnector(connectorId, {
    status: ok ? "active" : "error",
    lastSyncAt: new Date(),
  });

  revalidatePath(`/${orgSlug}/settings/integrations`);
  return { ok, statusCode, responseSnippet, errorMessage };
}

// ── Endpoint CRUD ─────────────────────────────────────────────────────────────

export async function createEndpointAction(
  orgSlug: string,
  connectorId: string,
  data: {
    name: string;
    description?: string;
    method: string;
    path: string;
    direction: ConnectorDirection;
    resourceType: ConnectorResourceType;
    bodyTemplate?: Record<string, unknown>;
    fieldMappings?: Array<{ archonField: string; externalField: string; transform?: string }>;
    queryParams?: Record<string, string>;
  }
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const connector = await getConnector(connectorId);
  if (!connector || connector.organizationId !== org.id) return { error: "Connector not found" };

  try {
    const endpoint = await createEndpoint({
      id: crypto.randomUUID(),
      connectorId,
      name: data.name,
      description: data.description ?? null,
      method: data.method.toUpperCase(),
      path: data.path.startsWith("/") ? data.path : `/${data.path}`,
      direction: data.direction,
      resourceType: data.resourceType,
      bodyTemplate: data.bodyTemplate ?? null,
      fieldMappings: data.fieldMappings ?? [],
      queryParams: data.queryParams ?? {},
      enabled: true,
    });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, endpoint };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to create endpoint" };
  }
}

export async function updateEndpointAction(
  orgSlug: string,
  endpointId: string,
  data: Partial<{
    name: string;
    description: string;
    method: string;
    path: string;
    direction: ConnectorDirection;
    resourceType: ConnectorResourceType;
    bodyTemplate: Record<string, unknown>;
    fieldMappings: Array<{ archonField: string; externalField: string; transform?: string }>;
    queryParams: Record<string, string>;
    enabled: boolean;
  }>
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };

  try {
    const updated = await updateEndpoint(endpointId, data);
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, endpoint: updated };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to update endpoint" };
  }
}

export async function deleteEndpointAction(orgSlug: string, endpointId: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };

  try {
    await deleteEndpoint(endpointId);
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to delete endpoint" };
  }
}

// ── Execute an endpoint (manual sync trigger) ─────────────────────────────────

export async function executeEndpointAction(
  orgSlug: string,
  connectorId: string,
  endpointId: string,
  vars: Record<string, string> = {}
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org, session } = auth;

  const connector = await getConnector(connectorId);
  if (!connector || connector.organizationId !== org.id) return { error: "Connector not found" };

  const endpoint = connector.endpoints?.find((e) => e.id === endpointId);
  if (!endpoint) return { error: "Endpoint not found" };

  const pathWithVars = interpolate(endpoint.path, vars);
  const queryString = Object.entries(endpoint.queryParams as Record<string, string>)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(interpolate(v, vars))}`)
    .join("&");

  const url = `${connector.baseUrl}${pathWithVars}${queryString ? `?${queryString}` : ""}`;

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "User-Agent": "Archon-Connector/1.0",
    ...(connector.defaultHeaders as Record<string, string>),
    ...buildAuthHeaders(connector.auth as ConnectorAuth),
  };

  const body =
    endpoint.bodyTemplate && ["POST", "PUT", "PATCH"].includes(endpoint.method)
      ? JSON.stringify(interpolateObj(endpoint.bodyTemplate, vars))
      : undefined;

  let statusCode: number | null = null;
  let responseData: unknown = null;
  let ok = false;
  let errorMessage: string | null = null;

  try {
    const res = await fetch(url, {
      method: endpoint.method,
      headers,
      body,
      signal: AbortSignal.timeout(30_000),
    });
    statusCode = res.status;
    const text = await res.text().catch(() => "");
    try { responseData = JSON.parse(text); } catch { responseData = { raw: text.slice(0, 1000) }; }
    ok = res.ok;
    if (!ok) errorMessage = `HTTP ${res.status}`;
  } catch (err) {
    errorMessage = err instanceof Error ? err.message : "Network error";
  }

  const recordCount = Array.isArray(responseData)
    ? responseData.length
    : responseData && typeof responseData === "object" && "data" in (responseData as object)
      ? Array.isArray((responseData as { data: unknown }).data)
        ? ((responseData as { data: unknown[] }).data).length
        : 1
      : ok ? 1 : 0;

  await createSyncLog({
    id: crypto.randomUUID(),
    connectorId: connector.id,
    endpointId: endpoint.id,
    direction: endpoint.direction,
    status: ok ? "success" : "error",
    statusCode,
    requestUrl: url,
    requestBody: body ? JSON.parse(body) : null,
    responseBody: responseData as Record<string, unknown>,
    errorMessage,
    recordsAffected: recordCount,
    triggeredBy: session.user.id,
  });

  await updateConnector(connectorId, { lastSyncAt: new Date() });
  revalidatePath(`/${orgSlug}/settings/integrations`);

  return { ok, statusCode, responseData, errorMessage, recordsAffected: recordCount };
}

// ── Get sync logs for a connector ────────────────────────────────────────────

export async function getConnectorLogsAction(orgSlug: string, connectorId: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const connector = await getConnector(connectorId);
  if (!connector || connector.organizationId !== org.id) return { error: "Not found" };

  const logs = await getSyncLogs(connectorId);
  return { success: true, logs };
}
