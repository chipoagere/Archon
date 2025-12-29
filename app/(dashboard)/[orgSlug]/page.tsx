import { Metadata } from "next";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}): Promise<Metadata> {
  const { orgSlug } = await params;
  const organization = await getOrganizationBySlug(orgSlug);

  return {
    title: organization ? `${organization.name} Dashboard` : "Dashboard",
    description: "Overview of your organization activity.",
  };
}

export default async function DashboardPage() {
  return (
    <div className="p-6">
      <div className="grid auto-rows-min gap-4 md:grid-cols-3">
        <div className="aspect-video rounded-xl bg-muted/50" />
        <div className="aspect-video rounded-xl bg-muted/50" />
        <div className="aspect-video rounded-xl bg-muted/50" />
        <div className="col-span-3 h-full min-h-[500px] rounded-xl bg-muted/50" />
      </div>
    </div>
  );
}
