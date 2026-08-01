"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconLayoutDashboard,
  IconBook,
  IconBookmarks,
  IconArchive,
  IconFlask,
  IconClipboardList,
  IconFileText,
  IconDatabase,
  IconPackage,
  IconTool,
  IconTruckDelivery,
  IconFolder,
  IconShieldCheck,
  IconHistory,
  IconSettings,
  IconPlus,
  IconDots,
  IconShare,
  IconTrash,
  IconExternalLink,
  IconPencil,
  IconThermometer,
  IconKey,
  IconCertificate,
  IconAlertTriangle,
  IconSchool,
  IconRuler,
  IconLock,
} from "@tabler/icons-react";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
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

function NavItem({
  href,
  icon: Icon,
  label,
  isActive,
}: {
  href: string;
  icon: React.ElementType;
  label: string;
  isActive: boolean;
}) {
  return (
    <SidebarMenuItem>
      <SidebarMenuButton asChild isActive={isActive}>
        <Link href={href}>
          <Icon className="shrink-0" />
          <span>{label}</span>
        </Link>
      </SidebarMenuButton>
    </SidebarMenuItem>
  );
}

export function NavMain({ projects }: { projects: Project[] }) {
  const pathname = usePathname();
  const { organization, role } = useOrg();
  const { isMobile } = useSidebar();
  const slug = organization?.slug ?? "";

  const isAdmin = role === "owner" || role === "admin";

  const handleDeleteProject = async (projectId: string) => {
    if (!organization) return;
    const result = await deleteProjectAction(projectId, organization.slug);
    if (result.success) {
      toast.success("Project deleted");
    } else {
      toast.error("Failed to delete project");
    }
  };

  return (
    <>
      {/* Overview */}
      <SidebarGroup>
        <SidebarMenu>
          <NavItem
            href={`/${slug}`}
            icon={IconLayoutDashboard}
            label="Dashboard"
            isActive={pathname === `/${slug}`}
          />
        </SidebarMenu>
      </SidebarGroup>

      {/* Lab Notebook */}
      <SidebarGroup>
        <SidebarGroupLabel>Lab Notebook</SidebarGroupLabel>
        <SidebarMenu>
          <NavItem
            href={`/${slug}/eln`}
            icon={IconBook}
            label="All Entries"
            isActive={pathname === `/${slug}/eln`}
          />
          <NavItem
            href={`/${slug}/eln/templates`}
            icon={IconBookmarks}
            label="Templates"
            isActive={!!pathname?.includes("/eln/templates")}
          />
          <NavItem
            href={`/${slug}/eln/archives`}
            icon={IconArchive}
            label="Archives"
            isActive={!!pathname?.includes("/eln/archives")}
          />
        </SidebarMenu>
      </SidebarGroup>

      {/* Research */}
      <SidebarGroup>
        <SidebarGroupLabel>Research</SidebarGroupLabel>
        <SidebarMenu>
          <NavItem
            href={`/${slug}/samples`}
            icon={IconFlask}
            label="Samples"
            isActive={!!pathname?.includes("/samples")}
          />
          <NavItem
            href={`/${slug}/protocols`}
            icon={IconClipboardList}
            label="Protocols"
            isActive={!!pathname?.includes("/protocols")}
          />
          <NavItem
            href={`/${slug}/sops`}
            icon={IconFileText}
            label="SOPs"
            isActive={!!pathname?.includes("/sops")}
          />
          <NavItem
            href={`/${slug}/research/datasets`}
            icon={IconDatabase}
            label="Datasets"
            isActive={!!pathname?.includes("/research/datasets")}
          />
        </SidebarMenu>
      </SidebarGroup>

      {/* Monitoring */}
      <SidebarGroup>
        <SidebarGroupLabel>Monitoring</SidebarGroupLabel>
        <SidebarMenu>
          <NavItem
            href={`/${slug}/monitoring`}
            icon={IconThermometer}
            label="Real-time Data"
            isActive={!!pathname?.includes("/monitoring")}
          />
        </SidebarMenu>
      </SidebarGroup>

      {/* Inventory */}
      <SidebarGroup>
        <SidebarGroupLabel>Inventory</SidebarGroupLabel>
        <SidebarMenu>
          <NavItem
            href={`/${slug}/inventory/stockroom`}
            icon={IconPackage}
            label="Stock Room"
            isActive={!!pathname?.includes("/inventory/stockroom")}
          />
          <NavItem
            href={`/${slug}/inventory/equipment`}
            icon={IconTool}
            label="Equipment"
            isActive={!!pathname?.includes("/inventory/equipment")}
          />
          <NavItem
            href={`/${slug}/inventory/suppliers`}
            icon={IconTruckDelivery}
            label="Suppliers"
            isActive={!!pathname?.includes("/inventory/suppliers")}
          />
          <NavItem
            href={`/${slug}/inventory/specimen-archive`}
            icon={IconArchive}
            label="Specimen Archive"
            isActive={!!pathname?.includes("/inventory/specimen-archive")}
          />
        </SidebarMenu>
      </SidebarGroup>

      {/* Projects */}
      <SidebarGroup>
        <SidebarGroupLabel className="flex items-center justify-between pr-1">
          <span>Projects</span>
          <CreateProjectDialog>
            <button
              className="text-muted-foreground hover:text-foreground transition-colors rounded-sm p-0.5"
              title="New Project"
            >
              <IconPlus className="size-3.5" />
            </button>
          </CreateProjectDialog>
        </SidebarGroupLabel>
        <SidebarMenu>
          {projects && projects.length > 0 ? (
            <>
              {projects.slice(0, 5).map((item) => (
                <SidebarMenuItem key={item.id}>
                  <SidebarMenuButton
                    asChild
                    isActive={!!pathname?.includes(`/projects/${item.id}`)}
                  >
                    <Link href={`/${slug}/projects/${item.id}`}>
                      <IconFolder className="shrink-0 text-muted-foreground" />
                      <span className="truncate">{item.name}</span>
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
                        <Link href={`/${slug}/projects/${item.id}`}>
                          <IconExternalLink className="text-muted-foreground size-4 mr-2" />
                          <span>View Hub</span>
                        </Link>
                      </DropdownMenuItem>
                      <EditProjectDialog
                        project={item}
                        orgSlug={slug}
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
              {projects.length > 5 && (
                <SidebarMenuItem>
                  <SidebarMenuButton
                    asChild
                    className="text-muted-foreground"
                    isActive={pathname === `/${slug}/projects`}
                  >
                    <Link href={`/${slug}/projects`}>
                      <IconDots className="shrink-0" />
                      <span>View all ({projects.length})</span>
                    </Link>
                  </SidebarMenuButton>
                </SidebarMenuItem>
              )}
            </>
          ) : (
            <SidebarMenuItem>
              <CreateProjectDialog>
                <SidebarMenuButton className="text-muted-foreground">
                  <IconPlus className="shrink-0" />
                  <span>New Project</span>
                </SidebarMenuButton>
              </CreateProjectDialog>
            </SidebarMenuItem>
          )}
        </SidebarMenu>
      </SidebarGroup>

      {/* Quality & accreditation */}
      <SidebarGroup>
        <SidebarGroupLabel>Quality</SidebarGroupLabel>
        <SidebarMenu>
          <NavItem
            href={`/${slug}/accreditation`}
            icon={IconCertificate}
            label="Accreditation"
            isActive={!!pathname?.includes("/accreditation")}
          />
          <NavItem
            href={`/${slug}/quality/nonconformities`}
            icon={IconAlertTriangle}
            label="Nonconformities"
            isActive={!!pathname?.includes("/quality/nonconformities")}
          />
          <NavItem
            href={`/${slug}/quality/competency`}
            icon={IconSchool}
            label="Competency"
            isActive={!!pathname?.includes("/quality/competency")}
          />
          <NavItem
            href={`/${slug}/quality/calibration`}
            icon={IconRuler}
            label="Calibration"
            isActive={!!pathname?.includes("/quality/calibration")}
          />
        </SidebarMenu>
      </SidebarGroup>

      {/* Administration */}
      <SidebarGroup>
        <SidebarGroupLabel>Administration</SidebarGroupLabel>
        <SidebarMenu>
          <NavItem
            href={`/${slug}/compliance`}
            icon={IconShieldCheck}
            label="Compliance"
            isActive={!!pathname?.includes("/compliance")}
          />
          {isAdmin && (
            <NavItem
              href={`/${slug}/audit`}
              icon={IconHistory}
              label="Audit Log"
              isActive={
                !!pathname?.includes("/audit") && !pathname.includes("/audit/integrity")
              }
            />
          )}
          {isAdmin && (
            <NavItem
              href={`/${slug}/audit/integrity`}
              icon={IconLock}
              label="Trail Integrity"
              isActive={!!pathname?.includes("/audit/integrity")}
            />
          )}
          {isAdmin && (
            <NavItem
              href={`/${slug}/settings/api-keys`}
              icon={IconKey}
              label="API Keys"
              isActive={!!pathname?.includes("/settings/api-keys")}
            />
          )}
          {isAdmin && (
            <NavItem
              href={`/${slug}/settings`}
              icon={IconSettings}
              label="Settings"
              isActive={
                !!pathname?.includes("/settings") &&
                !pathname.includes("/settings/integrations") &&
                !pathname.includes("/settings/api-keys")
              }
            />
          )}
        </SidebarMenu>
      </SidebarGroup>
    </>
  );
}
