import { notFound } from "next/navigation";
import { guardOrg } from "@/src/lib/auth/page-guard";
import Link from "next/link";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getProjects } from "@/src/lib/db/queries/projects";
import { getProjectSamples } from "@/src/lib/db/queries/samples";
import { getOrganizationWorkflows } from "@/src/lib/db/queries/workflows";
import { getMembersByOrg } from "@/src/lib/db/queries/members";
import { SampleListView } from "@/src/components/samples/sample-list-view";
import { WorkflowEditor } from "@/src/components/settings/workflow-editor";
import { SampleImportDialog } from "@/src/components/samples/sample-import-dialog";

export default async function SamplesPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ projectId?: string }>;
}) {
  const { orgSlug } = await params;
  const { projectId } = await searchParams;
  // Verifies membership of this organization, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  await guardOrg(orgSlug);

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const [workflows, projects, orgMembers] = await Promise.all([
    getOrganizationWorkflows(organization.id),
    getProjects(organization.id),
    getMembersByOrg(organization.id),
  ]);

  // Use the first project if no projectId specified, or the specified one
  const activeProjectId = projectId || projects[0]?.id;

  if (!activeProjectId) {
    return (
      <div className="p-6 flex flex-col items-center justify-center h-full gap-4 text-center">
        <h2 className="text-xl font-semibold">No Projects Yet</h2>
        <p className="text-muted-foreground">
          Create a project first, then you can start tracking samples.
        </p>
      </div>
    );
  }

  if (workflows.length === 0) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Samples</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Samples move through the stages of a workflow, so there needs to be one
            before you can register any. Build it below — or import a spreadsheet and
            let Archon derive the workflow from its columns.
          </p>
        </div>

        {/* Importing is offered here, not only once a workflow exists: an import
            can create the workflow itself, and requiring one first would make
            that impossible for a laboratory starting from its existing sheets. */}
        <div className="rounded-lg border p-4 flex items-start justify-between gap-4">
          <div className="space-y-1">
            <h2 className="text-sm font-semibold">Start from a spreadsheet</h2>
            <p className="text-xs text-muted-foreground">
              Upload a CSV or Excel file. Columns named{" "}
              <code className="text-[11px]">Stage: Field</code> become the stages of a
              new workflow, and every row is recorded as a sample.
            </p>
          </div>
          <SampleImportDialog
            projectId={activeProjectId}
            workflows={[]}
            orgSlug={orgSlug}
          />
        </div>

        <WorkflowEditor
          workflows={[]}
          organizationId={organization.id}
          orgSlug={orgSlug}
        />
      </div>
    );
  }

  const activeProject = projects.find((p) => p.id === activeProjectId);
  if (!activeProject) notFound();

  const samples = await getProjectSamples(activeProjectId);

  return (
    <SampleListView
      samples={samples}
      workflows={workflows}
      projectId={activeProjectId}
      projectName={activeProject.name}
      orgSlug={orgSlug}
      orgMembers={orgMembers}
      organizationId={organization.id}
    />
  );
}
