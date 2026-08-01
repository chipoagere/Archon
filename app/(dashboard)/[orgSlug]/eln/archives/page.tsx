import { notFound } from "next/navigation";
import { guardOrg } from "@/src/lib/auth/page-guard";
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
  // Verifies membership of this organization, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  const ctx = await guardOrg(orgSlug);

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const member = await getMember(organization.id, ctx.userId);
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
