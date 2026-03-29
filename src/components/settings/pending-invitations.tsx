"use client";

import { useState } from "react";
import { format } from "date-fns";
import { X, Loader2, Mail, Copy, Check } from "lucide-react";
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
  invitations: InvitationWithDetails[];
  organization: Organization;
}

export function PendingInvitationsList({ invitations, organization }: PendingInvitationsListProps) {
  const [isLoadingId, setIsLoadingId] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const appUrl = typeof window !== "undefined"
    ? window.location.origin
    : process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";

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

  async function handleCopyLink(invitationId: string) {
    const url = `${appUrl}/invite/${invitationId}`;
    await navigator.clipboard.writeText(url);
    setCopiedId(invitationId);
    toast.success("Invite link copied to clipboard");
    setTimeout(() => setCopiedId(null), 2000);
  }

  async function handleCopyCode(code: string, invitationId: string) {
    await navigator.clipboard.writeText(code);
    setCopiedId(`code-${invitationId}`);
    toast.success("Invite code copied to clipboard");
    setTimeout(() => setCopiedId(null), 2000);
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
            <TableHead className="hidden lg:table-cell">Invite Code</TableHead>
            <TableHead className="w-[90px] text-right">Actions</TableHead>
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
              <TableCell className="hidden lg:table-cell">
                {invite.inviteCode ? (
                  <div className="flex items-center gap-1.5">
                    <code className="rounded bg-muted px-1.5 py-0.5 text-xs font-mono tracking-widest">
                      {invite.inviteCode}
                    </code>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-muted-foreground hover:text-foreground"
                      title="Copy invite code"
                      onClick={() => handleCopyCode(invite.inviteCode!, invite.id)}
                    >
                      {copiedId === `code-${invite.id}` ? (
                        <Check className="h-3 w-3 text-green-500" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                    </Button>
                  </div>
                ) : (
                  <span className="text-xs text-muted-foreground">—</span>
                )}
              </TableCell>
              <TableCell className="text-right">
                <div className="flex items-center justify-end gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    onClick={() => handleCopyLink(invite.id)}
                    className="h-8 w-8 text-muted-foreground hover:text-blue-500"
                    title="Copy invite link"
                  >
                    {copiedId === invite.id ? (
                      <Check className="h-4 w-4 text-green-500" />
                    ) : (
                      <Copy className="h-4 w-4" />
                    )}
                  </Button>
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
                </div>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
