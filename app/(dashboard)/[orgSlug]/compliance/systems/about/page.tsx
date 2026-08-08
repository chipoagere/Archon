import { guardLabWide } from "@/src/lib/auth/page-guard";
import { ConnectedSystemsDocs } from "@/src/components/compliance/connected-systems-docs";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "About connected systems",
  description:
    "How Archon checks compliance across every system your laboratory runs, not just this one.",
};

export default async function ConnectedSystemsAboutPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  await guardLabWide(orgSlug);

  return <ConnectedSystemsDocs orgSlug={orgSlug} />;
}
