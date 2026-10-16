"use server";

import { revalidatePath } from "next/cache";
import { getSession } from "@/src/lib/auth/get-session";
import { tryWriteAccess } from "@/src/lib/auth/access";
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
import { openAuth, sealAuth, summariseAuth } from "@/src/lib/connectors/credentials";
import { logAuditEvent } from "./audit";
import { connectorFetch } from "@/src/lib/connectors/http";
import { db } from "@/src/lib/db";
import { connectorEndpoint, externalConnector } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import type { ConnectorAuth, ConnectorDirection, ConnectorResourceType } from "@/src/lib/db/schema";

/** Which organization owns the connector that this endpoint belongs to. */
async function endpointOrgId(endpointId: string): Promise<string | null> {
  const [row] = await db
    .select({ orgId: externalConnector.organizationId })
    .from(connectorEndpoint)
    .innerJoin(externalConnector, eq(connectorEndpoint.connectorId, externalConnector.id))
    .where(eq(connectorEndpoint.id, endpointId))
    .limit(1);
  return row?.orgId ?? null;
}

/**
 * Strip the credential from a connector before it crosses to the browser.
 *
 * `getConnectorsAction` used to return rows straight from the database, which
 * put the auth blob into the page payload of every administrator who opened the
 * integrations screen. Encrypting the column fixed the database dump; this
 * fixes the other half.
 */
function publicConnector<T extends { auth: unknown }>(connector: T) {
  const { auth, ...rest } = connector;
  return { ...rest, auth: summariseAuth(auth) };
}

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

/**
 * `requireAdmin`, for a mutation.
 *
 * Recording work is licensed, so every write in this module needs a current
 * licence as well as the admin role. Resolving the context twice costs nothing
 * — `getOrgContext` is request-cached — and keeping the two checks in separate
 * wrappers means the read actions below are not accidentally paywalled with
 * them.
 */
async function requireAdminWrite(orgSlug: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return auth;
  const licensed = await tryWriteAccess(orgSlug);
  if (!licensed.ok) return { ok: false as const, error: licensed.error };
  return auth;
}

// Auth headers are built inside `connectorFetch` — the one place a decrypted
// credential is allowed to touch a request.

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
    catalogueId?: string | null;
    complianceEnabled?: boolean;
    allowPrivateNetwork?: boolean;
  }
) {
  const auth = await requireAdminWrite(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { session, org } = auth;

  try {
    const connector = await createConnector({
      id: crypto.randomUUID(),
      organizationId: org.id,
      name: data.name,
      description: data.description ?? null,
      baseUrl: data.baseUrl.replace(/\/$/, ""),
      // Encrypted before it reaches Postgres.
      auth: sealAuth(data.auth) as ConnectorAuth,
      defaultHeaders: data.defaultHeaders ?? {},
      status: "active",
      catalogueId: data.catalogueId ?? null,
      complianceEnabled: data.complianceEnabled ?? true,
      allowPrivateNetwork: data.allowPrivateNetwork ?? false,
      createdBy: session.user.id,
    });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, connector: publicConnector(connector) };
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
    complianceEnabled?: boolean;
    allowPrivateNetwork?: boolean;
  }
) {
  const auth = await requireAdminWrite(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org } = auth;

  const existing = await getConnector(connectorId);
  if (!existing || existing.organizationId !== org.id) return { error: "Not found" };

  try {
    const updated = await updateConnector(connectorId, {
      ...data,
      baseUrl: data.baseUrl ? data.baseUrl.replace(/\/$/, "") : undefined,
      // Only re-seal when a new credential was actually supplied; an update
      // that leaves auth alone must not overwrite the stored one.
      auth: data.auth ? (sealAuth(data.auth) as ConnectorAuth) : undefined,
    });
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, connector: publicConnector(updated) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to update connector" };
  }
}

export async function deleteConnectorAction(orgSlug: string, connectorId: string) {
  const auth = await requireAdminWrite(orgSlug);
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
  return { success: true, connectors: connectors.map(publicConnector) };
}

// ── Test connector (ping the base URL) ───────────────────────────────────────

export async function testConnectorAction(orgSlug: string, connectorId: string) {
  const auth = await requireAdminWrite(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org, session } = auth;

  const connector = await getConnector(connectorId);
  if (!connector || connector.organizationId !== org.id) return { error: "Not found" };

  // Through the guarded chokepoint: SSRF-checked, timed out and size-capped.
  // This used to be a bare `fetch` on an administrator-supplied URL, which made
  // Archon's server a willing proxy into whatever network it sits in.
  const res = await connectorFetch({
    baseUrl: connector.baseUrl,
    method: "GET",
    auth: openAuth(connector.auth),
    headers: connector.defaultHeaders as Record<string, string>,
    allowPrivateNetwork: connector.allowPrivateNetwork,
    timeoutMs: 10_000,
  });

  const statusCode = res.status;
  const responseSnippet = res.text.slice(0, 500);
  const ok = res.ok;
  const errorMessage = res.error;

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
  const auth = await requireAdminWrite(orgSlug);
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
  const auth = await requireAdminWrite(orgSlug);
  if (!auth.ok) return { error: auth.error };

  const owner = await endpointOrgId(endpointId);
  if (owner !== auth.org.id) return { error: "Not found" };

  try {
    const updated = await updateEndpoint(endpointId, data);
    revalidatePath(`/${orgSlug}/settings/integrations`);
    return { success: true, endpoint: updated };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to update endpoint" };
  }
}

export async function deleteEndpointAction(orgSlug: string, endpointId: string) {
  const auth = await requireAdminWrite(orgSlug);
  if (!auth.ok) return { error: auth.error };

  const owner = await endpointOrgId(endpointId);
  if (owner !== auth.org.id) return { error: "Not found" };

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
  const auth = await requireAdminWrite(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org, session } = auth;

  const connector = await getConnector(connectorId);
  if (!connector || connector.organizationId !== org.id) return { error: "Connector not found" };

  const endpoint = connector.endpoints?.find((e) => e.id === endpointId);
  if (!endpoint) return { error: "Endpoint not found" };

  /**
   * Anything that is not a GET can change the far system, so it needs the
   * connection to have been deliberately granted write access.
   *
   * The gate is here, at the single point where an endpoint is executed,
   * rather than at the point endpoints are created — a connector whose write
   * permission is revoked must immediately stop being able to write through
   * endpoints that already exist.
   */
  const isWrite = endpoint.method !== "GET";

  if (isWrite && !connector.writeEnabled) {
    return {
      error:
        `"${connector.name}" is connected read-only, so this ${endpoint.method} was refused. ` +
        "Enable writing for this connection if Archon should be able to change that system.",
    };
  }

  const pathWithVars = interpolate(endpoint.path, vars);
  const query = Object.fromEntries(
    Object.entries(endpoint.queryParams as Record<string, string>).map(([k, v]) => [
      k,
      interpolate(v, vars),
    ]),
  );

  const bodyObject =
    endpoint.bodyTemplate && ["POST", "PUT", "PATCH"].includes(endpoint.method)
      ? (interpolateObj(endpoint.bodyTemplate, vars) as Record<string, unknown>)
      : undefined;

  const res = await connectorFetch({
    baseUrl: connector.baseUrl,
    path: pathWithVars,
    method: endpoint.method as "GET" | "POST" | "PUT" | "PATCH" | "DELETE",
    auth: openAuth(connector.auth),
    headers: connector.defaultHeaders as Record<string, string>,
    query,
    body: bodyObject,
    allowPrivateNetwork: connector.allowPrivateNetwork,
    timeoutMs: 30_000,
  });

  const statusCode = res.status;
  const ok = res.ok;
  const errorMessage = res.error;
  const responseData: unknown = res.json ?? { raw: res.text.slice(0, 1000) };
  const url = `${connector.baseUrl}${pathWithVars}`;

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
    requestBody: bodyObject ?? null,
    responseBody: responseData as Record<string, unknown>,
    errorMessage,
    recordsAffected: recordCount,
    triggeredBy: session.user.id,
  });

  /**
   * A write to another laboratory system belongs in the audit chain, not only
   * in the connector's own sync log.
   *
   * The sync log is operational — it exists to debug an integration and can be
   * pruned. The audit chain is the tamper-evident record an assessor reads, and
   * "Archon changed a record in the LIMS" is exactly the sort of event they are
   * looking for. Reads are not chained: they change nothing, and one row per
   * poll would bury the events that matter.
   */
  if (isWrite) {
    await logAuditEvent({
      action: "CONNECTOR_WRITE",
      resourceType: "CONNECTOR",
      resourceId: connector.id,
      organizationId: org.id,
      metadata: {
        system: connector.name,
        endpoint: endpoint.name,
        method: endpoint.method,
        url,
        resourceType: endpoint.resourceType,
        succeeded: ok,
        statusCode,
        recordsAffected: recordCount,
        error: errorMessage,
      },
    });
  }

  await updateConnector(connectorId, { lastSyncAt: new Date() });
  revalidatePath(`/${orgSlug}/settings/integrations`);

  return { ok, statusCode, responseData, errorMessage, recordsAffected: recordCount };
}

/**
 * Grant or revoke this connection's ability to change the far system.
 *
 * Separate from the general update action so it cannot be flipped as a side
 * effect of editing a name or a URL, and so the grant carries its own audit
 * entry naming who made the decision.
 */
export async function setWriteEnabledAction(
  orgSlug: string,
  connectorId: string,
  enabled: boolean,
) {
  const auth = await requireAdminWrite(orgSlug);
  if (!auth.ok) return { error: auth.error };
  const { org, session } = auth;

  const connector = await getConnector(connectorId);
  if (!connector || connector.organizationId !== org.id) return { error: "Not found" };

  await updateConnector(connectorId, { writeEnabled: enabled });

  await logAuditEvent({
    action: "UPDATE_CONNECTOR",
    resourceType: "CONNECTOR",
    resourceId: connectorId,
    organizationId: org.id,
    metadata: {
      system: connector.name,
      change: enabled ? "write access granted" : "write access revoked",
      grantedBy: session.user.id,
    },
  });

  revalidatePath(`/${orgSlug}/settings/integrations`);
  revalidatePath(`/${orgSlug}/compliance/systems`);
  return { success: true };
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
