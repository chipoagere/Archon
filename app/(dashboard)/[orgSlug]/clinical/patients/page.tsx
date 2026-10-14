import type { Metadata } from "next";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { listPatients } from "@/src/lib/db/queries/patients";
import { PatientListView } from "@/src/components/lab/patient-list-view";

export const metadata: Metadata = {
  title: "Patients",
  description: "The laboratory's patient register.",
};

export default async function PatientsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await guardLabWide(orgSlug);

  const patients = await listPatients(ctx.organizationId);

  return <PatientListView orgSlug={orgSlug} initialPatients={patients} />;
}
