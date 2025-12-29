"use client";

import * as React from "react";
import { type Organization, type InvitationWithDetails, type MemberRole } from "@/src/types";

interface OrgContextValue {
  organization: Organization | null;
  setOrganization: (organization: Organization | null) => void;
  userOrganizations: (Organization & { role: MemberRole })[];
  pendingInvitations: InvitationWithDetails[];
  role: MemberRole | null;
  isLoading: boolean;
}

const OrgContext = React.createContext<OrgContextValue | undefined>(undefined);

export function OrgProvider({
  children,
  organization: initialOrganization, // Rename to avoid conflict with state
  userOrganizations,
  pendingInvitations = [],
  role = null,
}: {
  children: React.ReactNode;
  organization: Organization | null;
  userOrganizations: (Organization & { role: MemberRole })[];
  pendingInvitations?: InvitationWithDetails[];
  role?: MemberRole | null;
}) {
  const [organization, setOrganization] = React.useState(initialOrganization);

  React.useEffect(() => {
    setOrganization(initialOrganization);
  }, [initialOrganization]);

  const value = React.useMemo(
    () => ({
      organization,
      setOrganization,
      userOrganizations,
      pendingInvitations,
      role,
      isLoading: false,
    }),
    [organization, setOrganization, userOrganizations, pendingInvitations, role]
  );

  return <OrgContext.Provider value={value}>{children}</OrgContext.Provider>;
}

export function useOrg() {
  const context = React.useContext(OrgContext);
  if (context === undefined) {
    throw new Error("useOrg must be used within an OrgProvider");
  }
  return context;
}
