import { Metadata } from "next";
import { redirect, notFound } from "next/navigation";
import { Separator } from "@/components/ui/separator";
import { SidebarNav } from "@/src/components/settings/sidebar-nav";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getMember } from "@/src/lib/db/queries/members";

export const metadata: Metadata = {
  title: "Settings",
  description: "Manage your organization settings.",
};

const sidebarNavItems = [
  {
    title: "General",
    href: "", // Root of settings
  },
  {
    title: "Members",
    href: "/members",
  },
];

export default async function SettingsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await getSession();

  if (!session) {
    redirect("/login");
  }

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) {
    notFound();
  }

  const member = await getMember(organization.id, session.user.id);
  
  if (!member || (member.role !== "owner" && member.role !== "admin")) {
    redirect(`/${orgSlug}`);
  }

  return (
    <div className="space-y-6 p-10 pb-16 block">
      <div className="space-y-0.5">
        <h2 className="text-2xl font-bold tracking-tight">Settings</h2>
        <p className="text-muted-foreground">
          Manage your organization settings and preferences.
        </p>
      </div>
      <Separator className="my-6" />
      <div className="flex flex-col space-y-8 lg:flex-row lg:space-x-12 lg:space-y-0">
        <aside className="-mx-4 lg:w-1/5">
          <SidebarNav items={sidebarNavItems} />
        </aside>
        <div className="flex-1 lg:max-w-2xl">{children}</div>
      </div>
    </div>
  );
}
