import { eq } from "drizzle-orm";
import { notFound } from "next/navigation";
import { db } from "@/src/lib/db";
import { connectorProbeResult, externalConnector } from "@/src/lib/db/schema";
import { guardFeature } from "@/src/lib/auth/page-guard";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";
import { isAdmin } from "@/src/lib/auth/access";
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

  const [connectors, results, catalogue] = await Promise.all([
    db.query.externalConnector.findMany({
      where: eq(externalConnector.organizationId, ctx.organizationId),
      orderBy: (t, { asc }) => [asc(t.name)],
    }),
    db.query.connectorProbeResult.findMany({
      where: eq(connectorProbeResult.organizationId, ctx.organizationId),
    }),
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
  }));

  return (
    <ConnectedSystemsView
      orgSlug={orgSlug}
      catalogue={catalogue}
      systems={systems}
      isAdmin={isAdmin(ctx)}
    />
  );
}
