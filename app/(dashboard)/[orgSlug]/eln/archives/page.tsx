import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getMember } from "@/src/lib/db/queries/members";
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

  const member = await getMember(organization.id, session.user.id);
  const isAdmin = member?.role === "owner" || member?.role === "admin";

  const notebooks = await getArchivedNotebooksByOrg(organization.id);

  return (
    <ArchivesView
      notebooks={notebooks as any}
      orgSlug={orgSlug}
      isAdmin={isAdmin}
    />
  );
}
