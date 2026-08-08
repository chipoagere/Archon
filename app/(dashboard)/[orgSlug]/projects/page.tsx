import { notFound } from "next/navigation";
import { guardOrg } from "@/src/lib/auth/page-guard";
import { listResearchesAction } from "@/src/lib/actions/research";
import { ResearchListView } from "@/src/components/research/research-list-view";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Researches" };

export default async function ResearchesPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  // Verifies membership of this laboratory, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  await guardOrg(orgSlug);

  const data = await listResearchesAction(orgSlug);
  if (!data) notFound();

  return (
    <ResearchListView
      orgSlug={orgSlug}
      active={data.active}
      archived={data.archived}
      capacity={data.capacity}
      isLabAdmin={data.isLabAdmin}
      isResearchOnly={data.isResearchOnly}
    />
  );
}
