import { notFound } from "next/navigation";
import { guardLabWide } from "@/src/lib/auth/page-guard";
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
  // Verifies membership of this organization, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  await guardLabWide(orgSlug);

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
