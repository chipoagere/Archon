import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getProjects } from "@/src/lib/db/queries/projects";
import { getProjectNotebooks } from "@/src/lib/db/queries/notebooks";
import { ELNClient } from "@/src/components/eln/eln-client";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";

export default async function ELNPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ projectId?: string; entryId?: string; folderId?: string }>;
}) {
  const { orgSlug } = await params;
  const { projectId, entryId, folderId } = await searchParams;
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const organization = await getOrganizationBySlug(orgSlug);

  if (!organization) {
    notFound();
  }

  const projects = await getProjects(organization.id);
  
  const activeProjectId = projectId || (projects.length > 0 ? projects[0].id : null);
  
  const initialNotebooks = activeProjectId 
    ? await getProjectNotebooks(activeProjectId) 
    : [];

  return (
    <ELNClient 
      initialProjects={projects} 
      initialNotebooks={initialNotebooks} 
      orgSlug={orgSlug}
      initialProjectId={activeProjectId}
      initialEntryId={entryId}
      initialFolderId={folderId}
    />
  );
}
