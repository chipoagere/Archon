import { getProjects } from "@/src/lib/db/queries/projects";
import { getRecentNotebooksByOrg } from "@/src/lib/db/queries/notebooks";
import { getActivityChartData } from "@/src/lib/db/queries/audit";
import { DashboardView } from "@/src/components/dashboard/dashboard-view";
import { GettingStarted } from "@/src/components/onboarding/getting-started";
import { guardOrg } from "@/src/lib/auth/page-guard";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { getOnboardingGuideAction } from "@/src/lib/actions/onboarding-guide";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await guardOrg(orgSlug);

  await logAuditEvent({
    action: "VIEW",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: { name: ctx.organizationName },
  });

  const [projects, recentNotebooks, activityData, guideResult] = await Promise.all([
    getProjects(ctx.organizationId),
    getRecentNotebooksByOrg(ctx.organizationId),
    getActivityChartData(ctx.organizationId),
    getOnboardingGuideAction(orgSlug),
  ]);

  const guide = "guide" in guideResult ? guideResult.guide : null;

  return (
    <div className="flex flex-col">
      {guide && !guide.dismissed && (
        <div className="px-6 pt-6">
          <GettingStarted orgSlug={orgSlug} guide={guide} />
        </div>
      )}

      <DashboardView
        projects={projects}
        recentNotebooks={recentNotebooks}
        activityData={activityData}
        orgSlug={orgSlug}
      />
    </div>
  );
}
