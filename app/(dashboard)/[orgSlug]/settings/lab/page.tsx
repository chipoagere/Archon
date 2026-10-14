import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { asc, eq } from "drizzle-orm";
import { Separator } from "@/components/ui/separator";
import { db } from "@/src/lib/db";
import { workflow as workflowTable } from "@/src/lib/db/schema";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { isAdmin } from "@/src/lib/auth/access";
import {
  getAllLabFields,
  getFullSampleTypeTree,
  getLabIdTemplates,
  getSampleTypeUsage,
} from "@/src/lib/db/queries/lab-config";
import { peekNextAccession } from "@/src/lib/actions/lab-id-templates";
import { LabConfigView } from "@/src/components/lab/lab-config-view";

export const metadata: Metadata = {
  title: "Laboratory configuration",
  description: "Sample types, tests, reference ranges, lab ID format and data-entry fields.",
};

export default async function LabConfigPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;

  // The settings layout above already refuses a non-admin, but a page must not
  // depend on a layout for authorization — see `src/lib/auth/access.ts`.
  const ctx = await guardLabWide(orgSlug);
  if (!isAdmin(ctx)) notFound();

  const [nodes, usage, templates, fields, workflows] = await Promise.all([
    getFullSampleTypeTree(ctx.organizationId),
    getSampleTypeUsage(ctx.organizationId),
    getLabIdTemplates(ctx.organizationId),
    getAllLabFields(ctx.organizationId),
    db
      .select({ id: workflowTable.id, name: workflowTable.name })
      .from(workflowTable)
      .where(eq(workflowTable.organizationId, ctx.organizationId))
      .orderBy(asc(workflowTable.name)),
  ]);

  const active = templates.find((t) => t.active);
  const nextAccession = active ? await peekNextAccession(ctx.organizationId, active) : 1;

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Laboratory</h3>
        <p className="text-sm text-muted-foreground">
          How this laboratory describes its own work: what it accepts, what it measures, what it
          calls normal, and what its sample numbers look like. Everything here shapes the
          registration and test entry pages directly.
        </p>
      </div>
      <Separator />
      <LabConfigView
        orgSlug={orgSlug}
        nodes={nodes.map(({ sampleType, groups, tests }) => ({ sampleType, groups, tests }))}
        usage={usage}
        workflows={workflows}
        templates={templates}
        nextAccession={nextAccession}
        fields={fields}
      />
    </div>
  );
}
