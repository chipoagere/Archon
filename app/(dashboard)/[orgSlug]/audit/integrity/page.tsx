import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { guardFeature } from "@/src/lib/auth/page-guard";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";
import { verifyAuditChain } from "@/src/lib/audit/chain";
import { IntegrityView } from "@/src/components/audit/integrity-view";

export const metadata: Metadata = { title: "Audit trail integrity — Archon" };

export const dynamic = "force-dynamic";

export default async function IntegrityPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const { ctx, entitled } = await guardFeature(orgSlug, FEATURES.INTEGRITY);

  // Not entitled: render the locked state and load no data. The underlying
  // actions are separately gated server-side.
  if (!entitled) {
    return (
      <FeaturePaywall
        orgSlug={orgSlug}
        feature={FEATURES.INTEGRITY}
        requiredTier="professional"
        isAdmin={ctx.role === "owner" || ctx.role === "admin"}
      />
    );
  }

  // The integrity report exposes the shape of the whole trail; restrict it to
  // the roles that are accountable for it.
  if (ctx.role !== "owner" && ctx.role !== "admin") notFound();

  const verification = await verifyAuditChain(ctx.organizationId);

  return <IntegrityView orgSlug={orgSlug} initial={verification} canVerify />;
}
