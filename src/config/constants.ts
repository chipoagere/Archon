import { MemberRole } from "../types";

export const PAGINATION = {
  DEFAULT_PAGE_SIZE: 10,
  MAX_PAGE_SIZE: 100,
} as const;

export const DATE_FORMATS = {
  DISPLAY: "MMM dd, yyyy",
  API: "yyyy-MM-dd",
  FULL: "MMM dd, yyyy HH:mm",
} as const;

export const ROLES: Record<
  MemberRole,
  {
    label: string;
    description: string;
    priority: number; // Lower number = higher priority
    permissions: string[];
  }
> = {
  owner: {
    label: "Owner",
    description: "Full access to all resources and settings.",
    priority: 1,
    permissions: ["*"],
  },
  admin: {
    label: "Admin",
    description:
      "Can manage members and settings, but cannot delete the organization.",
    priority: 2,
    permissions: [
      "org:read",
      "org:update",
      "member:read",
      "member:create",
      "member:update",
      "member:delete",
      "invite:read",
      "invite:create",
      "invite:delete",
    ],
  },
  member: {
    label: "Member",
    description: "Can view resources and perform basic actions.",
    priority: 3,
    permissions: ["org:read", "member:read"],
  },
  collaborator: {
    label: "Research collaborator",
    description:
      "Here for named researches only. Sees the studies they are on and nothing else in the laboratory.",
    priority: 4,
    permissions: ["research:read"],
  },
};

export const DEFAULT_REDIRECT = "/dashboard";
export const LOGIN_REDIRECT = "/select-org";

