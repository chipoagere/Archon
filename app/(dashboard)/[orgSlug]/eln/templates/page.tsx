import { notFound } from "next/navigation";
import { guardOrg } from "@/src/lib/auth/page-guard";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getTemplatesByOrg } from "@/src/lib/db/queries/notebook-templates";
import { getProjects } from "@/src/lib/db/queries/projects";
import { TemplatesView } from "@/src/components/notebooks/templates-view";

export default async function NotebookTemplatesPage({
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

  const [templates, projects] = await Promise.all([
    getTemplatesByOrg(organization.id),
    getProjects(organization.id),
  ]);

  return (
    <TemplatesView
      templates={templates as any}
      projects={projects}
      orgSlug={orgSlug}
    />
  );
}
