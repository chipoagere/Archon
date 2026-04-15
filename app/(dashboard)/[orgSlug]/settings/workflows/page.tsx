import { Separator } from "@/components/ui/separator";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getOrganizationWorkflows } from "@/src/lib/db/queries/workflows";
import { getOrganizationSops } from "@/src/lib/db/queries/sops";
import { getOrganizationTemplates } from "@/src/lib/db/queries/protocol-templates";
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

  const [workflows, protocols, sops] = await Promise.all([
    getOrganizationWorkflows(organization.id),
    getOrganizationTemplates(organization.id),
    getOrganizationSops(organization.id),
  ]);

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Workflow Configuration</h3>
        <p className="text-sm text-muted-foreground">
          Define sample tracking pipelines for your organization. Link protocols and SOPs to stages so they are automatically assigned to each sample.
        </p>
      </div>
      <Separator />
      <WorkflowEditor
        workflows={workflows}
        organizationId={organization.id}
        orgSlug={orgSlug}
        availableProtocols={protocols}
        availableSops={sops}
      />
    </div>
  );
}
