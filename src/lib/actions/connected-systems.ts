"use server";

/**
 * Connecting a system, from the catalogue.
 *
 * The distinction from `connectors.ts` is worth stating: that file is the
 * general-purpose integration builder — arbitrary endpoints, field mappings,
 * data moving in and out. This one is the compliance path. It creates a
 * connector from a catalogue entry, verifies the credential once, and from then
 * on the sweep interrogates it.
 *
 * They share a table because they are the same object seen from two angles: a
 * connection to somebody else's system. What differs is what Archon does with
 * it.
 */

import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { connectorProbeResult, externalConnector } from "@/src/lib/db/schema";
import { tryOrgAccess, requireRole, type OrgContext } from "@/src/lib/auth/access";
import { canStoreCredentials, sealAuth, summariseAuth } from "@/src/lib/connectors/credentials";
import { connectorFetch } from "@/src/lib/connectors/http";
import { catalogueEntry, CONNECTOR_CATALOGUE } from "@/src/lib/connectors/catalogue";
import { probeSystem, assessEstate } from "@/src/lib/connectors/probe-runner";
import { logAuditEvent } from "./audit";
import type { ConnectorAuth } from "@/src/lib/db/schema";

async function requireAdmin(
  orgSlug: string,
): Promise<{ ok: true; ctx: OrgContext } | { ok: false; error: string }> {
  const auth = await tryOrgAccess(orgSlug);
  if (!auth.ok) return auth;
  try {
    requireRole(auth.ctx, "owner", "admin");
  } catch {
    return { ok: false, error: "Connecting a system requires the owner or admin role." };
  }
  return auth;
}

/** The catalogue, for the picker. Contains no secrets and no per-org state. */
export async function getCatalogueAction() {
  return CONNECTOR_CATALOGUE.map((entry) => ({
    id: entry.id,
    name: entry.name,
    vendor: entry.vendor,
    category: entry.category,
    summary: entry.summary,
    baseUrlExample: entry.baseUrlExample,
    authKind: entry.authKind,
    authHeaderName: entry.authHeaderName,
    credentialHint: entry.credentialHint,
    docsUrl: entry.docsUrl,
    typicallyOnPremise: entry.typicallyOnPremise ?? false,
    checks: entry.checks.map((c) => ({
      key: c.key,
      title: c.title,
      capability: c.capability,
      description: c.description,
    })),
  }));
}

/**
 * Connect a system.
 *
 * The credential is verified before the row is written. Storing a key that has
 * never worked produces a connector that fails silently on every sweep and a
 * quality manager who believes a system is being watched when it is not — worse
 * than not connecting it at all.
 */
export async function connectSystemAction(
  orgSlug: string,
  input: {
    catalogueId: string;
    name: string;
    baseUrl: string;
    auth: ConnectorAuth;
    allowPrivateNetwork?: boolean;
  },
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  const entry = catalogueEntry(input.catalogueId);
  if (!entry) return { success: false as const, error: "Unknown system type." };

  // Checked before the credential is even sent anywhere. A deployment that
  // cannot encrypt has no business holding another system's key.
  if (input.auth.type !== "none" && !canStoreCredentials()) {
    return {
      success: false as const,
      error:
        "This deployment has no ENCRYPTION_KEY configured, so a credential for another system " +
        "cannot be stored safely. Generate one with `openssl rand -hex 32`, set ENCRYPTION_KEY " +
        "in the environment, and restart Archon.",
    };
  }

  const baseUrl = input.baseUrl.trim().replace(/\/$/, "");
  if (!baseUrl) return { success: false as const, error: "A base URL is required." };

  // Verify before storing.
  const probe = await connectorFetch({
    baseUrl,
    path: entry.verify.path,
    method: entry.verify.method ?? "GET",
    query: entry.verify.query,
    auth: input.auth,
    allowPrivateNetwork: input.allowPrivateNetwork ?? false,
    timeoutMs: 15_000,
  });

  if (probe.blocked) {
    return {
      success: false as const,
      error:
        `${probe.error} ` +
        (input.allowPrivateNetwork
          ? ""
          : "If this system is on your internal network, tick “this system is on our own network” and try again."),
    };
  }

  if (probe.status === null) {
    return { success: false as const, error: `Could not reach ${baseUrl}. ${probe.error ?? ""}`.trim() };
  }

  if (probe.status === 401 || probe.status === 403) {
    return {
      success: false as const,
      error: "The system answered, but rejected that credential. Check the key and the rights it carries.",
    };
  }

  const id = crypto.randomUUID();

  const [created] = await db
    .insert(externalConnector)
    .values({
      id,
      organizationId: ctx.organizationId,
      name: input.name.trim() || entry.name,
      description: entry.summary,
      baseUrl,
      auth: sealAuth(input.auth) as ConnectorAuth,
      defaultHeaders: {},
      status: "active",
      catalogueId: entry.id,
      complianceEnabled: true,
      allowPrivateNetwork: input.allowPrivateNetwork ?? false,
      createdBy: ctx.userId,
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    .returning();

  await logAuditEvent({
    action: "CREATE_CONNECTOR",
    resourceType: "CONNECTOR",
    resourceId: id,
    organizationId: ctx.organizationId,
    metadata: {
      catalogueId: entry.id,
      system: entry.name,
      baseUrl,
      authType: input.auth.type,
      allowPrivateNetwork: input.allowPrivateNetwork ?? false,
      verifiedStatus: probe.status,
    },
  });

  // Measure it straight away, so the screen has something true on it.
  try {
    await probeSystem(created);
  } catch (error) {
    console.error("Initial probe failed for new connector:", error);
  }

  revalidatePath(`/${orgSlug}/compliance/systems`);

  return {
    success: true as const,
    connector: { ...created, auth: summariseAuth(created.auth) },
  };
}

/** Re-interrogate one system now. */
export async function probeSystemAction(orgSlug: string, connectorId: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  const connector = await db.query.externalConnector.findFirst({
    where: and(
      eq(externalConnector.id, connectorId),
      eq(externalConnector.organizationId, ctx.organizationId),
    ),
  });
  if (!connector) return { success: false as const, error: "System not found." };

  try {
    const assessment = await probeSystem(connector);

    for (const result of assessment.results) {
      await db
        .insert(connectorProbeResult)
        .values({
          id: crypto.randomUUID(),
          connectorId: connector.id,
          organizationId: ctx.organizationId,
          checkKey: result.checkKey,
          capability: result.capability,
          status: result.status,
          detail: result.detail,
          statusCode: result.statusCode,
          durationMs: result.durationMs,
          measuredAt: new Date(),
        })
        .onConflictDoUpdate({
          target: [connectorProbeResult.connectorId, connectorProbeResult.checkKey],
          set: {
            capability: result.capability,
            status: result.status,
            detail: result.detail,
            statusCode: result.statusCode,
            durationMs: result.durationMs,
            measuredAt: new Date(),
          },
        });
    }

    await db
      .update(externalConnector)
      .set({ lastProbedAt: new Date() })
      .where(eq(externalConnector.id, connector.id));

    revalidatePath(`/${orgSlug}/compliance/systems`);
    return { success: true as const, assessment };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "The system could not be interrogated.",
    };
  }
}

/** Interrogate the whole estate now, without waiting for the sweep. */
export async function probeEstateAction(orgSlug: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };

  try {
    const estate = await assessEstate(auth.ctx.organizationId);
    revalidatePath(`/${orgSlug}/compliance/systems`);
    return {
      success: true as const,
      probed: estate.probedSystemCount,
      unreachable: estate.unreachableSystemCount,
      failures: estate.systems.reduce(
        (n, s) => n + s.results.filter((r) => r.status === "FAIL").length,
        0,
      ),
    };
  } catch (error) {
    return {
      success: false as const,
      error: error instanceof Error ? error.message : "The estate could not be interrogated.",
    };
  }
}

/** Rotate the stored credential for a system. */
export async function rotateCredentialAction(
  orgSlug: string,
  connectorId: string,
  newAuth: ConnectorAuth,
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  if (newAuth.type !== "none" && !canStoreCredentials()) {
    return {
      success: false as const,
      error:
        "This deployment has no ENCRYPTION_KEY configured, so a credential cannot be stored " +
        "safely. The existing one has been kept.",
    };
  }

  const connector = await db.query.externalConnector.findFirst({
    where: and(
      eq(externalConnector.id, connectorId),
      eq(externalConnector.organizationId, ctx.organizationId),
    ),
  });
  if (!connector) return { success: false as const, error: "System not found." };

  const entry = catalogueEntry(connector.catalogueId);

  // Prove the new credential works before discarding the old one.
  const probe = await connectorFetch({
    baseUrl: connector.baseUrl,
    path: entry?.verify.path ?? "/",
    method: entry?.verify.method ?? "GET",
    query: entry?.verify.query,
    auth: newAuth,
    allowPrivateNetwork: connector.allowPrivateNetwork,
    timeoutMs: 15_000,
  });

  if (probe.status === 401 || probe.status === 403) {
    return {
      success: false as const,
      error: "That credential was rejected by the system. The existing one has been kept.",
    };
  }
  if (probe.status === null) {
    return {
      success: false as const,
      error: `Could not reach the system to verify the new credential. ${probe.error ?? ""}`.trim(),
    };
  }

  await db
    .update(externalConnector)
    .set({ auth: sealAuth(newAuth) as ConnectorAuth, updatedAt: new Date() })
    .where(eq(externalConnector.id, connectorId));

  await logAuditEvent({
    action: "UPDATE_CONNECTOR",
    resourceType: "CONNECTOR",
    resourceId: connectorId,
    organizationId: ctx.organizationId,
    metadata: { change: "credential rotated", authType: newAuth.type },
  });

  revalidatePath(`/${orgSlug}/compliance/systems`);
  return { success: true as const };
}

/** Stop interrogating a system without deleting the connection. */
export async function setComplianceEnabledAction(
  orgSlug: string,
  connectorId: string,
  enabled: boolean,
) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  const result = await db
    .update(externalConnector)
    .set({ complianceEnabled: enabled, updatedAt: new Date() })
    .where(
      and(
        eq(externalConnector.id, connectorId),
        eq(externalConnector.organizationId, ctx.organizationId),
      ),
    )
    .returning();

  if (result.length === 0) return { success: false as const, error: "System not found." };

  await logAuditEvent({
    action: "UPDATE_CONNECTOR",
    resourceType: "CONNECTOR",
    resourceId: connectorId,
    organizationId: ctx.organizationId,
    metadata: { complianceEnabled: enabled },
  });

  revalidatePath(`/${orgSlug}/compliance/systems`);
  return { success: true as const };
}

/** Disconnect a system and discard its stored credential and findings. */
export async function disconnectSystemAction(orgSlug: string, connectorId: string) {
  const auth = await requireAdmin(orgSlug);
  if (!auth.ok) return { success: false as const, error: auth.error };
  const { ctx } = auth;

  const deleted = await db
    .delete(externalConnector)
    .where(
      and(
        eq(externalConnector.id, connectorId),
        eq(externalConnector.organizationId, ctx.organizationId),
      ),
    )
    .returning();

  if (deleted.length === 0) return { success: false as const, error: "System not found." };

  await logAuditEvent({
    action: "DELETE_CONNECTOR",
    resourceType: "CONNECTOR",
    resourceId: connectorId,
    organizationId: ctx.organizationId,
    metadata: { name: deleted[0].name, catalogueId: deleted[0].catalogueId },
  });

  revalidatePath(`/${orgSlug}/compliance/systems`);
  return { success: true as const };
}
