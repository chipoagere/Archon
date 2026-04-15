import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getStorageUnitTree } from "@/src/lib/db/queries/specimen-archive";
import { SpecimenArchiveView } from "@/src/components/inventory/specimen-archive-view";

export default async function SpecimenArchivePage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await getSession();
  if (!session) redirect("/login");

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const units = await getStorageUnitTree(organization.id);

  return (
    <SpecimenArchiveView
      units={units as any}
      orgSlug={orgSlug}
      orgId={organization.id}
    />
  );
}
