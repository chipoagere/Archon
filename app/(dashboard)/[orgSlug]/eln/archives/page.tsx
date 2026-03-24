import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getArchivedNotebooksByOrg } from "@/src/lib/db/queries/notebook-archives";
import { ArchivesView } from "@/src/components/notebooks/archives-view";

export default async function NotebookArchivesPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await getSession();
  if (!session) redirect("/login");

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const notebooks = await getArchivedNotebooksByOrg(organization.id);

  return (
    <ArchivesView
      notebooks={notebooks as any}
      orgSlug={orgSlug}
    />
  );
}
