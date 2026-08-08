import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import {
  getFrameworksForOrg,
  getAllComplianceChecksForOrg,
  getRecentComplianceScans,
  getAdoptedFrameworks,
} from "@/src/lib/db/queries/compliance";
import { loadEstateFindings } from "@/src/lib/compliance/estate";
import { getMember } from "@/src/lib/db/queries/members";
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
  // signed in. Authorization must not depend on the layout above this page.
  const ctx = await guardLabWide(orgSlug);

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) notFound();

  const member = await getMember(org.id, ctx.userId);
  const isAdmin = member?.role === "owner" || member?.role === "admin";

  const [frameworks, checks, scans, estateFindings, adopted] = await Promise.all([
    getFrameworksForOrg(org.id),
    getAllComplianceChecksForOrg(org.id),
    getRecentComplianceScans(org.id),
    loadEstateFindings(org.id),
    getAdoptedFrameworks(org.id),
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
      isAdmin={isAdmin}
    />
  );
}
