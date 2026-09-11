import { notFound } from "next/navigation";
import { getPlatformContext } from "@/src/lib/auth/platform";
import { getAllLabs, getPlatformTotals, getSignupTrend } from "@/src/lib/db/queries/platform";
import { PlatformDashboard } from "@/src/components/platform/platform-dashboard";
import { RenewalsPanel } from "@/src/components/platform/renewals-panel";
import { getUpcomingRenewals } from "@/src/lib/licence/renewals";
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
  const renewals = await getUpcomingRenewals();
  const signupTrend = await getSignupTrend();

  return (
    <div className="flex flex-col">
      <PlatformDashboard labs={labs} totals={totals} signupTrend={signupTrend} adminName={ctx.userName} />
      <div className="px-6 pb-6">
        <RenewalsPanel renewals={renewals} />
      </div>
    </div>
  );
}
