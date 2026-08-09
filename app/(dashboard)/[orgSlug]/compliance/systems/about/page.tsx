import { guardFeature } from "@/src/lib/auth/page-guard";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";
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
  const { ctx, entitled } = await guardFeature(orgSlug, FEATURES.ACCREDITATION);

  if (!entitled) {
    return (
      <FeaturePaywall
        orgSlug={orgSlug}
        feature={FEATURES.ACCREDITATION}
        requiredTier="pro"
        isAdmin={ctx.role === "owner" || ctx.role === "admin"}
      />
    );
  }

  return <ConnectedSystemsDocs orgSlug={orgSlug} />;
}
