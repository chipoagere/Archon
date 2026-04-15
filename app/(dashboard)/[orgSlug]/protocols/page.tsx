import { notFound, redirect } from "next/navigation";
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
  const session = await getSession();

  if (!session) redirect("/login");

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const templates = await getOrganizationTemplates(organization.id);

  return <TemplateList templates={templates} orgSlug={orgSlug} organizationId={organization.id} />;
}
