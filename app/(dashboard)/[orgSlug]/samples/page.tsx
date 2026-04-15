import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getProjects } from "@/src/lib/db/queries/projects";
import { getProjectSamples } from "@/src/lib/db/queries/samples";
import { getOrganizationWorkflows } from "@/src/lib/db/queries/workflows";
import { getMembersByOrg } from "@/src/lib/db/queries/members";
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
      <div className="p-6 flex flex-col items-center justify-center h-full gap-4 text-center animate-fade-up">
        <div className="text-5xl">🔬</div>
        <h2 className="text-xl font-semibold">No Workflows Yet</h2>
        <p className="text-muted-foreground max-w-sm">
          Workflows define the stages your samples move through. Create one before registering samples.
        </p>
        <Link
          href={`/${orgSlug}/settings/workflows`}
          className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
        >
          Create a Workflow
        </Link>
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
