import { notFound } from "next/navigation";
import { guardLabWide } from "@/src/lib/auth/page-guard";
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
  // The protocol library belongs to the laboratory, not to any one study, so
  // somebody here on a single research does not get it. They run protocols from
  // inside their own research instead.
  await guardLabWide(orgSlug);

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const templates = await getOrganizationTemplates(organization.id);

  return <TemplateList templates={templates} orgSlug={orgSlug} organizationId={organization.id} />;
}
