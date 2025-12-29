import { notFound } from "next/navigation";
import { Separator } from "@/components/ui/separator";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getMembersByOrg } from "@/src/lib/db/queries/members";
import { getInvitationsByOrg } from "@/src/lib/db/queries/invitations";
import { MembersTable } from "@/src/components/settings/members-table";
import { InviteMemberDialog } from "@/src/components/settings/invite-member-dialog";
import { PendingInvitationsList } from "@/src/components/settings/pending-invitations";
import { getSession } from "@/src/lib/auth/get-session";
import { Metadata } from "next";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}): Promise<Metadata> {
  const { orgSlug } = await params;
  const organization = await getOrganizationBySlug(orgSlug);

  return {
    title: organization ? `Members - ${organization.name}` : "Members",
    description: "Manage organization members and invitations.",
  };
}

export default async function MembersPage({
  params,
}: {
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  const session = await getSession();

  if (!session) {
      // Should be handled by layout, but for safety
      return null;
  }

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) {
    notFound();
  }

  const members = await getMembersByOrg(organization.id);
  const invitations = await getInvitationsByOrg(organization.id);

  // Filter pending invitations
  const pendingInvitations = invitations.filter(inv => inv.status === "pending");

  // Check permissions
  // In a real app, use a proper permission check function
  // For now, check if current user is owner or admin in the members list
  const currentMember = members.find(m => m.userId === session.user.id);
  const canManage = currentMember?.role === "owner" || currentMember?.role === "admin";

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium">Members</h3>
          <p className="text-sm text-muted-foreground">
            Manage who has access to this organization.
          </p>
        </div>
        {canManage && (
            <InviteMemberDialog organization={organization} />
        )}
      </div>
      <Separator />
      
      <div className="space-y-4">
        <h4 className="text-sm font-medium text-muted-foreground">Active Members</h4>
        <MembersTable 
            members={members} 
            organization={organization} 
            currentUserId={session.user.id} 
        />
      </div>

      {pendingInvitations.length > 0 && (
        <div className="space-y-4 mt-8">
            <h4 className="text-sm font-medium text-muted-foreground">Pending Invitations</h4>
            <PendingInvitationsList 
                invitations={pendingInvitations} 
                organization={organization}
            />
        </div>
      )}
    </div>
  );
}
