"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  IconLayoutDashboard,
  IconBook,
  IconArchive,
  IconFlask,
  IconClipboardList,
  IconFileText,
  IconDatabase,
  IconPackage,
  IconTool,
  IconShieldCheck,
  IconHistory,
  IconSettings,
  IconThermometer,
  IconKey,
  IconCertificate,
  IconAlertTriangle,
  IconSchool,
  IconRuler,
  IconClipboardCheck,
  IconLock,
  IconClock,
  IconStethoscope,
} from "@tabler/icons-react";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useOrg } from "@/src/components/providers/org-provider";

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

export function NavMain() {
  const pathname = usePathname();
  const { organization, role } = useOrg();
  const slug = organization?.slug ?? "";

  const isAdmin = role === "owner" || role === "admin";

  /**
   * Somebody who is here for named studies rather than for the laboratory.
   *
   * They get the notebook, samples and their research list, and nothing that
   * belongs to the institution. This is presentation only — every one of the
   * omitted destinations also refuses them at the guard, because a link that is
   * merely absent from a sidebar is still a link somebody can type.
   */
  const researchOnly = role === "collaborator";

  if (researchOnly) {
    return (
      <SidebarGroup>
        <SidebarGroupLabel>Your research</SidebarGroupLabel>
        <SidebarMenu>
          <NavItem
            href={`/${slug}/research`}
            icon={IconLayoutDashboard}
            label="Research"
            isActive={!!pathname?.includes("/research")}
          />
          <NavItem
            href={`/${slug}/eln`}
            icon={IconBook}
            label="Notebook"
            isActive={!!pathname?.includes("/eln")}
          />
          <NavItem
            href={`/${slug}/samples`}
            icon={IconFlask}
            label="Samples"
            isActive={!!pathname?.includes("/samples")}
          />
        </SidebarMenu>
      </SidebarGroup>
    );
  }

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

      {/* Attendance — every lab-wide member's own clock, not just admins'. */}
      <SidebarGroup>
        <SidebarMenu>
          <NavItem
            href={`/${slug}/attendance`}
            icon={IconClock}
            label="Attendance"
            isActive={!!pathname?.includes("/attendance")}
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
            label="Notebook"
            isActive={pathname === `/${slug}/eln`}
          />
          <NavItem
            href={`/${slug}/eln/archives`}
            icon={IconArchive}
            label="Archives"
            isActive={!!pathname?.includes("/eln/archives")}
          />
        </SidebarMenu>
      </SidebarGroup>

      {/* Clinical — a laboratory's own patients and worklist, separate from a
          named study's samples. Lab-wide, so it sits above Research rather
          than inside it. */}
      <SidebarGroup>
        <SidebarGroupLabel>Clinical</SidebarGroupLabel>
        <SidebarMenu>
          <NavItem
            href={`/${slug}/clinical`}
            icon={IconStethoscope}
            label="Worklist"
            isActive={pathname === `/${slug}/clinical`}
          />
          <NavItem
            href={`/${slug}/clinical/patients`}
            icon={IconClipboardList}
            label="Patients"
            isActive={!!pathname?.includes("/clinical/patients")}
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
          {/* Suppliers are no longer a destination of their own — they are
              captured while receiving stock, which is when the delivery note is
              actually in the operator's hand. */}
          <NavItem
            href={`/${slug}/inventory/specimen-archive`}
            icon={IconArchive}
            label="Specimen Archive"
            isActive={!!pathname?.includes("/inventory/specimen-archive")}
          />
        </SidebarMenu>
      </SidebarGroup>

      {/* Research is no longer listed here — it is the switcher at the top of
          the sidebar, so a person picks the research they are working in the
          same way they used to pick an organization. */}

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
          <NavItem
            href={`/${slug}/quality/daily-checks`}
            icon={IconClipboardCheck}
            label="Daily Checks"
            isActive={!!pathname?.includes("/quality/daily-checks")}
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
