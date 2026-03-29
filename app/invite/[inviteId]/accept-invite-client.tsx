"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { acceptInvitationAction } from "@/src/lib/actions/members";
import { IconBuilding, IconUser, IconShield } from "@tabler/icons-react";

interface AcceptInviteClientProps {
  inviteId: string;
  orgName: string;
  orgSlug: string;
  role: string;
  inviterName: string;
  invitedEmail: string;
  isLoggedIn: boolean;
  currentUserEmail: string | null;
  loginUrl: string;
  signupUrl: string;
}

export function AcceptInviteClient({
  inviteId,
  orgName,
  orgSlug,
  role,
  inviterName,
  invitedEmail,
  isLoggedIn,
  currentUserEmail,
  loginUrl,
  signupUrl,
}: AcceptInviteClientProps) {
  const router = useRouter();
  const [loading, setLoading] = React.useState(false);
  const emailMismatch = isLoggedIn && currentUserEmail?.toLowerCase() !== invitedEmail.toLowerCase();

  async function handleAccept() {
    setLoading(true);
    const result = await acceptInvitationAction(inviteId);
    setLoading(false);
    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success(`Welcome to ${orgName}!`);
      router.push(`/${orgSlug}`);
    }
  }

  const roleIcon = role === "owner" ? "👑" : role === "admin" ? "🛡️" : "👤";

  return (
    <div className="space-y-6">
      <div className="text-center space-y-1">
        <h2 className="text-xl font-semibold text-white">You're invited!</h2>
        <p className="text-sm text-muted-foreground">
          <strong className="text-white">{inviterName}</strong> has invited you to join
        </p>
      </div>

      {/* Org details */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-[var(--accent-blue)]/20 flex items-center justify-center text-[var(--accent-blue)]">
            <IconBuilding className="h-5 w-5" />
          </div>
          <div>
            <p className="font-semibold text-white">{orgName}</p>
            <p className="text-xs text-muted-foreground">Organization</p>
          </div>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>{roleIcon}</span>
          <span>
            You will join as a <strong className="text-white capitalize">{role}</strong>
          </span>
        </div>
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>📧</span>
          <span>Invite sent to <strong className="text-white">{invitedEmail}</strong></span>
        </div>
      </div>

      {emailMismatch && (
        <div className="rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-300">
          ⚠️ You are logged in as <strong>{currentUserEmail}</strong>, but this invitation was sent to <strong>{invitedEmail}</strong>.
          Please log in with the correct account to accept.
        </div>
      )}

      {!isLoggedIn ? (
        <div className="space-y-3">
          <p className="text-sm text-center text-muted-foreground">
            Sign in or create an account to accept this invitation
          </p>
          <Link
            href={loginUrl}
            className="block w-full text-center px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
          >
            Log in to accept
          </Link>
          <Link
            href={signupUrl}
            className="block w-full text-center px-4 py-2.5 border border-[var(--border)] hover:border-[var(--border-hover)] text-white text-sm font-medium rounded-lg transition-colors"
          >
            Create an account
          </Link>
        </div>
      ) : emailMismatch ? (
        <div className="space-y-2">
          <Link
            href={loginUrl}
            className="block w-full text-center px-4 py-2.5 border border-[var(--border)] hover:border-[var(--border-hover)] text-white text-sm font-medium rounded-lg transition-colors"
          >
            Switch account
          </Link>
        </div>
      ) : (
        <button
          onClick={handleAccept}
          disabled={loading}
          className="w-full px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:opacity-60 text-white text-sm font-medium rounded-lg transition-colors"
        >
          {loading ? "Joining..." : `Join ${orgName}`}
        </button>
      )}
    </div>
  );
}
