"use client";

import * as React from "react";
import { ChevronsUpDown, Building2, FlaskConical, Mail, Plus, LayoutList } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useOrg } from "@/src/components/providers/org-provider";
import { CreateProjectDialog } from "@/src/components/projects/create-project-dialog";
import { Project } from "@/src/types";

/**
 * The switcher at the top of the sidebar.
 *
 * It used to switch organizations, which put the wrong thing in the most
 * prominent control in the application. An organization is created once, during
 * onboarding, and most people belong to exactly one for the life of their
 * account — so a switcher for it sat permanently unused while the thing people
 * actually move between all day, their research, was buried in a list further
 * down the sidebar.
 *
 * So this switches research. The organization is no longer something you pick;
 * it is the context you are in, shown above the research name.
 *
 * Organization switching survives only for the people who genuinely need it —
 * someone belonging to more than one lab, or sitting on an unanswered
 * invitation. For everybody else that section does not render at all.
 */
export function ResearchSwitcher({ researches }: { researches: Project[] }) {
  const { isMobile } = useSidebar();
  const { organization, userOrganizations, pendingInvitations, role } = useOrg();
  const router = useRouter();
  const pathname = usePathname();

  const [createOpen, setCreateOpen] = React.useState(false);

  const slug = organization?.slug ?? "";

  // The active research is whichever one the current URL is inside. Matching on
  // the path rather than tracking state keeps the switcher correct when the user
  // arrives by link, by back button, or by a redirect after an action.
  const activeResearch = React.useMemo(
    () => researches.find((r) => pathname?.includes(`/projects/${r.id}`)) ?? null,
    [researches, pathname],
  );

  const otherOrganizations = userOrganizations.filter((o) => o.id !== organization?.id);
  const invitations = pendingInvitations ?? [];
  const showOrganizations = otherOrganizations.length > 0 || invitations.length > 0;

  // Opening a research is the laboratory's decision — it consumes a slot on the
  // laboratory's plan and needs somebody accountable named against it. Offering
  // the control to a person who is here for one study would only produce a
  // refusal from the server, which is a worse way to learn the rule.
  const canOpenResearch = role === "owner" || role === "admin";

  return (
    <SidebarMenu>
      <SidebarMenuItem>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <SidebarMenuButton
              size="lg"
              className="data-[state=open]:bg-sidebar-accent data-[state=open]:text-sidebar-accent-foreground"
            >
              <div className="flex aspect-square size-8 items-center justify-center rounded-lg bg-primary text-sidebar-primary-foreground">
                <FlaskConical className="size-4" />
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate text-xs text-muted-foreground">
                  {organization?.name ?? ""}
                </span>
                <span className="truncate font-semibold">
                  {activeResearch?.name ?? "All research"}
                </span>
              </div>
              {invitations.length > 0 && (
                <div className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-medium text-destructive-foreground">
                  {invitations.length}
                </div>
              )}
              <ChevronsUpDown className="ml-2 size-4" />
            </SidebarMenuButton>
          </DropdownMenuTrigger>

          <DropdownMenuContent
            className="w-[--radix-dropdown-menu-trigger-width] min-w-56 rounded-lg"
            align="start"
            side={isMobile ? "bottom" : "right"}
            sideOffset={4}
          >
            <DropdownMenuLabel className="text-xs text-muted-foreground">
              Research
            </DropdownMenuLabel>

            {researches.length > 0 ? (
              researches.map((research) => (
                <DropdownMenuItem
                  key={research.id}
                  onClick={() => router.push(`/${slug}/projects/${research.id}`)}
                  className="gap-2 p-2"
                >
                  <div className="flex size-6 items-center justify-center rounded-sm border">
                    <FlaskConical className="size-4 shrink-0" />
                  </div>
                  <span className="flex-1 truncate font-medium">{research.name}</span>
                </DropdownMenuItem>
              ))
            ) : (
              <div className="px-2 py-1.5 text-xs text-muted-foreground">
                No research yet.
              </div>
            )}

            <DropdownMenuSeparator />

            {researches.length > 0 && (
              <DropdownMenuItem
                className="gap-2 p-2"
                onClick={() => router.push(`/${slug}/projects`)}
              >
                <div className="flex size-6 items-center justify-center rounded-md border bg-background">
                  <LayoutList className="size-4" />
                </div>
                <div className="font-medium text-muted-foreground">All research</div>
              </DropdownMenuItem>
            )}

            {canOpenResearch && (
              <DropdownMenuItem
                className="gap-2 p-2"
                // The dialog is rendered outside the menu, so opening it from an
                // item has to survive the menu unmounting on select.
                onSelect={(event) => {
                  event.preventDefault();
                  setCreateOpen(true);
                }}
              >
                <div className="flex size-6 items-center justify-center rounded-md border bg-background">
                  <Plus className="size-4" />
                </div>
                <div className="font-medium text-muted-foreground">New research</div>
              </DropdownMenuItem>
            )}

            {showOrganizations && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                  Organizations
                </DropdownMenuLabel>

                {otherOrganizations.map((org) => (
                  <DropdownMenuItem
                    key={org.id}
                    onClick={() => router.push(`/${org.slug}`)}
                    className="gap-2 p-2"
                  >
                    <div className="flex size-6 items-center justify-center rounded-sm border">
                      <Building2 className="size-4 shrink-0" />
                    </div>
                    <div className="grid flex-1 text-left text-sm leading-tight">
                      <span className="truncate font-medium">{org.name}</span>
                      <span className="truncate text-xs text-muted-foreground capitalize">
                        {org.role}
                      </span>
                    </div>
                  </DropdownMenuItem>
                ))}

                {invitations.map((invite) => (
                  <DropdownMenuItem
                    key={invite.id}
                    onClick={() => router.push("/onboarding?create=true")}
                    className="gap-2 p-2"
                  >
                    <div className="flex size-6 items-center justify-center rounded-sm border">
                      <Mail className="size-4" />
                    </div>
                    <div className="flex flex-col gap-0.5 text-sm">
                      <span>{invite.organization.name}</span>
                      <span className="text-xs text-muted-foreground">
                        Invited as {invite.role}
                      </span>
                    </div>
                  </DropdownMenuItem>
                ))}
              </>
            )}
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>

      <CreateProjectDialog open={createOpen} onOpenChange={setCreateOpen}>
        <span className="hidden" />
      </CreateProjectDialog>
    </SidebarMenu>
  );
}
