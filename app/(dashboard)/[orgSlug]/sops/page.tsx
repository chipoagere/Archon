import { notFound } from "next/navigation";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getOrganizationSops } from "@/src/lib/db/queries/sops";
import { SopLibrary } from "@/src/components/sops/sop-library";

export default async function SopsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  // Verifies membership of this organization, not merely that the caller is
  // signed in. Authorization must not depend on the layout above this page.
  await guardLabWide(orgSlug);

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) notFound();

  const sops = await getOrganizationSops(organization.id);

  return (
    <SopLibrary
      sops={sops}
      organizationId={organization.id}
      orgSlug={orgSlug}
    />
  );
}
