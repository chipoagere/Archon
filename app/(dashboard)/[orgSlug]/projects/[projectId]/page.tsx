import { getProjectById } from "@/src/lib/db/queries/projects";
import { getProjectNotebooks } from "@/src/lib/db/queries/notebooks";
import { getProjectSamples } from "@/src/lib/db/queries/samples";
import { getOrganizationWorkflows } from "@/src/lib/db/queries/workflows";
import { getMembersByOrg } from "@/src/lib/db/queries/members";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { ProjectHubView } from "@/src/components/projects/project-hub-view";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { fetchGitHubRepoAction } from "@/src/lib/actions/integrations";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ orgSlug: string; projectId: string }>;
}) {
  const { orgSlug, projectId } = await params;
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const [project, organization] = await Promise.all([
    getProjectById(projectId),
    getOrganizationBySlug(orgSlug),
  ]);

  if (!project) notFound();
  if (!organization) notFound();

  await logAuditEvent({
    action: "VIEW",
    resourceType: "PROJECT",
    resourceId: projectId,
    metadata: { name: project.name },
  });

  const [notebooks, samples, workflows, orgMembers, githubResult] = await Promise.all([
    getProjectNotebooks(projectId),
    getProjectSamples(projectId),
    getOrganizationWorkflows(organization.id),
    getMembersByOrg(organization.id),
    fetchGitHubRepoAction(organization.id),
  ]);

  return (
    <ProjectHubView
      project={project}
      notebooks={notebooks}
      samples={samples}
      workflows={workflows}
      orgMembers={orgMembers}
      orgSlug={orgSlug}
      organizationId={organization.id}
      githubData={githubResult.data ?? null}
    />
  );
}
