"use client";

import * as React from "react";
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarHeader,
} from "@/components/ui/sidebar";
import { NavMain } from "@/src/components/dashboard/nav-main";
import { NavUser } from "@/src/components/dashboard/nav-user";
import { ResearchSwitcher } from "@/src/components/dashboard/research-switcher";
import { authClient } from "@/src/lib/auth/auth-client";
import { Project } from "@/src/types";

export function AppSidebar({ projects, ...props }: React.ComponentProps<typeof Sidebar> & { projects: Project[] }) {
  const session = authClient.useSession();
  const user = session.data?.user;

  return (
    <Sidebar collapsible="offcanvas" {...props}>
      <SidebarHeader>
        <ResearchSwitcher researches={projects} />
      </SidebarHeader>
      <SidebarContent>
        <NavMain />
      </SidebarContent>
      <SidebarFooter>
        {user && (
            <NavUser user={{
                name: user.name || "User",
                email: user.email || "",
                image: user.image || ""
            }} />
        )}
      </SidebarFooter>
    </Sidebar>
  );
}