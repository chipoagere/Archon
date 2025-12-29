"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { LayoutDashboard, Settings, type LucideIcon } from "lucide-react";
import {
  SidebarGroup,
  SidebarGroupLabel,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
} from "@/components/ui/sidebar";
import { useOrg } from "@/src/components/providers/org-provider";

export function NavMain() {
  const pathname = usePathname();
  const { organization, role } = useOrg();

  const items = [
    {
      title: "Dashboard",
      url: `/${organization?.slug}`,
      icon: LayoutDashboard,
      isActive: pathname === `/${organization?.slug}`,
    },
  ];

  if (role === "owner" || role === "admin") {
    items.push({
      title: "Settings",
      url: `/${organization?.slug}/settings`,
      icon: Settings,
      isActive: pathname?.includes("/settings"),
    });
  }

  return (
    <SidebarGroup>
      <SidebarGroupLabel>Platform</SidebarGroupLabel>
      <SidebarMenu>
        {items.map((item) => (
          <SidebarMenuItem key={item.title}>
            <SidebarMenuButton asChild tooltip={item.title} isActive={item.isActive}>
              <Link href={item.url}>
                {item.icon && <item.icon />}
                <span>{item.title}</span>
              </Link>
            </SidebarMenuButton>
          </SidebarMenuItem>
        ))}
      </SidebarMenu>
    </SidebarGroup>
  );
}
