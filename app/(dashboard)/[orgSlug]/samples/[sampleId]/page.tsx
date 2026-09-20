import { notFound } from "next/navigation";
import { getSampleWithStages } from "@/src/lib/db/queries/samples";
import { SampleDetailView } from "@/src/components/samples/sample-detail-view";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { getSampleReportStatusAction } from "@/src/lib/actions/sample-reports";
import { guardResource } from "@/src/lib/auth/page-guard";

export default async function SampleDetailPage({
  params,
}: {
  params: Promise<{ orgSlug: string; sampleId: string }>;
}) {
  const { orgSlug, sampleId } = await params;

  // Verifies membership of `orgSlug` *and* that this sample belongs to it.
  // Without the second check, any member of any organization could read another
  // tenant's sample by its id.
  const ctx = await guardResource("sample", sampleId, orgSlug);

  const sample = await getSampleWithStages(sampleId);
  if (!sample) notFound();

  await logAuditEvent({
    action: "VIEW",
    resourceType: "SAMPLE",
    resourceId: sampleId,
    organizationId: ctx.organizationId,
    metadata: { externalId: sample.externalId },
  });

  const reportStatus = await getSampleReportStatusAction(sampleId, orgSlug);

  return (
    <SampleDetailView
      sample={sample}
      orgSlug={orgSlug}
      currentUserId={ctx.userId}
      reportVerified={"isVerified" in reportStatus ? reportStatus.isVerified : false}
    />
  );
}
