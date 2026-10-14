import type { Metadata } from "next";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { getClinicalWorklist, getWorklistSummary } from "@/src/lib/db/queries/lab-results";
import { getSampleTypes } from "@/src/lib/db/queries/lab-config";
import { ClinicalWorklistView } from "@/src/components/lab/clinical-worklist-view";

export const metadata: Metadata = {
  title: "Clinical worklist",
  description: "Every specimen registered against a patient.",
};

export default async function ClinicalWorklistPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await guardLabWide(orgSlug);

  const [rows, summary, sampleTypes] = await Promise.all([
    getClinicalWorklist(ctx.organizationId),
    getWorklistSummary(ctx.organizationId),
    getSampleTypes(ctx.organizationId),
  ]);

  return (
    <ClinicalWorklistView
      orgSlug={orgSlug}
      rows={rows}
      summary={summary}
      sampleTypes={sampleTypes.map((t) => ({ id: t.id, name: t.name }))}
    />
  );
}
