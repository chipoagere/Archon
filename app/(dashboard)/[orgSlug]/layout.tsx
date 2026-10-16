import { redirect, notFound } from "next/navigation";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getUserOrganizations, getSession } from "@/src/lib/auth/get-session";
import { getInvitationsByEmail } from "@/src/lib/db/queries/invitations";
import { getMember } from "@/src/lib/db/queries/members";
import { getVisibleProjects } from "@/src/lib/db/queries/projects";
import { requireOrgAccess } from "@/src/lib/auth/access";
import { OrgProvider } from "@/src/components/providers/org-provider";
import { BreadcrumbProvider } from "@/src/components/providers/breadcrumb-provider";
import { SidebarInset, SidebarProvider } from "@/components/ui/sidebar";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AppSidebar } from "@/src/components/dashboard/app-sidebar";
import { AppHeader } from "@/src/components/dashboard/app-header";
import { LabAssistant } from "@/src/components/assistant/lab-assistant";
import { LicenceBanner } from "@/src/components/billing/licence-banner";
import { ErrorBoundary } from "@/src/components/error-boundary";
import { isAiEnabled } from "@/src/lib/env";
import { OfflineSyncProvider } from "@/src/components/offline/offline-sync-provider";

export default async function OrgLayout({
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

  const userOrgs = await getUserOrganizations();
  const pendingInvitations = await getInvitationsByEmail(session.user.email);

  // Check if user is member of this org
  // Since userOrgs contains all orgs the user is member of, we can check existence there
  // However, better-auth might return a slightly different shape or we might want to trust the query.
  // But to be safe and strictly follow "verify user is member", checking userOrgs list is a good way.
  
  const isMember = userOrgs?.some((org) => org.id === organization.id);

  if (!isMember) {
    // If user has other orgs, redirect to the first one
    if (userOrgs && userOrgs.length > 0) {
      redirect(`/${userOrgs[0].slug}`);
    } else {
      // If user has no orgs, redirect to onboarding
      redirect("/onboarding");
    }
  }

  const currentMember = await getMember(organization.id, session.user.id);

  // The sidebar's research switcher lists only what this person may open. For
  // the laboratory's staff that is everything; for somebody here on one study
  // it is that study. `getOrgContext` is request-cached, so resolving the
  // context again here costs nothing.
  const ctx = await requireOrgAccess(orgSlug);
  const projects = await getVisibleProjects(ctx);

  return (
    <BreadcrumbProvider>
      <OrgProvider
        organization={organization}
        userOrganizations={(userOrgs ?? []) as Parameters<typeof OrgProvider>[0]["userOrganizations"]}
        pendingInvitations={pendingInvitations}
        role={currentMember?.role as Parameters<typeof OrgProvider>[0]["role"]}
      >
        <TooltipProvider>
          <OfflineSyncProvider
            userEmail={session.user.email}
            orgSlug={orgSlug}
            entitlements={{
              tier: ctx.entitlements.tier,
              features: [...ctx.entitlements.features],
              expiresAt: ctx.entitlements.expiresAt ? ctx.entitlements.expiresAt.toISOString() : null,
              expired: ctx.entitlements.expired,
              inGrace: ctx.entitlements.inGrace,
              organizationName: ctx.entitlements.organizationName,
            }}
          >
            <SidebarProvider>
              <AppSidebar projects={projects} />
              <SidebarInset>
                <AppHeader />
                <main className="flex-1 overflow-y-auto">
                  {/*
                    Above the content rather than inside each page: the licence
                    is a property of the laboratory, not of the page somebody
                    happens to be on, and a read-only laboratory should learn
                    that from the first screen it opens rather than from a
                    failed save.
                  */}
                  <LicenceBanner
                    entitlements={ctx.entitlements}
                    orgSlug={orgSlug}
                    isAdmin={ctx.role === "owner" || ctx.role === "admin"}
                  />
                  <ErrorBoundary>
                    {children}
                  </ErrorBoundary>
                </main>
              </SidebarInset>
            </SidebarProvider>
          </OfflineSyncProvider>
          {/*
            The assistant is hidden unless explicitly enabled. In cloud mode it
            transmits laboratory data to an external API, which is incompatible
            with the data-sovereignty guarantee this deployment may be sold on,
            so it is opt-in rather than opt-out. See docs/DATA-SOVEREIGNTY.md.
          */}
          {isAiEnabled() && <LabAssistant orgSlug={orgSlug} />}
        </TooltipProvider>
      </OrgProvider>
    </BreadcrumbProvider>
  );
}
