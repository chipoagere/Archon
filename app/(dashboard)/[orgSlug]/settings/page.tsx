import { Separator } from "@/components/ui/separator";
import { OrgSettingsForm } from "@/src/components/settings/org-settings-form";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { notFound } from "next/navigation";
import { Metadata } from "next";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}): Promise<Metadata> {
  const { orgSlug } = await params;
  const organization = await getOrganizationBySlug(orgSlug);

  return {
    title: organization ? `Settings - ${organization.name}` : "Settings",
    description: "Manage organization settings.",
  };
}

export default async function SettingsPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const organization = await getOrganizationBySlug(orgSlug);

  if (!organization) {
    notFound();
  }

  return (
    <div className="space-y-6">
      <div>
        <h3 className="text-lg font-medium">Organization Profile</h3>
        <p className="text-sm text-muted-foreground">
          Update your organization&apos;s name and public URL.
        </p>
      </div>
      <Separator />
      <OrgSettingsForm organization={organization} />
    </div>
  );
}
