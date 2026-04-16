import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getApiKeys, getApiWebhooks } from "@/src/lib/db/queries/api-framework";
import { getConnectors } from "@/src/lib/db/queries/connectors";
import { getSession } from "@/src/lib/auth/get-session";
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
  const session = await getSession();
  if (!session) return null;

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
