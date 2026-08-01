import { getProjectById } from "@/src/lib/db/queries/projects";
import { getProjectNotebooks } from "@/src/lib/db/queries/notebooks";
import { getProjectSamples } from "@/src/lib/db/queries/samples";
import { getOrganizationWorkflows } from "@/src/lib/db/queries/workflows";
import { getMembersByOrg } from "@/src/lib/db/queries/members";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { notFound } from "next/navigation";
import { ProjectHubView } from "@/src/components/projects/project-hub-view";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { fetchGitHubRepoAction } from "@/src/lib/actions/integrations";
import { guardResource } from "@/src/lib/auth/page-guard";

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ orgSlug: string; projectId: string }>;
}) {
  const { orgSlug, projectId } = await params;

  // Membership of `orgSlug` plus proof that this project belongs to it.
  const ctx = await guardResource("project", projectId, orgSlug);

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
    organizationId: ctx.organizationId,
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
