import * as React from "react";
import { ChevronsUpDown, GalleryVerticalEnd, Mail, Plus } from "lucide-react";
import { useRouter } from "next/navigation";
import Image from "next/image";

import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useSidebar,
} from "@/components/ui/sidebar";
import { useOrg } from "@/src/components/providers/org-provider";

export function TeamSwitcher() {
  const { isMobile } = useSidebar();
  const { organization, userOrganizations, pendingInvitations, role } =
    useOrg();
  const router = useRouter();

  const activeTeam = organization;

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
                {activeTeam?.logo ? (
                  <Image
                    src={activeTeam.logo}
                    alt={activeTeam.name}
                    width={16}
                    height={16}
                    className="size-4"
                  />
                ) : (
                  <GalleryVerticalEnd className="size-4" />
                )}
              </div>
              <div className="grid flex-1 text-left text-sm leading-tight">
                <span className="truncate font-semibold">
                  {activeTeam?.name || "Select Org"}
                </span>
                <span className="truncate text-xs capitalize">
                  {role || ""}
                </span>
              </div>
              {pendingInvitations && pendingInvitations.length > 0 && (
                <div className="ml-auto flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-medium text-destructive-foreground">
                  {pendingInvitations.length}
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
              Teams
            </DropdownMenuLabel>
            {userOrganizations.map((team, index) => (
              <DropdownMenuItem
                key={team.id}
                onClick={() => router.push(`/${team.slug}`)}
                className="gap-2 p-2"
              >
                <div className="flex size-6 items-center justify-center rounded-sm border">
                  {team.logo ? (
                    <Image
                      src={team.logo}
                      alt={team.name}
                      width={16}
                      height={16}
                      className="size-4"
                    />
                  ) : (
                    <GalleryVerticalEnd className="size-4 shrink-0" />
                  )}
                </div>
                <div className="grid flex-1 text-left text-sm leading-tight">
                  <span className="truncate font-semibold">{team.name}</span>
                  <span className="truncate text-xs text-muted-foreground capitalize">
                    {team.role}
                  </span>
                </div>
              </DropdownMenuItem>
            ))}
            {pendingInvitations && pendingInvitations.length > 0 && (
              <>
                <DropdownMenuSeparator />
                <DropdownMenuLabel className="text-xs text-muted-foreground">
                  Invitations
                </DropdownMenuLabel>
                {pendingInvitations.map((invite) => (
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
            <DropdownMenuSeparator />
            <DropdownMenuItem
              className="gap-2 p-2"
              onClick={() => router.push("/onboarding?create=true")}
            >
              <div className="flex size-6 items-center justify-center rounded-md border bg-background">
                <Plus className="size-4" />
              </div>
              <div className="font-medium text-muted-foreground">
                Add Organization
              </div>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </SidebarMenuItem>
    </SidebarMenu>
  );
}
