import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getStockItemsByOrg } from "@/src/lib/db/queries/stockroom";
import { getSuppliersByOrg } from "@/src/lib/db/queries/suppliers";
import { StockRoomView } from "@/src/components/inventory/stockroom-view";

export default async function StockRoomPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await getSession();
  if (!session) redirect("/login");

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const [items, suppliers] = await Promise.all([
    getStockItemsByOrg(organization.id),
    getSuppliersByOrg(organization.id),
  ]);

  return (
    <StockRoomView
      items={items as any}
      suppliers={suppliers}
      organizationId={organization.id}
      orgSlug={orgSlug}
    />
  );
}
