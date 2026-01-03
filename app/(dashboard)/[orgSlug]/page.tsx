import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getProjects } from "@/src/lib/db/queries/projects";
import { getRecentNotebooksByOrg } from "@/src/lib/db/queries/notebooks";
import { DashboardView } from "@/src/components/dashboard/dashboard-view";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { logAuditEvent } from "@/src/lib/actions/audit";

export default async function DashboardPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const organization = await getOrganizationBySlug(orgSlug);

  if (!organization) {
    notFound();
  }

  // Log the dashboard view
  await logAuditEvent({
    action: "VIEW",
    resourceType: "ORGANIZATION",
    resourceId: organization.id,
    metadata: { name: organization.name }
  });

  const projects = await getProjects(organization.id);
  const recentNotebooks = await getRecentNotebooksByOrg(organization.id);

  return (
    <DashboardView 
      projects={projects} 
      recentNotebooks={recentNotebooks} 
      orgSlug={orgSlug} 
    />
  );
}