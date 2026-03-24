import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getDataSetsByOrg } from "@/src/lib/db/queries/datasets";
import { getProjects } from "@/src/lib/db/queries/projects";
import { DatasetsView } from "@/src/components/research/datasets-view";

export default async function DatasetsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await getSession();
  if (!session) redirect("/login");

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const [datasets, projects] = await Promise.all([
    getDataSetsByOrg(organization.id),
    getProjects(organization.id),
  ]);

  return (
    <DatasetsView
      datasets={datasets as any}
      projects={projects}
      organizationId={organization.id}
      orgSlug={orgSlug}
    />
  );
}
