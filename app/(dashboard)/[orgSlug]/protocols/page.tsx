import { notFound } from "next/navigation";
import { guardOrg } from "@/src/lib/auth/page-guard";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getOrganizationTemplates } from "@/src/lib/db/queries/protocol-templates";
import { TemplateList } from "@/src/components/protocols/template-list";

export default async function ProtocolsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  // Verifies membership of this organization, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  await guardOrg(orgSlug);

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const templates = await getOrganizationTemplates(organization.id);

  return <TemplateList templates={templates} orgSlug={orgSlug} organizationId={organization.id} />;
}
