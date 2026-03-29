import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getOrgIntegrations } from "@/src/lib/db/queries/integrations";
import { getSession } from "@/src/lib/auth/get-session";
import { notFound } from "next/navigation";
import { IntegrationsClient } from "./integrations-client";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Integrations" };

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

  const integrations = await getOrgIntegrations(org.id);

  return (
    <IntegrationsClient
      orgSlug={orgSlug}
      integrations={integrations}
    />
  );
}
