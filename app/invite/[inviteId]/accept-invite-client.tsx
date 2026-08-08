"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { acceptInvitationAction } from "@/src/lib/actions/members";
import { IconBuilding, IconFlask, IconUser, IconShield } from "@tabler/icons-react";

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
  /**
   * Set when the invitation is into one research rather than the laboratory.
   *
   * The two are very different propositions and this page is the only place the
   * recipient sees before deciding. Somebody who accepts expecting to join an
   * institution and finds a single study will assume the software is broken;
   * somebody who accepts expecting a single study and finds they can read the
   * institution has been handed something nobody meant to give them.
   */
  researchName?: string | null;
  researchId?: string | null;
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
  researchName = null,
  researchId = null,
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
      toast.success(researchName ? `You're on ${researchName}.` : `Welcome to ${orgName}!`);
      // Straight into the work rather than to a dashboard they may not be able
      // to see. For a research invitation that landing page is the study itself.
      router.push(researchId ? `/${orgSlug}/projects/${researchId}` : `/${orgSlug}`);
    }
  }

  const roleIcon =
    role === "owner" ? "👑" : role === "admin" ? "🛡️" : role === "lead" ? "🔬" : "👤";

  return (
    <div className="space-y-6">
      <div className="text-center space-y-1">
        <h2 className="text-xl font-semibold text-white">You're invited!</h2>
        <p className="text-sm text-muted-foreground">
          <strong className="text-white">{inviterName}</strong> has invited you to{" "}
          {researchName ? "work on" : "join"}
        </p>
      </div>

      {/* What is being offered */}
      <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-4 space-y-3">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-[var(--accent-blue)]/20 flex items-center justify-center text-[var(--accent-blue)]">
            {researchName ? <IconFlask className="h-5 w-5" /> : <IconBuilding className="h-5 w-5" />}
          </div>
          <div>
            <p className="font-semibold text-white">{researchName ?? orgName}</p>
            <p className="text-xs text-muted-foreground">
              {researchName ? `A research at ${orgName}` : "Organization"}
            </p>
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

      {researchName && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-3">
          <p className="text-xs text-muted-foreground leading-relaxed">
            This gives you access to{" "}
            <strong className="text-white">{researchName}</strong> only — its notebooks, samples and
            protocol runs. The rest of {orgName}&apos;s records stay private to its staff.
          </p>
        </div>
      )}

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
          {loading ? "Joining..." : researchName ? `Join ${researchName}` : `Join ${orgName}`}
        </button>
      )}
    </div>
  );
}
