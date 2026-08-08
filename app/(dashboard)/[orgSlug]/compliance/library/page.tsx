import { guardLabWide } from "@/src/lib/auth/page-guard";
import { isAdmin } from "@/src/lib/auth/access";
import { getFrameworkLibraryAction } from "@/src/lib/actions/framework-adoption";
import { FrameworkLibraryView } from "@/src/components/compliance/framework-library-view";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Compliance library" };

export default async function FrameworkLibraryPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const ctx = await guardLabWide(orgSlug);

  const entries = await getFrameworkLibraryAction(orgSlug);

  return (
    <FrameworkLibraryView orgSlug={orgSlug} entries={entries} isAdmin={isAdmin(ctx)} />
  );
}
