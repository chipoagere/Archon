import { notFound } from "next/navigation";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getEquipmentByOrg } from "@/src/lib/db/queries/equipment";
import { EquipmentView } from "@/src/components/inventory/equipment-view";

export default async function EquipmentPage({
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

  const equipment = await getEquipmentByOrg(organization.id);

  return (
    <EquipmentView
      equipment={equipment as any}
      organizationId={organization.id}
      orgSlug={orgSlug}
    />
  );
}
