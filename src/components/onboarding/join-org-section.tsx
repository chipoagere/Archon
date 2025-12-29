"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Loader2, Mail } from "lucide-react";

import { Button } from "@/components/ui/button";
import {
  acceptInvitationAction,
  declineInvitationAction,
} from "@/src/actions/onboarding";
import { InvitationWithDetails } from "@/src/types";

interface JoinOrgSectionProps {
  invitations: InvitationWithDetails[];
}

export function JoinOrgSection({ invitations }: JoinOrgSectionProps) {
  const router = useRouter();
  const [processingId, setProcessingId] = useState<string | null>(null);

  if (!invitations || invitations.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center p-6 text-center border rounded-lg border-dashed bg-muted/50">
        <div className="rounded-full bg-muted p-3 mb-3">
          <Mail className="h-6 w-6 text-muted-foreground" />
        </div>
        <h3 className="font-medium text-sm">No pending invitations</h3>
        <p className="text-xs text-muted-foreground mt-1">
          Ask your team admin to invite you to their organization.
        </p>
      </div>
    );
  }

  async function handleAccept(invitationId: string) {
    setProcessingId(invitationId);
    try {
      const result = await acceptInvitationAction(invitationId);
      if (result.success) {
        toast.success("Invitation accepted");
        router.refresh();
        // Optionally check where to redirect?
        // The layout/page might handle redirect if user now has an org.
      } else {
        toast.error("Failed to accept", { description: result.error });
      }
    } catch (error) {
      toast.error("Unexpected error");
    } finally {
      setProcessingId(null);
    }
  }

  async function handleDecline(invitationId: string) {
    setProcessingId(invitationId);
    try {
      const result = await declineInvitationAction(invitationId);
      if (result.success) {
        toast.success("Invitation declined");
        router.refresh();
      } else {
        toast.error("Failed to decline", { description: result.error });
      }
    } catch (error) {
      toast.error("Unexpected error");
    } finally {
      setProcessingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <h3 className="font-medium text-sm">Pending Invitations</h3>
      <div className="grid gap-3">
        {invitations.map((invite) => (
          <div
            key={invite.id}
            className="flex flex-col gap-4 p-4 border rounded-lg bg-card shadow-sm"
          >
            <div className="grid gap-1">
              <div className="font-medium">{invite.organization.name}</div>
              <div className="text-xs text-muted-foreground">
                Invited by{" "}
                {invite.inviter?.name || invite.inviter?.email || "Unknown"} as{" "}
                <span className="font-medium text-foreground">
                  {invite.role}
                </span>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="destructive"
                onClick={() => handleDecline(invite.id)}
                disabled={!!processingId}
              >
                {processingId === invite.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  "Decline"
                )}
              </Button>
              <Button
                size="sm"
                className="h-8 px-3"
                onClick={() => handleAccept(invite.id)}
                disabled={!!processingId}
              >
                {processingId === invite.id ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  "Accept"
                )}
              </Button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
