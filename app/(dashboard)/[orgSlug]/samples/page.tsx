import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getProjects } from "@/src/lib/db/queries/projects";
import { getProjectSamples } from "@/src/lib/db/queries/samples";
import { getOrganizationWorkflows } from "@/src/lib/db/queries/workflows";
import { SampleListView } from "@/src/components/samples/sample-list-view";

export default async function SamplesPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ projectId?: string }>;
}) {
  const { orgSlug } = await params;
  const { projectId } = await searchParams;
  const session = await getSession();

  if (!session) redirect("/login");

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const workflows = await getOrganizationWorkflows(organization.id);
  const projects = await getProjects(organization.id);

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
    />
  );
}
