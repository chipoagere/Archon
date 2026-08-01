import type { Metadata } from "next";
import { guardFeature } from "@/src/lib/auth/page-guard";
import { assessReadiness, topGaps } from "@/src/lib/compliance/readiness";
import { getDeploymentReadiness } from "@/src/lib/env";
import { AccreditationView } from "@/src/components/accreditation/accreditation-view";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";

export const metadata: Metadata = { title: "Accreditation readiness — Archon" };

// Readiness is derived from live data; caching it would defeat the purpose.
export const dynamic = "force-dynamic";

export default async function AccreditationPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { ctx, entitled } = await guardFeature(orgSlug, FEATURES.ACCREDITATION);

  // Not entitled: show what the feature is, and load nothing. The assessment
  // itself is expensive and is also gated server-side in its action.
  if (!entitled) {
    return (
      <FeaturePaywall
        orgSlug={orgSlug}
        feature={FEATURES.ACCREDITATION}
        requiredTier="professional"
        isAdmin={ctx.role === "owner" || ctx.role === "admin"}
      />
    );
  }

  const readiness = await assessReadiness(ctx.organizationId);

  return (
    <AccreditationView
      orgSlug={orgSlug}
      readiness={readiness}
      gaps={topGaps(readiness, 12)}
      deployment={getDeploymentReadiness()}
      canGenerate={ctx.role === "owner" || ctx.role === "admin"}
    />
  );
}
