import { notFound } from "next/navigation";
import { Separator } from "@/components/ui/separator";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getMembersByOrg } from "@/src/lib/db/queries/members";
import { getInvitationsByOrg } from "@/src/lib/db/queries/invitations";
import { MembersTable } from "@/src/components/settings/members-table";
import { InviteMemberDialog } from "@/src/components/settings/invite-member-dialog";
import { PendingInvitationsList } from "@/src/components/settings/pending-invitations";
import { guardLabWide } from "@/src/lib/auth/page-guard";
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

  // Verifies membership of this organization rather than relying on the layout.
  const ctx = await guardLabWide(orgSlug);

  const organization = await getOrganizationBySlug(orgSlug);
  if (!organization) {
    notFound();
  }

  const members = await getMembersByOrg(organization.id);
  const invitations = await getInvitationsByOrg(organization.id);

  // Filter pending invitations
  const pendingInvitations = invitations.filter(inv => inv.status === "pending");

  // Role comes from the verified access context rather than being re-derived
  // from the member list, so this page and the server actions agree on it.
  const canManage = ctx.role === "owner" || ctx.role === "admin";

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
            currentUserId={ctx.userId} 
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
