import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getSampleWithStages } from "@/src/lib/db/queries/samples";
import { SampleDetailView } from "@/src/components/samples/sample-detail-view";
import { logAuditEvent } from "@/src/lib/actions/audit";

export default async function SampleDetailPage({
  params,
}: {
  params: Promise<{ orgSlug: string; sampleId: string }>;
}) {
  const { orgSlug, sampleId } = await params;
  const session = await getSession();

  if (!session) redirect("/login");

  const sample = await getSampleWithStages(sampleId);

  if (!sample) notFound();

  await logAuditEvent({
    action: "VIEW",
    resourceType: "SAMPLE",
    resourceId: sampleId,
    metadata: { externalId: sample.externalId },
  });

  return <SampleDetailView sample={sample} orgSlug={orgSlug} />;
}
