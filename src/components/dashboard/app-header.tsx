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
import { Separator } from "@/components/ui/separator";
import { useOrg } from "@/src/components/providers/org-provider";

export function AppHeader() {
  const pathname = usePathname();
  const { organization } = useOrg();

  // Simple breadcrumb logic
  const segments = pathname.split("/").filter(Boolean);
  // remove slug from segments for display if desired, or keep it.
  // segments[0] is usually the slug.

  return (
    <header className="flex h-16 shrink-0 items-center gap-2 border-b px-4">
      <SidebarTrigger className="-ml-1" />
      <Separator orientation="vertical" className="mr-2 h-4" />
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
             return (
                <div key={segment} className="flex items-center">
                    <BreadcrumbItem>
                        {isLast ? (
                            <BreadcrumbPage className="capitalize">{segment}</BreadcrumbPage>
                        ) : (
                            <BreadcrumbLink href={href} className="capitalize">{segment}</BreadcrumbLink>
                        )}
                    </BreadcrumbItem>
                    {!isLast && <BreadcrumbSeparator />}
                </div>
             );
          })}
        </BreadcrumbList>
      </Breadcrumb>
    </header>
  );
}
