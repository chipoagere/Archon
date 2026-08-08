import { guardLabWide } from "@/src/lib/auth/page-guard";
import { getItemByQrTokenAction } from "@/src/lib/actions/stock-takeout";
import { TakeOutView } from "@/src/components/inventory/take-out-view";

/**
 * Where a scanned stock label lands.
 *
 * Reached from a phone camera, so it renders as a single-purpose mobile screen
 * rather than a page of the dashboard. Anyone not signed in is sent to the
 * login page and returned here afterwards, which is what makes the withdrawal
 * attributable without a badge.
 */
export default async function TakeStockPage({
  params,
}: {
  params: Promise<{ orgSlug: string; token: string }>;
}) {
  const { orgSlug, token } = await params;
  await guardLabWide(orgSlug);

  const result = await getItemByQrTokenAction(orgSlug, token);

  return (
    <TakeOutView
      orgSlug={orgSlug}
      token={token}
      item={"data" in result ? (result.data ?? null) : null}
      error={"error" in result ? (result.error ?? null) : null}
    />
  );
}
