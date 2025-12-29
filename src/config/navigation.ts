import {
  LayoutDashboard,
  Settings,
  Users,
  CreditCard,
  FileText,
  type LucideIcon,
} from "lucide-react";

export type NavItem = {
  title: string;
  href: string;
  icon: LucideIcon;
  description?: string;
  isActive?: boolean;
  disabled?: boolean;
};

const mainNavItems: NavItem[] = [
  {
    title: "Dashboard",
    href: "/[orgSlug]",
    icon: LayoutDashboard,
    description: "Overview of your organization",
  },
  {
    title: "Members",
    href: "/[orgSlug]/members",
    icon: Users,
    description: "Manage organization members",
  },
  {
    title: "Settings",
    href: "/[orgSlug]/settings",
    icon: Settings,
    description: "Organization settings",
  },
];

const settingsNavItems: NavItem[] = [
  {
    title: "General",
    href: "/[orgSlug]/settings",
    icon: Settings,
    description: "General settings",
  },
  {
    title: "Members",
    href: "/[orgSlug]/settings/members",
    icon: Users,
    description: "Manage members and invitations",
  },
  {
    title: "Billing",
    href: "/[orgSlug]/settings/billing",
    icon: CreditCard,
    description: "Billing and subscription",
  },
];

function replaceSlug(href: string, slug: string) {
  return href.replace("[orgSlug]", slug);
}

export function getMainNav(orgSlug: string): NavItem[] {
  return mainNavItems.map((item) => ({
    ...item,
    href: replaceSlug(item.href, orgSlug),
  }));
}

export function getSettingsNav(orgSlug: string): NavItem[] {
  return settingsNavItems.map((item) => ({
    ...item,
    href: replaceSlug(item.href, orgSlug),
  }));
}

