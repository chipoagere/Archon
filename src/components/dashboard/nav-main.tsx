"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconBook,
  IconLayoutDashboard,
  IconSettings,
  IconFolder,
  IconFlask,
  IconPackage,
  IconHistory,
  IconChevronRight,
  IconDots,
  IconShare,
  IconTrash,
  IconExternalLink,
  IconPlus,
  IconPencil,
  IconShieldCheck,
  IconThermometer,
  IconKey,
} from "@tabler/icons-react";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuBadge,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  useSidebar,
} from "@/components/ui/sidebar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useOrg } from "@/src/components/providers/org-provider";
import { Project } from "@/src/types";
import { deleteProjectAction } from "@/src/lib/actions/projects";
import { toast } from "sonner";
import { CreateProjectDialog } from "@/src/components/projects/create-project-dialog";
import { EditProjectDialog } from "@/src/components/projects/edit-project-dialog";

export function NavMain({ projects }: { projects: Project[] }) {
  const pathname = usePathname();
  const { organization, role } = useOrg();
  const { isMobile } = useSidebar();

  const handleDeleteProject = async (projectId: string) => {
    if (!organization) return;
    const result = await deleteProjectAction(projectId, organization.slug);
    if (result.success) {
      toast.success("Project deleted");
    } else {
      toast.error("Failed to delete project");
    }
  };

  const navMain = [
    {
      title: "Dashboard",
      url: `/${organization?.slug}`,
      icon: IconLayoutDashboard,
      isActive: pathname === `/${organization?.slug}`,
    },
    {
      title: "Notebooks",
      url: `/${organization?.slug}/eln`,
      icon: IconBook,
      isActive: pathname?.includes("/eln"),
      items: [
        { title: "All Entries", url: `/${organization?.slug}/eln` },
        { title: "Templates", url: `/${organization?.slug}/eln/templates` },
        { title: "Archives", url: `/${organization?.slug}/eln/archives` },
      ],
    },
    {
      title: "Research",
      url: "#",
      icon: IconFlask,
      isActive: pathname?.includes("/samples") || pathname?.includes("/protocols") || pathname?.includes("/sops") || pathname?.includes("/research"),
      items: [
        { title: "Samples", url: `/${organization?.slug}/samples` },
        { title: "Protocols", url: `/${organization?.slug}/protocols` },
        { title: "SOPs", url: `/${organization?.slug}/sops` },
        { title: "Data Sets", url: `/${organization?.slug}/research/datasets` },
      ],
    },
    {
      title: "Monitoring",
      url: `/${organization?.slug}/monitoring`,
      icon: IconThermometer,
      isActive: pathname?.includes("/monitoring"),
    },
    {
      title: "Inventory",
      url: "#",
      icon: IconPackage,
      isActive: pathname?.includes("/inventory"),
      items: [
        { title: "Stock Room", url: `/${organization?.slug}/inventory/stockroom` },
        { title: "Equipment", url: `/${organization?.slug}/inventory/equipment` },
        { title: "Suppliers", url: `/${organization?.slug}/inventory/suppliers` },
        { title: "Specimen Archive", url: `/${organization?.slug}/inventory/specimen-archive` },
      ],
    },
  ];

  return (
    <>
      <SidebarGroup>
        <SidebarGroupLabel>Platform</SidebarGroupLabel>
        <SidebarMenu>
          {navMain.map((item) => {
            const hasSubItems = item.items && item.items.length > 0;
            return (
              <Collapsible
                key={item.title}
                asChild
                defaultOpen={item.isActive}
                className="group/collapsible"
              >
                <SidebarMenuItem>
                  {hasSubItems ? (
                    <>
                      <CollapsibleTrigger asChild>
                        <SidebarMenuButton
                          tooltip={item.title}
                          isActive={item.isActive}
                        >
                          {item.icon && <item.icon />}
                          <span>{item.title}</span>
                          <IconChevronRight className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
                        </SidebarMenuButton>
                      </CollapsibleTrigger>
                      <CollapsibleContent>
                        <SidebarMenuSub>
                          {item.items?.map((subItem) => (
                            <SidebarMenuSubItem key={subItem.title}>
                              <SidebarMenuSubButton asChild>
                                <Link href={subItem.url}>
                                  <span>{subItem.title}</span>
                                </Link>
                              </SidebarMenuSubButton>
                            </SidebarMenuSubItem>
                          ))}
                        </SidebarMenuSub>
                      </CollapsibleContent>
                    </>
                  ) : (
                    <SidebarMenuButton
                      asChild
                      tooltip={item.title}
                      isActive={item.isActive}
                    >
                      <Link href={item.url}>
                        {item.icon && <item.icon />}
                        <span>{item.title}</span>
                      </Link>
                    </SidebarMenuButton>
                  )}
                </SidebarMenuItem>
              </Collapsible>
            );
          })}
        </SidebarMenu>
      </SidebarGroup>

      {/* Projects Section */}
      <SidebarGroup className="group-data-[collapsible=icon]:hidden">
        <SidebarGroupLabel className="flex justify-between items-center pr-2">
          <span>Projects</span>
          <CreateProjectDialog>
            <button
              className="text-muted-foreground hover:text-foreground transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm"
              title="Create Project"
            >
              <IconPlus className="size-3.5" />
            </button>
          </CreateProjectDialog>
        </SidebarGroupLabel>
        {projects && projects.length > 0 && (
          <SidebarMenu>
            {projects.slice(0, 3).map((item) => (
              <SidebarMenuItem key={item.id}>
                <SidebarMenuButton asChild>
                  <Link href={`/${organization?.slug}/projects/${item.id}`}>
                    <IconFolder className="text-muted-foreground" />
                    <span>{item.name}</span>
                  </Link>
                </SidebarMenuButton>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <SidebarMenuAction showOnHover>
                      <IconDots />
                      <span className="sr-only">More</span>
                    </SidebarMenuAction>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent
                    className="w-48 rounded-lg"
                    side={isMobile ? "bottom" : "right"}
                    align={isMobile ? "end" : "start"}
                  >
                    <DropdownMenuItem asChild>
                        <Link href={`/${organization?.slug}/projects/${item.id}`}>
                            <IconExternalLink className="text-muted-foreground size-4 mr-2" />
                            <span>View Hub</span>
                        </Link>
                    </DropdownMenuItem>
                    <EditProjectDialog 
                        project={item} 
                        orgSlug={organization?.slug || ""}
                        trigger={
                            <DropdownMenuItem onSelect={(e) => e.preventDefault()}>
                                <IconPencil className="text-muted-foreground size-4 mr-2" />
                                <span>Edit Project</span>
                            </DropdownMenuItem>
                        }
                    />
                    <DropdownMenuItem>
                      <IconShare className="text-muted-foreground size-4 mr-2" />
                      <span>Share Project</span>
                    </DropdownMenuItem>
                    <DropdownMenuSeparator />
                    <DropdownMenuItem
                      className="text-destructive focus:text-destructive"
                      onClick={() => handleDeleteProject(item.id)}
                    >
                      <IconTrash className="size-4 mr-2" />
                      <span>Delete Project</span>
                    </DropdownMenuItem>
                  </DropdownMenuContent>
                </DropdownMenu>
              </SidebarMenuItem>
            ))}
            <SidebarMenuItem>
              <SidebarMenuButton asChild className="text-sidebar-foreground/70">
                <Link href={`/${organization?.slug}/projects`}>
                  <IconDots className="text-sidebar-foreground/70" />
                  <span>View All Projects</span>
                </Link>
              </SidebarMenuButton>
            </SidebarMenuItem>
          </SidebarMenu>
        )}
      </SidebarGroup>

      <SidebarGroup>
        <SidebarGroupLabel>Management</SidebarGroupLabel>
        <SidebarMenu>
          {[
            {
              title: "Compliance",
              url: `/${organization?.slug}/compliance`,
              icon: IconShieldCheck,
              isActive: pathname?.includes("/compliance"),
              hidden: false,
            },
            {
              title: "Audit Log",
              url: `/${organization?.slug}/audit`,
              icon: IconHistory,
              isActive: pathname?.includes("/audit"),
              hidden: role !== "owner" && role !== "admin",
            },
            {
              title: "API Keys",
              url: `/${organization?.slug}/settings/api-keys`,
              icon: IconKey,
              isActive: pathname?.includes("/settings/api-keys"),
              hidden: role !== "owner" && role !== "admin",
            },
            {
              title: "Settings",
              url: `/${organization?.slug}/settings`,
              icon: IconSettings,
              isActive:
                pathname?.includes("/settings") &&
                !pathname?.includes("/settings/integrations") &&
                !pathname?.includes("/settings/api-keys") &&
                !pathname?.includes("/settings/api-docs"),
              hidden: role !== "owner" && role !== "admin",
            },
          ].map((item) => {
            if (item.hidden) return null;
            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  asChild
                  tooltip={item.title}
                  isActive={item.isActive}
                >
                  <Link href={item.url || "#"}>
                    {item.icon && <item.icon />}
                    <span>{item.title}</span>
                  </Link>
                </SidebarMenuButton>
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroup>
    </>
  );
}