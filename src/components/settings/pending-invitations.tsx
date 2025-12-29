"use client";

import { useState } from "react";
import { format } from "date-fns";
import { X, Loader2, Mail } from "lucide-react";
import { toast } from "sonner";

import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cancelInvitationAction } from "@/src/lib/actions/members";
import { type InvitationWithDetails, type Organization } from "@/src/types";

interface PendingInvitationsListProps {
  invitations: InvitationWithDetails[]; // Using any temporarily as InvitationWithDetails might need adjusting for specific fields
  organization: Organization;
}

export function PendingInvitationsList({ invitations, organization }: PendingInvitationsListProps) {
  const [isLoadingId, setIsLoadingId] = useState<string | null>(null);

  async function handleCancelInvitation(invitationId: string) {
    if (!confirm("Are you sure you want to cancel this invitation?")) return;

    setIsLoadingId(invitationId);
    try {
      const result = await cancelInvitationAction(organization.slug, invitationId);
      if (result.error) {
        toast.error("Failed to cancel invitation", { description: result.error });
      } else {
        toast.success("Invitation canceled");
      }
    } catch (error: unknown) {
      toast.error("An unexpected error occurred", {
        description: error instanceof Error ? error.message : "Unknown error",
      });
    } finally {
      setIsLoadingId(null);
    }
  }

  if (invitations.length === 0) {
    return (
      <div className="rounded-md border border-dashed p-8 text-center text-muted-foreground text-sm">
        No pending invitations.
      </div>
    );
  }

  return (
    <div className="rounded-md border">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Email</TableHead>
            <TableHead>Role</TableHead>
            <TableHead className="hidden md:table-cell">Invited By</TableHead>
            <TableHead className="hidden md:table-cell">Expires</TableHead>
            <TableHead className="w-[50px]"></TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {invitations.map((invite) => (
            <TableRow key={invite.id}>
              <TableCell>
                <div className="flex items-center gap-2">
                    <Mail className="h-4 w-4 text-muted-foreground" />
                    <span className="font-medium">{invite.email}</span>
                </div>
              </TableCell>
              <TableCell>
                <Badge variant="secondary" className="capitalize">
                  {invite.role}
                </Badge>
              </TableCell>
              <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                {invite.inviter?.name || "Unknown"}
              </TableCell>
              <TableCell className="hidden md:table-cell text-sm text-muted-foreground">
                {format(new Date(invite.expiresAt), "MMM d, yyyy")}
              </TableCell>
              <TableCell>
                 <Button 
                    variant="ghost" 
                    size="icon" 
                    onClick={() => handleCancelInvitation(invite.id)}
                    disabled={isLoadingId === invite.id}
                    className="h-8 w-8 text-muted-foreground hover:text-red-600"
                    title="Cancel Invitation"
                 >
                    {isLoadingId === invite.id ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                        <X className="h-4 w-4" />
                    )}
                 </Button>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
