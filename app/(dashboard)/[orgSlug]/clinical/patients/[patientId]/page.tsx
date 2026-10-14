import { notFound } from "next/navigation";
import { guardResource } from "@/src/lib/auth/page-guard";
import { getPatient, getPatientHistory } from "@/src/lib/db/queries/patients";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { PatientHistoryView } from "@/src/components/lab/patient-history-view";

export default async function PatientDetailPage({
  params,
}: {
  params: Promise<{ orgSlug: string; patientId: string }>;
}) {
  const { orgSlug, patientId } = await params;

  const ctx = await guardResource("patient", patientId, orgSlug);

  const patient = await getPatient(patientId);
  if (!patient) notFound();

  const visits = await getPatientHistory(ctx.organizationId, patientId);

  await logAuditEvent({
    action: "VIEW",
    resourceType: "PATIENT",
    resourceId: patientId,
    organizationId: ctx.organizationId,
    metadata: { hospitalNumber: patient.hospitalNumber },
  });

  return <PatientHistoryView orgSlug={orgSlug} patient={patient} visits={visits} />;
}
