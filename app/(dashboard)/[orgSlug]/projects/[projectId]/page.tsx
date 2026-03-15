import { getProjectById } from "@/src/lib/db/queries/projects";
import { getProjectNotebooks } from "@/src/lib/db/queries/notebooks";
import { getProjectSamples } from "@/src/lib/db/queries/samples";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { ProjectHubView } from "@/src/components/projects/project-hub-view";
import { logAuditEvent } from "@/src/lib/actions/audit";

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

  const project = await getProjectById(projectId);

  if (!project) {
    notFound();
  }

  // Log the view action
  await logAuditEvent({
    action: "VIEW",
    resourceType: "PROJECT",
    resourceId: projectId,
    metadata: { name: project.name }
  });

  const [notebooks, samples] = await Promise.all([
    getProjectNotebooks(projectId),
    getProjectSamples(projectId),
  ]);

  return (
    <ProjectHubView
      project={project}
      notebooks={notebooks}
      samples={samples}
      orgSlug={orgSlug}
    />
  );
}
