import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/src/lib/db";
import { connectorCustomCheck, connectorProbeResult, externalConnector } from "@/src/lib/db/schema";
import { guardFeature } from "@/src/lib/auth/page-guard";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";
import { isAdmin } from "@/src/lib/auth/access";
import { isAiEnabled } from "@/src/lib/env";
import { summariseAuth } from "@/src/lib/connectors/credentials";
import { getCatalogueAction } from "@/src/lib/actions/connected-systems";
import {
  ConnectedSystemsView,
  type ConnectedSystem,
} from "@/src/components/compliance/connected-systems-view";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Connected systems" };

export default async function ConnectedSystemsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { ctx, entitled } = await guardFeature(orgSlug, FEATURES.ACCREDITATION);

  if (!entitled) {
    return (
      <FeaturePaywall
        orgSlug={orgSlug}
        feature={FEATURES.ACCREDITATION}
        requiredTier="pro"
        isAdmin={ctx.role === "owner" || ctx.role === "admin"}
      />
    );
  }
  if (!ctx) notFound();

  const [connectors, results, customChecks, catalogue] = await Promise.all([
    db.query.externalConnector.findMany({
      where: eq(externalConnector.organizationId, ctx.organizationId),
      orderBy: (t, { asc }) => [asc(t.name)],
    }),
    db.query.connectorProbeResult.findMany({
      where: eq(connectorProbeResult.organizationId, ctx.organizationId),
    }),
    db
      .select({
        id: connectorCustomCheck.id,
        connectorId: connectorCustomCheck.connectorId,
        key: connectorCustomCheck.key,
        title: connectorCustomCheck.title,
        capability: connectorCustomCheck.capability,
        description: connectorCustomCheck.description,
        approved: connectorCustomCheck.approved,
        proposedBy: connectorCustomCheck.proposedBy,
      })
      .from(connectorCustomCheck)
      .innerJoin(externalConnector, eq(connectorCustomCheck.connectorId, externalConnector.id))
      .where(eq(externalConnector.organizationId, ctx.organizationId)),
    getCatalogueAction(),
  ]);

  // The credential never leaves the server — only a description of it does.
  const systems: ConnectedSystem[] = connectors.map((connector) => ({
    id: connector.id,
    name: connector.name,
    baseUrl: connector.baseUrl,
    catalogueId: connector.catalogueId,
    status: connector.status,
    complianceEnabled: connector.complianceEnabled,
    allowPrivateNetwork: connector.allowPrivateNetwork,
    writeEnabled: connector.writeEnabled,
    lastProbedAt: connector.lastProbedAt,
    authSummary: (() => {
      const summary = summariseAuth(connector.auth);
      return { type: summary.type, hint: summary.hint, encrypted: summary.encrypted };
    })(),
    results: results
      .filter((r) => r.connectorId === connector.id)
      .map((r) => ({
        checkKey: r.checkKey,
        capability: r.capability,
        status: r.status,
        detail: r.detail,
        measuredAt: r.measuredAt,
      })),
    customChecks: customChecks
      .filter((row) => row.connectorId === connector.id)
      .map((row) => ({
        id: row.id,
        key: row.key,
        title: row.title,
        capability: row.capability,
        description: row.description,
        approved: row.approved,
        proposedBy: row.proposedBy,
      })),
  }));

  return (
    <ConnectedSystemsView
      orgSlug={orgSlug}
      catalogue={catalogue}
      systems={systems}
      isAdmin={isAdmin(ctx)}
      aiEnabled={isAiEnabled()}
    />
  );
}
