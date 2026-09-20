import { notFound } from "next/navigation";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getStockItemsByOrg } from "@/src/lib/db/queries/stockroom";
import { getStockAlerts } from "@/src/lib/db/queries/stock-alerts";
import { getSuppliersByOrg } from "@/src/lib/db/queries/suppliers";
import { getMembersByOrg } from "@/src/lib/db/queries/members";
import { runExpiryWatchdog } from "@/src/lib/inventory/stock-alerts";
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

  // Expiry is a passage-of-time condition, not a write event, so nothing else
  // on this page would ever check it. Sweeping here when the page loads means
  // a deployment with no external scheduler pointed at the watchdog route
  // still sees expiring stock — see runExpiryWatchdog.
  try {
    await runExpiryWatchdog(organization.id);
  } catch (error) {
    console.error("Inline expiry watchdog failed:", error);
  }

  const [items, suppliers, orgMembers, alerts] = await Promise.all([
    getStockItemsByOrg(organization.id),
    getSuppliersByOrg(organization.id),
    getMembersByOrg(organization.id),
    getStockAlerts(organization.id, true),
  ]);

  return (
    <StockRoomView
      items={items as any}
      suppliers={suppliers}
      organizationId={organization.id}
      orgSlug={orgSlug}
      alerts={alerts as any}
      // Badges are issued to members, so the list is needed to pick a recipient.
      members={orgMembers.map((m) => ({
        userId: m.user.id,
        name: m.user.name,
        email: m.user.email,
      }))}
    />
  );
}
