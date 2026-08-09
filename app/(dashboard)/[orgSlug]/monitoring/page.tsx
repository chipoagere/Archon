import { notFound } from "next/navigation";
import { guardFeature } from "@/src/lib/auth/page-guard";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import {
  getMonitorEnvironments,
  getMonitorAlerts,
  getReadingsTodayCount,
} from "@/src/lib/db/queries/monitoring";
import { MonitoringView } from "@/src/components/monitoring/monitoring-view";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";

export default async function MonitoringPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  // Verifies membership of this organization, not merely that the caller is
  // signed in, and reports whether the licence covers live monitoring.
  const { ctx, entitled } = await guardFeature(orgSlug, FEATURES.MONITORING);

  // Load nothing when locked. The readings query is the expensive part and the
  // ingest and mutation paths are gated separately in their own actions.
  if (!entitled) {
    return (
      <FeaturePaywall
        orgSlug={orgSlug}
        feature={FEATURES.MONITORING}
        requiredTier="pro"
        isAdmin={ctx.role === "owner" || ctx.role === "admin"}
      />
    );
  }

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const [environments, alerts, readingsToday] = await Promise.all([
    getMonitorEnvironments(organization.id),
    getMonitorAlerts(organization.id, true),
    getReadingsTodayCount(organization.id),
  ]);

  return (
    <MonitoringView
      environments={environments as any}
      alerts={alerts as any}
      readingsToday={readingsToday}
      orgSlug={orgSlug}
      organizationId={organization.id}
    />
  );
}
