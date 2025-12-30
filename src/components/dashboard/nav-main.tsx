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
  IconFileText,
  IconPackage,
  IconMicroscope,
  IconDatabase,
  IconHistory,
  IconUsers,
  IconChevronRight,
  IconDots,
  IconShare,
  IconTrash,
  IconExternalLink,
  IconPlus,
  IconPencil,
  IconCloud,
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
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useOrg } from "@/src/components/providers/org-provider";

export function NavMain() {
  const pathname = usePathname();
  const { organization, role } = useOrg();
  const { isMobile } = useSidebar();
  const [activeProjects, setActiveProjects] = React.useState([
    {
      name: "Project Alpha",
      url: "#",
      icon: IconFolder,
    },
    {
      name: "Bio-Synthesis",
      url: "#",
      icon: IconFolder,
    },
    {
      name: "Clinical Trial Phase I",
      url: "#",
      icon: IconFolder,
    },
  ]);
  const [newProjectName, setNewProjectName] = React.useState("");
  const [isDialogOpen, setIsDialogOpen] = React.useState(false);

  const handleCreateProject = () => {
    if (newProjectName.trim()) {
      setActiveProjects([
        ...activeProjects,
        {
          name: newProjectName,
          url: "#",
          icon: IconFolder,
        },
      ]);
      setNewProjectName("");
      setIsDialogOpen(false);
    }
  };

  const handleDeleteProject = (name: string) => {
    setActiveProjects(activeProjects.filter((p) => p.name !== name));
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
        { title: "Templates", url: "#", isSoon: true },
        { title: "Archives", url: "#", isSoon: true },
      ],
    },
    {
      title: "Research",
      url: "#",
      icon: IconFlask,
      items: [
        { title: "Experiments", url: "#", isSoon: true },
        { title: "Protocols", url: "#", isSoon: true },
        { title: "Data Sets", url: "#", isSoon: true },
      ],
    },
    {
      title: "Inventory",
      url: "#",
      icon: IconPackage,
      items: [
        { title: "Stock Room", url: "#", isSoon: true },
        { title: "Equipment", url: "#", isSoon: true },
        { title: "Suppliers", url: "#", isSoon: true },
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
                              <SidebarMenuSubButton
                                asChild
                                disabled={subItem.isSoon}
                              >
                                {subItem.isSoon ? (
                                  <div className="flex items-center gap-2 opacity-60">
                                    <span>{subItem.title}</span>
                                    <SidebarMenuBadge className="bg-muted text-muted-foreground text-[10px] px-1 py-0 h-4 rounded-sm ml-auto">
                                      SOON
                                    </SidebarMenuBadge>
                                  </div>
                                ) : (
                                  <Link href={subItem.url}>
                                    <span>{subItem.title}</span>
                                  </Link>
                                )}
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

      <SidebarGroup className="group-data-[collapsible=icon]:hidden">
        <SidebarGroupLabel className="flex justify-between items-center pr-2">
          <span>Projects</span>
          <Dialog open={isDialogOpen} onOpenChange={setIsDialogOpen}>
            <DialogTrigger asChild>
              <button
                className="text-muted-foreground hover:text-foreground transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 rounded-sm"
                title="Create Project"
              >
                <IconPlus className="size-3.5" />
              </button>
            </DialogTrigger>
            <DialogContent>
              <DialogHeader>
                <DialogTitle>Create Project</DialogTitle>
                <DialogDescription>
                  Add a new project to organize your research.
                </DialogDescription>
              </DialogHeader>
              <div className="grid gap-4 py-4">
                <div className="grid gap-2">
                  <Label htmlFor="name">Project Name</Label>
                  <Input
                    id="name"
                    value={newProjectName}
                    onChange={(e) => setNewProjectName(e.target.value)}
                    placeholder="e.g. Project Beta"
                    autoFocus
                  />
                </div>
              </div>
              <DialogFooter>
                <Button
                  variant="outline"
                  onClick={() => setIsDialogOpen(false)}
                >
                  Cancel
                </Button>
                <Button onClick={handleCreateProject}>Create Project</Button>
              </DialogFooter>
            </DialogContent>
          </Dialog>
        </SidebarGroupLabel>
        <SidebarMenu>
          {activeProjects.map((item) => (
            <SidebarMenuItem key={item.name}>
              <SidebarMenuButton asChild>
                <a href={item.url}>
                  <item.icon className="text-muted-foreground" />
                  <span>{item.name}</span>
                </a>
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
                  <DropdownMenuItem>
                    <IconExternalLink className="text-muted-foreground size-4 mr-2" />
                    <span>View Project</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem>
                    <IconPencil className="text-muted-foreground size-4 mr-2" />
                    <span>Edit Project</span>
                  </DropdownMenuItem>
                  <DropdownMenuItem>
                    <IconShare className="text-muted-foreground size-4 mr-2" />
                    <span>Share Project</span>
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    className="text-destructive focus:text-destructive"
                    onClick={() => handleDeleteProject(item.name)}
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
      </SidebarGroup>

      <SidebarGroup>
        <SidebarGroupLabel>Management</SidebarGroupLabel>
        <SidebarMenu>
          {[
            { title: "Audit Log", icon: IconHistory, isSoon: true },
            {
              title: "Settings",
              url: `/${organization?.slug}/settings`,
              icon: IconSettings,
              isActive:
                pathname?.includes("/settings") &&
                !pathname?.includes("/settings/integrations"),
              hidden: role !== "owner" && role !== "admin",
            },
          ].map((item) => {
            if (item.hidden) return null;
            return (
              <SidebarMenuItem key={item.title}>
                <SidebarMenuButton
                  asChild={!item.isSoon}
                  tooltip={item.title}
                  isActive={item.isActive}
                  disabled={item.isSoon}
                >
                  {item.isSoon ? (
                    <div className="flex items-center gap-2 opacity-60">
                      {item.icon && <item.icon />}
                      <span>{item.title}</span>
                    </div>
                  ) : (
                    <Link href={item.url || "#"}>
                      {item.icon && <item.icon />}
                      <span>{item.title}</span>
                    </Link>
                  )}
                </SidebarMenuButton>
                {item.isSoon && (
                  <SidebarMenuBadge className="bg-muted text-muted-foreground text-[10px] px-1 py-0 h-4 rounded-sm">
                    SOON
                  </SidebarMenuBadge>
                )}
              </SidebarMenuItem>
            );
          })}
        </SidebarMenu>
      </SidebarGroup>
    </>
  );
}

