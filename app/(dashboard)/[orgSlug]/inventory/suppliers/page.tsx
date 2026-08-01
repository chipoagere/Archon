import { notFound } from "next/navigation";
import { guardOrg } from "@/src/lib/auth/page-guard";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getSuppliersByOrg } from "@/src/lib/db/queries/suppliers";
import { SuppliersView } from "@/src/components/inventory/suppliers-view";

export default async function SuppliersPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  // Verifies membership of this organization, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  await guardOrg(orgSlug);

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const suppliers = await getSuppliersByOrg(organization.id);

  return (
    <SuppliersView
      suppliers={suppliers as any}
      organizationId={organization.id}
      orgSlug={orgSlug}
    />
  );
}
