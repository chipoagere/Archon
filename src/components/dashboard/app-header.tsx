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
import React from "react";

export function AppHeader() {
  const pathname = usePathname();
  const { organization } = useOrg();

  const segments = (pathname ?? "").split("/").filter(Boolean);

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
          {segments.length > 1 && <BreadcrumbSeparator className="hidden md:block" />}
          {segments.slice(1).map((segment, index) => {
             const isLast = index === segments.slice(1).length - 1;
             const href = `/${organization?.slug}/${segments.slice(1, index + 2).join('/')}`;
             const label = segment === "eln" ? "Electronic Notebook" : segment;
             
             return (
                <React.Fragment key={segment}>
                    <BreadcrumbItem>
                        {isLast ? (
                            <BreadcrumbPage className="capitalize">{label}</BreadcrumbPage>
                        ) : (
                            <BreadcrumbLink href={href} className="capitalize">{label}</BreadcrumbLink>
                        )}
                    </BreadcrumbItem>
                    {!isLast && <BreadcrumbSeparator />}
                </React.Fragment>
             );
          })}
        </BreadcrumbList>
      </Breadcrumb>
      <div id="header-actions" className="ml-auto flex items-center gap-2" />
    </header>
  );
}