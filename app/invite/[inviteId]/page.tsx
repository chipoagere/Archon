import { getInvitationByToken } from "@/src/lib/db/queries/invitations";
import { getSession } from "@/src/lib/auth/get-session";
import { AcceptInviteClient } from "./accept-invite-client";
import { GalleryVerticalEnd } from "lucide-react";
import Link from "next/link";
import { siteConfig } from "@/src/config/site";
import type { Metadata } from "next";

export const metadata: Metadata = { title: "Accept Invitation — Archon" };

export default async function InvitePage({
  params,
}: {
  params: Promise<{ inviteId: string }>;
}) {
  const { inviteId } = await params;
  const [session, invite] = await Promise.all([
    getSession(),
    getInvitationByToken(inviteId),
  ]);

  const isExpired = invite ? new Date() > invite.expiresAt : false;
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000";
  const loginUrl = `/login?callbackURL=${encodeURIComponent(`/invite/${inviteId}`)}`;
  const signupUrl = `/signup?callbackURL=${encodeURIComponent(`/invite/${inviteId}`)}&email=${encodeURIComponent(invite?.email ?? "")}`;

  return (
    <div className="min-h-screen bg-[var(--background)] flex flex-col items-center justify-center p-6">
      <div className="w-full max-w-md space-y-6 animate-fade-up">
        {/* Logo */}
        <div className="flex flex-col items-center gap-2 text-center">
          <Link href="/" className="flex items-center gap-2 font-semibold text-white">
            <div className="bg-primary text-primary-foreground flex size-8 items-center justify-center rounded-lg">
              <GalleryVerticalEnd className="size-5" />
            </div>
            <span className="text-lg">{siteConfig.name}</span>
          </Link>
        </div>

        {/* Card */}
        <div className="rounded-xl border border-[var(--border)] bg-[var(--surface-1)] p-8 shadow-lg">
          {!invite ? (
            <NotFoundState />
          ) : isExpired ? (
            <ExpiredState email={invite.email} orgName={invite.organization.name} />
          ) : invite.status === "accepted" ? (
            <AlreadyAcceptedState orgSlug={invite.organization.slug} orgName={invite.organization.name} />
          ) : (
            <AcceptInviteClient
              inviteId={inviteId}
              orgName={invite.organization.name}
              orgSlug={invite.organization.slug}
              researchName={invite.research?.name ?? null}
              researchId={invite.research?.id ?? null}
              // For a research invitation the role that means something to the
              // recipient is the one they will hold on the study, not the
              // `collaborator` standing it grants them in the laboratory.
              role={invite.researchRole ?? invite.role ?? "member"}
              inviterName={invite.inviter?.name ?? "A team member"}
              invitedEmail={invite.email}
              isLoggedIn={!!session}
              currentUserEmail={session?.user.email ?? null}
              loginUrl={loginUrl}
              signupUrl={signupUrl}
            />
          )}
        </div>
      </div>
    </div>
  );
}

function NotFoundState() {
  return (
    <div className="text-center space-y-4">
      <div className="text-4xl">🔍</div>
      <h2 className="text-xl font-semibold text-white">Invitation not found</h2>
      <p className="text-sm text-muted-foreground">
        This invitation link is invalid or has already been used.
      </p>
      <Link
        href="/login"
        className="inline-block mt-2 text-sm text-blue-400 hover:underline"
      >
        Go to login
      </Link>
    </div>
  );
}

function ExpiredState({ email, orgName }: { email: string; orgName: string }) {
  return (
    <div className="text-center space-y-4">
      <div className="text-4xl">⏰</div>
      <h2 className="text-xl font-semibold text-white">Invitation expired</h2>
      <p className="text-sm text-muted-foreground">
        The invitation to <strong>{orgName}</strong> for <strong>{email}</strong> has expired. Ask an admin to send a new one.
      </p>
      <Link
        href="/login"
        className="inline-block mt-2 text-sm text-blue-400 hover:underline"
      >
        Go to login
      </Link>
    </div>
  );
}

function AlreadyAcceptedState({ orgSlug, orgName }: { orgSlug: string; orgName: string }) {
  return (
    <div className="text-center space-y-4">
      <div className="text-4xl">✅</div>
      <h2 className="text-xl font-semibold text-white">Already a member</h2>
      <p className="text-sm text-muted-foreground">
        You have already joined <strong>{orgName}</strong>.
      </p>
      <Link
        href={`/${orgSlug}`}
        className="inline-block mt-2 px-6 py-2 bg-blue-600 hover:bg-blue-700 text-white text-sm font-medium rounded-lg transition-colors"
      >
        Go to dashboard
      </Link>
    </div>
  );
}
