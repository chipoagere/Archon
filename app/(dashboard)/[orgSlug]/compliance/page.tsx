import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { guardOrg } from "@/src/lib/auth/page-guard";
import {
  getFrameworksForOrg,
  getAllComplianceChecksForOrg,
  seedBuiltInFrameworks,
} from "@/src/lib/db/queries/compliance";
import { BUILT_IN_FRAMEWORKS } from "@/src/lib/compliance/built-in-frameworks";
import { getSession } from "@/src/lib/auth/get-session";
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
  const ctx = await guardOrg(orgSlug);

  const org = await getOrganizationBySlug(orgSlug);
  if (!org) notFound();

  // Seed built-in frameworks if not yet present
  await seedBuiltInFrameworks(BUILT_IN_FRAMEWORKS);

  const member = await getMember(org.id, ctx.userId);
  const isAdmin = member?.role === "owner" || member?.role === "admin";

  const [frameworks, checks] = await Promise.all([
    getFrameworksForOrg(org.id),
    getAllComplianceChecksForOrg(org.id),
  ]);

  // Merge checks into frameworks
  const frameworksWithChecks = frameworks.map((fw) => ({
    ...fw,
    check: checks.find((c) => c.frameworkId === fw.id) ?? null,
  }));

  return (
    <ComplianceView
      orgSlug={orgSlug}
      organizationId={org.id}
      frameworksWithChecks={frameworksWithChecks as any}
      isAdmin={isAdmin}
    />
  );
}
