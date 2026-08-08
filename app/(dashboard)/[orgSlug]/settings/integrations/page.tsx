import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getApiKeys, getApiWebhooks } from "@/src/lib/db/queries/api-framework";
import { getConnectors } from "@/src/lib/db/queries/connectors";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { notFound } from "next/navigation";
import { ApiFrameworkClient } from "./api-framework-client";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "API & Integrations" };

export default async function IntegrationsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;

  // API keys and connector credentials are administrative secrets, so this page
  // requires an owner or administrator — not merely membership.
  const ctx = await guardLabWide(orgSlug);
  if (ctx.role !== "owner" && ctx.role !== "admin") notFound();

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) notFound();

  const [apiKeys, webhooks, connectors] = await Promise.all([
    getApiKeys(org.id),
    getApiWebhooks(org.id),
    getConnectors(org.id),
  ]);

  return (
    <ApiFrameworkClient
      orgSlug={orgSlug}
      initialApiKeys={apiKeys}
      initialWebhooks={webhooks}
      initialConnectors={connectors}
    />
  );
}
