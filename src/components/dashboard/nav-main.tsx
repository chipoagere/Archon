"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { IconBook, IconLayoutDashboard, IconSettings } from "@tabler/icons-react";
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
      icon: IconLayoutDashboard,
      isActive: pathname === `/${organization?.slug}`,
    },
    {
      title: "Notebooks",
      url: `/${organization?.slug}/eln`,
      icon: IconBook,
      isActive: pathname?.includes("/eln"),
    },
  ];

  if (role === "owner" || role === "admin") {
    items.push({
      title: "Settings",
      url: `/${organization?.slug}/settings`,
      icon: IconSettings,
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
