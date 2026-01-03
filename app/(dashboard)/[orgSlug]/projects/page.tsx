import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getProjects } from "@/src/lib/db/queries/projects";
import { ProjectsView } from "@/src/components/dashboard/projects-view";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";

export default async function ProjectsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const organization = await getOrganizationBySlug(orgSlug);

  if (!organization) {
    notFound();
  }

  const projects = await getProjects(organization.id);

  return <ProjectsView projects={projects} />;
}