import { Metadata } from "next";
import { redirect } from "next/navigation";
import { GalleryVerticalEnd } from "lucide-react";
import { getSession, getUserOrganizations } from "@/src/lib/auth/get-session";
import { getInvitationsByEmail } from "@/src/lib/db/queries/invitations";
import { CreateOrgForm } from "@/src/components/onboarding/create-org-form";
import { JoinOrgSection } from "@/src/components/onboarding/join-org-section";
import { UserOrgsList } from "@/src/components/onboarding/user-orgs-list";
import { siteConfig } from "@/src/config/site";
import { COMPANY, mailto } from "@/src/lib/legal/company";

export const metadata: Metadata = {
  title: "Onboarding",
  description: "Create or join an organization to get started.",
};

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const session = await getSession();
  if (!session) {
    redirect("/login");
  }

  const { create } = await searchParams;

  // 1. Check if user has any organizations
  const userOrgs = await getUserOrganizations();

  // Only redirect if user has EXACTLY ONE organization and is not in create mode
  if (userOrgs && userOrgs.length === 1 && create !== "true") {
    redirect(`/${userOrgs[0].slug}`);
  }

  // 2. Get pending invitations
  const invitations = await getInvitationsByEmail(session.user.email);

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-muted/30 p-4 md:p-8">
      <div className="w-full max-w-5xl grid gap-8 md:grid-cols-[1fr_400px] lg:grid-cols-[1fr_450px]">
        {/* Main Section: Create Org */}
        <div className="flex flex-col justify-center space-y-6">
          <div className="flex items-center gap-2">
            <div className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-md">
              <GalleryVerticalEnd className="size-5" />
            </div>
            <span className="font-semibold text-lg">{siteConfig.name}</span>
          </div>

          <div className="space-y-2">
            <h1 className="text-2xl font-bold tracking-tight">
              Welcome, {session.user.name}!
            </h1>
            <p className="text-muted-foreground">
              To get started, please select an organization, create a new one,
              or join an existing one.
            </p>
          </div>

          {/* Show existing organizations if any */}
          {userOrgs && userOrgs.length > 0 && (
            <UserOrgsList organizations={userOrgs} />
          )}

          <div className="rounded-xl border bg-card text-card-foreground shadow-sm p-6">
            <h2 className="font-semibold text-lg mb-4">Create Organization</h2>
            <CreateOrgForm />
          </div>
        </div>

        {/* Sidebar: Join Org (Invitations) */}
        <div className="flex flex-col space-y-6 pt-0 md:pt-20">
          <div className="rounded-xl border bg-card text-card-foreground shadow-sm p-6">
            <h2 className="font-semibold text-md mb-4">Join Existing</h2>
            <JoinOrgSection invitations={invitations} />
          </div>

          <div className="text-xs text-muted-foreground px-2">
            <p>
              Need help?{" "}
              <a href={mailto(COMPANY.email.support) ?? undefined} className="underline">
                Contact Support
              </a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
