"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/src/lib/utils";
import { buttonVariants, Button } from "@/components/ui/button";
import { useOrg } from "@/src/components/providers/org-provider";
import {
  IconSettings,
  IconUsers,
  IconCloud,
  IconLayoutSidebar,
  IconGitBranch,
  IconKey,
  IconFileDescription,
  IconCreditCard,
  IconFlask,
} from "@tabler/icons-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";

type SidebarNavProps = React.HTMLAttributes<HTMLElement>;

const navItems = [
  {
    title: "General",
    href: "",
    icon: IconSettings,
  },
  {
    title: "Members",
    href: "/members",
    icon: IconUsers,
  },
  {
    title: "Billing",
    href: "/billing",
    icon: IconCreditCard,
  },
  {
    title: "Integrations",
    href: "/integrations",
    icon: IconCloud,
  },
  {
    title: "Laboratory",
    href: "/lab",
    icon: IconFlask,
  },
  {
    title: "Workflows",
    href: "/workflows",
    icon: IconGitBranch,
  },
  {
    title: "API Keys",
    href: "/api-keys",
    icon: IconKey,
  },
  {
    title: "API Docs",
    href: "/api-docs",
    icon: IconFileDescription,
  },
];

export function SidebarNav({ className, ...props }: SidebarNavProps) {
  const pathname = usePathname();
  const { organization } = useOrg();
  const [isCollapsed, setIsCollapsed] = React.useState(false);

  return (
    <TooltipProvider>
      <nav
        className={cn(
          "relative flex flex-col gap-1 transition-all duration-300 ease-in-out",
          isCollapsed ? "w-10" : "w-48",
          className
        )}
        {...props}
      >
        <div className="flex items-center justify-start px-2 mb-2">
          <Button
            variant="ghost"
            size="icon"
            className="h-6 w-6 text-muted-foreground"
            onClick={() => setIsCollapsed(!isCollapsed)}
          >
            <IconLayoutSidebar className="h-4 w-4" />
            <span className="sr-only">Toggle Sidebar</span>
          </Button>
        </div>

        {navItems.map((item) => {
          const href = `/${organization?.slug}/settings${item.href}`;
          const isActive = pathname === href || (item.href === "" && pathname === `/${organization?.slug}/settings`);
          const isSettings = item.title === "General";

          const LinkContent = (
            <Link
              href={href}
              className={cn(
                buttonVariants({ variant: "ghost" }),
                isActive
                  ? "bg-muted hover:bg-muted"
                  : "hover:bg-transparent hover:underline",
                "justify-start gap-3 px-2 transition-all duration-300",
                isCollapsed && "justify-center px-0"
              )}
            >
              {isSettings ? (
                  <IconSettings className={cn("size-4 shrink-0", isActive && "stroke-[2.5]")} stroke={1.5} />
              ) : (
                  <item.icon className="size-4 shrink-0" />
              )}
              {!isCollapsed && <span>{item.title}</span>}
            </Link>
          );

          if (isCollapsed) {
            return (
              <Tooltip key={item.href} delayDuration={0}>
                <TooltipTrigger asChild>
                  {LinkContent}
                </TooltipTrigger>
                <TooltipContent side="right">
                  {item.title}
                </TooltipContent>
              </Tooltip>
            );
          }

          return <React.Fragment key={item.href}>{LinkContent}</React.Fragment>;
        })}
      </nav>
    </TooltipProvider>
  );
}
