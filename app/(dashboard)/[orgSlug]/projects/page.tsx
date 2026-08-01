import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { guardOrg } from "@/src/lib/auth/page-guard";
import { getProjects } from "@/src/lib/db/queries/projects";
import { ProjectsView } from "@/src/components/dashboard/projects-view";
import { notFound } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";

export default async function ProjectsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  // Verifies membership of this organization, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  await guardOrg(orgSlug);

  const organization = await getOrganizationBySlug(orgSlug);

  if (!organization) {
    notFound();
  }

  const projects = await getProjects(organization.id);

  return <ProjectsView projects={projects} />;
}