import Link from "next/link";
import { notFound } from "next/navigation";
import { IconArrowLeft } from "@tabler/icons-react";
import { guardOrg } from "@/src/lib/auth/page-guard";
import { getResearchMembersAction } from "@/src/lib/actions/research";
import { ResearchMembersPanel } from "@/src/components/research/research-members-panel";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Research members" };

export default async function ResearchMembersPage({
  params,
}: {
  params: Promise<{ orgSlug: string; projectId: string }>;
}) {
  const { orgSlug, projectId } = await params;
  await guardOrg(orgSlug);

  // Resolves the research, checks it belongs to this laboratory, and checks the
  // caller may see it — a research id from another lab pasted into this URL
  // returns nothing rather than leaking its existence.
  const data = await getResearchMembersAction(orgSlug, projectId);
  if (!data) notFound();

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-4 animate-fade-up">
      <Link
        href={`/${orgSlug}/research/${projectId}`}
        className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
      >
        <IconArrowLeft className="h-3 w-3" />
        Back to the research
      </Link>

      <ResearchMembersPanel
        orgSlug={orgSlug}
        researchId={projectId}
        researchName={data.researchName}
        members={data.members}
        available={data.available}
        pending={data.pending}
        canManage={data.canManage}
        canAppointLead={data.canAppointLead}
        isArchived={data.isArchived}
      />
    </div>
  );
}
