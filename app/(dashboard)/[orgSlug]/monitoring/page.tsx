import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import {
  getMonitorEnvironments,
  getMonitorAlerts,
  getReadingsTodayCount,
} from "@/src/lib/db/queries/monitoring";
import { MonitoringView } from "@/src/components/monitoring/monitoring-view";

export default async function MonitoringPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await getSession();
  if (!session) redirect("/login");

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
