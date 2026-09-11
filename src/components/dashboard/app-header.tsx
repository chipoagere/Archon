"use client";

import { usePathname } from "next/navigation";
import { SidebarTrigger } from "@/components/ui/sidebar";
import {
  Breadcrumb,
  BreadcrumbItem,
  BreadcrumbLink,
  BreadcrumbList,
  BreadcrumbPage,
  BreadcrumbSeparator,
} from "@/components/ui/breadcrumb";
import { useOrg } from "@/src/components/providers/org-provider";
import { useBreadcrumbOverride } from "@/src/components/providers/breadcrumb-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import React from "react";

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const SEGMENT_LABELS: Record<string, string> = {
  eln: "Lab Notebook",
  samples: "Samples",
  protocols: "Protocols",
  sops: "SOPs",
  datasets: "Datasets",
  research: "Research",
  inventory: "Inventory",
  stockroom: "Stock Room",
  equipment: "Equipment",
  suppliers: "Suppliers",
  compliance: "Compliance",
  audit: "Audit Log",
  settings: "Settings",
  members: "Members",
  integrations: "Integrations",
  workflows: "Workflows",
  projects: "Projects",
  executions: "Executions",
  archives: "Archives",
  templates: "Templates",
};

function formatSegment(segment: string, overrides: Record<string, string>): string {
  if (overrides[segment]) return overrides[segment];
  if (SEGMENT_LABELS[segment]) return SEGMENT_LABELS[segment];
  if (UUID_RE.test(segment)) return "Detail";
  return segment.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

export function AppHeader() {
  const pathname = usePathname();
  const { organization } = useOrg();
  const { overrides } = useBreadcrumbOverride();

  const segments = (pathname ?? "").split("/").filter(Boolean);
  // segments[0] is the orgSlug — shown as org name, rest are the path
  const pathSegments = segments.slice(1);

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4">
      <SidebarTrigger className="-ml-1" />
      <div className="h-4 w-[1px] bg-border mr-2" />
      <Breadcrumb>
        <BreadcrumbList>
          <BreadcrumbItem className="hidden md:block">
            <BreadcrumbLink href={`/${organization?.slug}`}>
              {organization?.name || "Dashboard"}
            </BreadcrumbLink>
          </BreadcrumbItem>

          {pathSegments.map((segment, index) => {
            const isLast = index === pathSegments.length - 1;
            const href = `/${segments.slice(0, index + 2).join("/")}`;
            const label = formatSegment(segment, overrides);

            return (
              <React.Fragment key={`${segment}-${index}`}>
                <BreadcrumbSeparator className={index === 0 ? "hidden md:block" : ""} />
                <BreadcrumbItem>
                  {isLast ? (
                    <BreadcrumbPage>{label}</BreadcrumbPage>
                  ) : (
                    <BreadcrumbLink href={href}>{label}</BreadcrumbLink>
                  )}
                </BreadcrumbItem>
              </React.Fragment>
            );
          })}
        </BreadcrumbList>
      </Breadcrumb>
      <div className="ml-auto flex items-center gap-2">
        <div id="header-actions" className="flex items-center gap-2" />
        <ThemeToggle />
      </div>
    </header>
  );
}
