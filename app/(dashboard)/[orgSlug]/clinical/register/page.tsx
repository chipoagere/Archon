import type { Metadata } from "next";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { isAdmin } from "@/src/lib/auth/access";
import { getFullSampleTypeTree, getLabFields } from "@/src/lib/db/queries/lab-config";
import { getActiveLabIdTemplate } from "@/src/lib/db/queries/lab-config";
import { peekNextAccession } from "@/src/lib/actions/lab-id-templates";
import { renderLabId } from "@/src/lib/lab/lab-id";
import { RegisterVisitView } from "@/src/components/lab/register-visit-view";

export const metadata: Metadata = {
  title: "Register patient",
  description: "Register a patient visit and its specimens.",
};

export default async function RegisterVisitPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await guardLabWide(orgSlug);

  const [allTypes, patientFields, visitFields, template] = await Promise.all([
    getFullSampleTypeTree(ctx.organizationId),
    getLabFields(ctx.organizationId, "PATIENT"),
    getLabFields(ctx.organizationId, "VISIT"),
    getActiveLabIdTemplate(ctx.organizationId),
  ]);

  const activeTypes = allTypes.filter((n) => n.sampleType.active);

  let labIdExample: string | null = null;
  if (template && activeTypes[0]) {
    const accession = await peekNextAccession(ctx.organizationId, template);
    labIdExample = renderLabId({
      template,
      sampleTypeAbbreviation: activeTypes[0].sampleType.abbreviation,
      accession,
    });
  }

  return (
    <RegisterVisitView
      orgSlug={orgSlug}
      sampleTypes={activeTypes.map((n) => ({
        sampleType: n.sampleType,
        groups: n.groups.filter((g) => g.active),
        tests: n.tests.filter((t) => t.active),
        fields: n.fields.filter((f) => f.active),
      }))}
      patientFields={patientFields}
      visitFields={visitFields}
      labIdExample={labIdExample}
      hasTemplate={!!template}
      isAdmin={isAdmin(ctx)}
    />
  );
}
