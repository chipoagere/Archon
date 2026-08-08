import { notFound } from "next/navigation";
import { getPlatformContext } from "@/src/lib/auth/platform";
import { getAllLabs, getPlatformTotals } from "@/src/lib/db/queries/platform";
import { PlatformDashboard } from "@/src/components/platform/platform-dashboard";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Deployment" };

/**
 * The deployment administrator's view.
 *
 * Deliberately outside `(dashboard)/[orgSlug]` — it belongs to no laboratory,
 * and putting it under an org slug would imply it is scoped to one.
 *
 * A caller who is not a platform administrator gets `notFound`, not a
 * permission error. The existence of a deployment-wide console is not something
 * an ordinary laboratory user needs to learn about from a 403.
 */
export default async function PlatformAdminPage() {
  const ctx = await getPlatformContext();
  if (!ctx) notFound();

  const labs = await getAllLabs();
  const totals = await getPlatformTotals(labs);

  return <PlatformDashboard labs={labs} totals={totals} adminName={ctx.userName} />;
}
