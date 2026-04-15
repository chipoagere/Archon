import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getProjects } from "@/src/lib/db/queries/projects";
import { getProjectNotebooks } from "@/src/lib/db/queries/notebooks";
import { ELNClient } from "@/src/components/eln/eln-client";
import { notFound, redirect } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { decryptField } from "@/src/lib/crypto/field-encryption";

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
  
  const rawNotebooks = activeProjectId
    ? await getProjectNotebooks(activeProjectId)
    : [];

  // Decrypt content fields — graceful: unencrypted legacy data passes through unchanged
  const initialNotebooks = rawNotebooks.map((nb) => ({
    ...nb,
    content: decryptField(nb.content),
  }));

  // Log the view action if a specific entry is being opened
  if (entryId) {
    const entry = initialNotebooks.find(n => n.id === entryId);
    if (entry) {
      await logAuditEvent({
        action: "VIEW",
        resourceType: "NOTEBOOK",
        resourceId: entryId,
        metadata: { title: entry.title, projectId: activeProjectId }
      });
    }
  }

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
