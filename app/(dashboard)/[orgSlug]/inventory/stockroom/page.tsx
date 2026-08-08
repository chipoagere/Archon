import { notFound } from "next/navigation";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getStockItemsByOrg } from "@/src/lib/db/queries/stockroom";
import { getSuppliersByOrg } from "@/src/lib/db/queries/suppliers";
import { getMembersByOrg } from "@/src/lib/db/queries/members";
import { StockRoomView } from "@/src/components/inventory/stockroom-view";

export default async function StockRoomPage({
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

  const [items, suppliers, orgMembers] = await Promise.all([
    getStockItemsByOrg(organization.id),
    getSuppliersByOrg(organization.id),
    getMembersByOrg(organization.id),
  ]);

  return (
    <StockRoomView
      items={items as any}
      suppliers={suppliers}
      organizationId={organization.id}
      orgSlug={orgSlug}
      // Badges are issued to members, so the list is needed to pick a recipient.
      members={orgMembers.map((m) => ({
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
      }))}
    />
  );
}
