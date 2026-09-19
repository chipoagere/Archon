import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { guardFeature } from "@/src/lib/auth/page-guard";
import { FeaturePaywall } from "@/src/components/billing/feature-paywall";
import { FEATURES } from "@/src/lib/licence/types";
import {
  getFrameworksForOrg,
  getAllComplianceChecksForOrg,
  getRecentComplianceScans,
  getAdoptedFrameworks,
} from "@/src/lib/db/queries/compliance";
import { loadEstateFindings } from "@/src/lib/compliance/estate";
import { getMember } from "@/src/lib/db/queries/members";
import { db } from "@/src/lib/db";
import { complianceAiFinding } from "@/src/lib/db/schema";
import { eq, desc } from "drizzle-orm";
import { isAiEnabled, env } from "@/src/lib/env";
import { notFound } from "next/navigation";
import { ComplianceView } from "@/src/components/compliance/compliance-view";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Compliance" };

export default async function CompliancePage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  // Verifies membership of this organization, not merely that the caller is
  // signed in, and reports whether the licence covers compliance.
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

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) notFound();

  const member = await getMember(org.id, ctx.userId);
  const isAdmin = member?.role === "owner" || member?.role === "admin";

  const [frameworks, checks, scans, estateFindings, adopted, aiFindings] = await Promise.all([
    getFrameworksForOrg(org.id),
    getAllComplianceChecksForOrg(org.id),
    getRecentComplianceScans(org.id),
    loadEstateFindings(org.id),
    getAdoptedFrameworks(org.id),
    db.query.complianceAiFinding.findMany({
      where: eq(complianceAiFinding.organizationId, org.id),
      orderBy: desc(complianceAiFinding.createdAt),
      limit: 100,
    }),
  ]);

  // Only the standards this laboratory has chosen to be held to. Nothing is
  // assessed, scored or shown until it has been adopted from the library.
  const adoptedCodes = new Set(adopted.map((a) => a.frameworkCode));

  const frameworksWithChecks = frameworks
    .filter((fw) => adoptedCodes.has(fw.code))
    .map((fw) => ({
      ...fw,
      check: checks.find((c) => c.frameworkId === fw.id) ?? null,
    }));

  return (
    <ComplianceView
      orgSlug={orgSlug}
      organizationId={org.id}
      frameworksWithChecks={frameworksWithChecks as any}
      scans={scans}
      estate={{
        connectedSystemCount: estateFindings.connectedSystemCount,
        affectedRequirementCount: estateFindings.byRequirement.size,
      }}
      aiFindings={aiFindings}
      aiEnabled={isAiEnabled()}
      aiMode={env.AI_MODE}
      isAdmin={isAdmin}
    />
  );
}
