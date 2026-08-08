import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { guardOrg } from "@/src/lib/auth/page-guard";
import { getVisibleProjects } from "@/src/lib/db/queries/projects";
import { getProjectNotebooks } from "@/src/lib/db/queries/notebooks";
import { ELNClient } from "@/src/components/eln/eln-client";
import { notFound } from "next/navigation";
import { getSession } from "@/src/lib/auth/get-session";
import { logAuditEvent } from "@/src/lib/actions/audit";
import { decryptField } from "@/src/lib/crypto/field-encryption";
import { listOrgTemplatesAction } from "@/src/lib/actions/notebook-templates";

export default async function ELNPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ projectId?: string; entryId?: string; folderId?: string }>;
}) {
  const { orgSlug } = await params;
  const { projectId, entryId, folderId } = await searchParams;
  // Verifies membership of this organization, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  const ctx = await guardOrg(orgSlug);

  const organization = await getOrganizationBySlug(orgSlug);

  if (!organization) {
    notFound();
  }

  // Only the researches this person may open. For somebody here on one study
  // that is their study alone, so the picker cannot offer a neighbour's work
  // and `projects[0]` cannot land them in it.
  const projects = await getVisibleProjects(ctx);

  // A `?projectId=` naming a research they are not on is treated as no
  // selection at all. Without this the guard above would pass — they are a
  // member of the laboratory — and the notebooks would be fetched regardless.
  const requested = projectId && projects.some((p) => p.id === projectId) ? projectId : null;
  const activeProjectId = requested ?? (projects.length > 0 ? projects[0].id : null);

  const rawNotebooks = activeProjectId
    ? await getProjectNotebooks(activeProjectId)
    : [];

  // Templates the organization itself has saved. The built-in library is a
  // static import in the client, so only these need fetching.
  const orgTemplatesResult = await listOrgTemplatesAction(orgSlug);
  const orgTemplates =
    "data" in orgTemplatesResult && orgTemplatesResult.data
      ? orgTemplatesResult.data.map((t) => ({
          id: t.id,
          title: t.title,
          projectName: t.project?.name ?? null,
          creatorName: t.creator?.name ?? null,
        }))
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
      orgTemplates={orgTemplates}
    />
  );
}
