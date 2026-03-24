import { notFound, redirect } from "next/navigation";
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
  const session = await getSession();
  if (!session) redirect("/login");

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
