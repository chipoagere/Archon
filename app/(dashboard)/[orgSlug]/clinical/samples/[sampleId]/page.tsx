import { notFound } from "next/navigation";
import { guardResource } from "@/src/lib/auth/page-guard";
import { db } from "@/src/lib/db";
import { sample as sampleTable, workflow as workflowTable } from "@/src/lib/db/schema";
import { eq } from "drizzle-orm";
import {
  getSampleTypeTree,
} from "@/src/lib/db/queries/lab-config";
import { getSampleResultsWithEnterer } from "@/src/lib/db/queries/lab-results";
import { getPatientForSample } from "@/src/lib/db/queries/patients";
import { requestedTestIds, sampleFieldValues, buildWorksheet } from "@/src/lib/lab/worksheet";
import { getSampleReportStatusAction } from "@/src/lib/actions/sample-reports";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { WorksheetView } from "@/src/components/lab/worksheet-view";
import type { StageDefinition } from "@/src/lib/db/schema";

export default async function ClinicalSamplePage({
  params,
}: {
  params: Promise<{ orgSlug: string; sampleId: string }>;
}) {
  const { orgSlug, sampleId } = await params;

  // Verifies both that this person belongs to `orgSlug` and that the sample
  // actually belongs to it — see `src/lib/auth/access.ts`.
  const ctx = await guardResource("sample", sampleId, orgSlug);

  const sample = await db.query.sample.findFirst({ where: eq(sampleTable.id, sampleId) });
  if (!sample) notFound();
  if (!sample.sampleTypeId) notFound();

  const [tree, results, patient, reportStatus] = await Promise.all([
    getSampleTypeTree(sample.sampleTypeId, { activeOnly: false }),
    getSampleResultsWithEnterer(sampleId),
    getPatientForSample(sampleId),
    getSampleReportStatusAction(sampleId, orgSlug),
  ]);
  if (!tree) notFound();

  const worksheet = buildWorksheet({
    sampleType: tree.sampleType,
    groups: tree.groups,
    tests: tree.tests,
    fields: tree.fields,
    results,
    requested: requestedTestIds(sample.metadata as Record<string, unknown>),
  });

  await logAuditEvent({
    action: "VIEW",
    resourceType: "SAMPLE",
    resourceId: sampleId,
    organizationId: ctx.organizationId,
    metadata: { externalId: sample.externalId, clinical: true },
  });

  // Whoever has entered a result must not be the one who verifies the report
  // — the same separation-of-duties rule the research workflow enforces via
  // `completedBy`, applied here to whoever actually keyed in the values.
  const testPerformerIds = [...new Set(results.map((r) => r.enteredBy).filter((id): id is string => !!id))];

  // The quality gate: only a stage the workflow marked `allowReject` may
  // reject a specimen. Resolved from the sample's own workflow, exactly as the
  // research sample detail page does.
  const workflowRow = await db.query.workflow.findFirst({ where: eq(workflowTable.id, sample.workflowId) });
  const stages = (workflowRow?.stages as StageDefinition[] | undefined) ?? [];
  const currentStageDef = stages.find((s) => s.key === sample.currentStage);

  return (
    <WorksheetView
      orgSlug={orgSlug}
      sample={{
        id: sample.id,
        externalId: sample.externalId,
        status: sample.status,
        currentStage: sample.currentStage,
        collectedAt: sample.collectedAt,
        createdAt: sample.createdAt,
      }}
      patient={
        patient
          ? {
              id: patient.id,
              fullName: patient.fullName,
              sex: patient.sex,
              dateOfBirth: patient.dateOfBirth,
              hospitalNumber: patient.hospitalNumber,
            }
          : null
      }
      worksheet={worksheet}
      fields={tree.fields}
      fieldValues={sampleFieldValues(sample.metadata as Record<string, unknown>)}
      canReject={currentStageDef?.allowReject === true}
      reportVerified={reportStatus.success === true ? reportStatus.isVerified : false}
      currentUserId={ctx.userId}
      testPerformerIds={testPerformerIds}
    />
  );
}
