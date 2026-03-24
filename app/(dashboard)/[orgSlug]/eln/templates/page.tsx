import { notFound, redirect } from "next/navigation";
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
  const session = await getSession();
  if (!session) redirect("/login");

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
