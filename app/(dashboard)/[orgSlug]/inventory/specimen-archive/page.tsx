import { notFound } from "next/navigation";
import { guardLabWide } from "@/src/lib/auth/page-guard";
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
  // Verifies membership of this organization, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  await guardLabWide(orgSlug);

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
