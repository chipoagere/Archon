import { Separator } from "@/components/ui/separator";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getOrganizationWorkflows } from "@/src/lib/db/queries/workflows";
import { notFound } from "next/navigation";
import { WorkflowEditor } from "@/src/components/settings/workflow-editor";

export default async function WorkflowSettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const organization = await getOrganizationBySlug(orgSlug);

  if (!organization) notFound();

  const workflows = await getOrganizationWorkflows(organization.id);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Workflow Configuration</h3>
        <p className="text-sm text-muted-foreground">
          Define sample tracking pipelines for your organization.
        </p>
      </div>
      <Separator />
      <WorkflowEditor
        workflows={workflows}
        organizationId={organization.id}
        orgSlug={orgSlug}
      />
    </div>
  );
}
