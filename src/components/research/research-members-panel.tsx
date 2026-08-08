"use client";

import * as React from "react";
import {
  IconUserPlus,
  IconLoader2,
  IconTrash,
  IconCrown,
  IconPencil,
  IconEye,
  IconLock,
  IconMail,
  IconMailForward,
  IconX,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import {
  addResearchMemberAction,
  updateResearchMemberRoleAction,
  removeResearchMemberAction,
  inviteToResearchAction,
  cancelResearchInvitationAction,
} from "@/src/lib/actions/research";

type ResearchRole = "lead" | "contributor" | "viewer";

interface Member {
  id: string;
  userId: string;
  role: ResearchRole;
  name: string;
  email: string;
  image: string | null;
}

interface Candidate {
  userId: string;
  name: string;
  email: string;
  image: string | null;
}

interface PendingInvite {
  id: string;
  email: string;
  role: ResearchRole;
  invitedBy: string;
  expiresAt: Date | string;
}

const ROLE_META: Record<ResearchRole, { label: string; icon: typeof IconCrown; blurb: string }> = {
  lead: {
    label: "Lead",
    icon: IconCrown,
    blurb: "Accountable for the research. Manages who is on it and closes it when it is done.",
  },
  contributor: {
    label: "Contributor",
    icon: IconPencil,
    blurb: "Records work — notebooks, samples, protocol runs.",
  },
  viewer: {
    label: "Viewer",
    icon: IconEye,
    blurb: "Reads the research. Signs nothing and records nothing.",
  },
};

function initials(name: string): string {
  return name
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}

export function ResearchMembersPanel({
  orgSlug,
  researchId,
  researchName,
  members,
  available,
  pending,
  canManage,
  canAppointLead,
  isArchived,
}: {
  orgSlug: string;
  researchId: string;
  researchName: string;
  members: Member[];
  available: Candidate[];
  pending: PendingInvite[];
  canManage: boolean;
  canAppointLead: boolean;
  isArchived: boolean;
}) {
  const [busyUser, setBusyUser] = React.useState<string | null>(null);
  const [showAdd, setShowAdd] = React.useState(false);
  const [pickedUser, setPickedUser] = React.useState<string>("");
  const [pickedRole, setPickedRole] = React.useState<ResearchRole>("contributor");
  const [adding, setAdding] = React.useState(false);

  const [showInvite, setShowInvite] = React.useState(false);
  const [inviteEmail, setInviteEmail] = React.useState("");
  const [inviteRole, setInviteRole] = React.useState<ResearchRole>("contributor");
  const [inviting, setInviting] = React.useState(false);
  const [busyInvite, setBusyInvite] = React.useState<string | null>(null);

  const refresh = () => window.location.reload();

  // A lead may bring people in, but making somebody co-accountable for the
  // study is the laboratory's call, so the option is simply absent for them.
  const assignableRoles = (Object.keys(ROLE_META) as ResearchRole[]).filter(
    (r) => r !== "lead" || canAppointLead,
  );

  const handleAdd = async () => {
    if (!pickedUser) return;
    setAdding(true);
    try {
      const res = await addResearchMemberAction(orgSlug, researchId, pickedUser, pickedRole);
      if (!res.success) toast.error(res.error);
      else {
        toast.success("Added to this research.");
        setShowAdd(false);
        setPickedUser("");
        refresh();
      }
    } finally {
      setAdding(false);
    }
  };

  const handleInvite = async () => {
    const email = inviteEmail.trim();
    if (!email) return;
    setInviting(true);
    try {
      const res = await inviteToResearchAction(orgSlug, researchId, { email, role: inviteRole });
      if (!res.success) toast.error(res.error);
      else {
        toast.success(`Invitation sent to ${email}.`);
        setShowInvite(false);
        setInviteEmail("");
        refresh();
      }
    } finally {
      setInviting(false);
    }
  };

  const handleCancelInvite = async (invitationId: string) => {
    setBusyInvite(invitationId);
    try {
      const res = await cancelResearchInvitationAction(orgSlug, researchId, invitationId);
      if (!res.success) toast.error(res.error);
      else {
        toast.success("Invitation withdrawn.");
        refresh();
      }
    } finally {
      setBusyInvite(null);
    }
  };

  const handleRole = async (userId: string, role: ResearchRole) => {
    setBusyUser(userId);
    try {
      const res = await updateResearchMemberRoleAction(orgSlug, researchId, userId, role);
      if (!res.success) toast.error(res.error);
      else refresh();
    } finally {
      setBusyUser(null);
    }
  };

  const handleRemove = async (userId: string) => {
    setBusyUser(userId);
    try {
      const res = await removeResearchMemberAction(orgSlug, researchId, userId);
      if (!res.success) toast.error(res.error);
      else {
        toast.success("Removed from this research.");
        refresh();
      }
    } finally {
      setBusyUser(null);
    }
  };

  return (
    <Card className="shadow-none border-border">
      <CardContent className="p-4 space-y-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h2 className="text-sm font-semibold">Who is on this research</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Belonging to the laboratory is not the same as belonging to this study. Only these
              people can reach its records.
            </p>
          </div>
          {canManage && !isArchived && (
            <div className="flex items-center gap-2 shrink-0">
              {available.length > 0 && (
                <Button size="sm" variant="outline" onClick={() => setShowAdd(true)}>
                  <IconUserPlus className="h-4 w-4 mr-1" />
                  Add
                </Button>
              )}
              <Button size="sm" onClick={() => setShowInvite(true)}>
                <IconMailForward className="h-4 w-4 mr-1" />
                Invite
              </Button>
            </div>
          )}
        </div>

        {isArchived && (
          <div className="rounded-md border border-border bg-muted/30 px-3 py-2 flex items-start gap-2">
            <IconLock className="h-3.5 w-3.5 mt-0.5 shrink-0 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">
              This research is archived. Its membership is frozen along with its records — reopen it
              to make changes.
            </p>
          </div>
        )}

        <div className="space-y-1">
          {members.map((m) => {
            const meta = ROLE_META[m.role];
            const Icon = meta.icon;
            const busy = busyUser === m.userId;

            return (
              <div
                key={m.id}
                className="flex items-center gap-3 py-2 border-b border-border last:border-0"
              >
                <div className="h-8 w-8 rounded-full bg-muted flex items-center justify-center text-xs font-medium shrink-0">
                  {m.image ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={m.image} alt="" className="h-8 w-8 rounded-full object-cover" />
                  ) : (
                    initials(m.name)
                  )}
                </div>

                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">{m.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{m.email}</p>
                </div>

                {canManage && !isArchived ? (
                  <div className="flex items-center gap-1 shrink-0">
                    <Select
                      value={m.role}
                      onValueChange={(v) => handleRole(m.userId, v as ResearchRole)}
                      disabled={busy}
                    >
                      <SelectTrigger className="h-8 w-[130px] text-xs">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {(Object.keys(ROLE_META) as ResearchRole[]).map((role) => (
                          <SelectItem key={role} value={role} className="text-xs">
                            {ROLE_META[role].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleRemove(m.userId)}
                      disabled={busy}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-[var(--accent-red)]"
                    >
                      {busy ? (
                        <IconLoader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <IconTrash className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  </div>
                ) : (
                  <Badge variant="outline" className="text-[10px] px-1.5 py-0 gap-1 shrink-0">
                    <Icon className="h-3 w-3" />
                    {meta.label}
                  </Badge>
                )}
              </div>
            );
          })}
        </div>

        {/* Invited, not yet answered. Sits with the membership because to the
            person running the study it is the same question — who is coming —
            and an invitation that disappears until accepted just gets sent
            twice. */}
        {pending.length > 0 && (
          <div className="space-y-1 pt-1">
            <h3 className="text-xs font-medium text-muted-foreground">Waiting to accept</h3>
            {pending.map((p) => {
              const busy = busyInvite === p.id;
              return (
                <div
                  key={p.id}
                  className="flex items-center gap-3 py-2 border-b border-border last:border-0"
                >
                  <div className="h-8 w-8 rounded-full bg-muted/50 border border-dashed border-border flex items-center justify-center shrink-0">
                    <IconMail className="h-3.5 w-3.5 text-muted-foreground" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm truncate">{p.email}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      Invited by {p.invitedBy} as {ROLE_META[p.role].label.toLowerCase()}
                    </p>
                  </div>
                  {canManage && !isArchived && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => handleCancelInvite(p.id)}
                      disabled={busy}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-[var(--accent-red)] shrink-0"
                      aria-label={`Withdraw the invitation to ${p.email}`}
                    >
                      {busy ? (
                        <IconLoader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <IconX className="h-3.5 w-3.5" />
                      )}
                    </Button>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <div className="space-y-1 pt-1">
          {(Object.keys(ROLE_META) as ResearchRole[]).map((role) => (
            <p key={role} className="text-[11px] text-muted-foreground">
              <span className="text-foreground">{ROLE_META[role].label}</span> —{" "}
              {ROLE_META[role].blurb}
            </p>
          ))}
        </div>
      </CardContent>

      <Dialog open={showAdd} onOpenChange={setShowAdd}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Add to {researchName}</DialogTitle>
            <DialogDescription>
              People who are already in this laboratory. To bring in somebody from outside it, use
              Invite instead.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            {available.length === 0 ? (
              <p className="text-sm text-muted-foreground">
                Everyone in this laboratory is already on this research.
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  <label className="text-sm font-medium">Person</label>
                  <Select value={pickedUser} onValueChange={setPickedUser}>
                    <SelectTrigger>
                      <SelectValue placeholder="Choose someone" />
                    </SelectTrigger>
                    <SelectContent>
                      {available.map((c) => (
                        <SelectItem key={c.userId} value={c.userId}>
                          {c.name} — {c.email}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>

                <div className="space-y-2">
                  <label className="text-sm font-medium">Role</label>
                  <Select
                    value={pickedRole}
                    onValueChange={(v) => setPickedRole(v as ResearchRole)}
                  >
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {assignableRoles.map((role) => (
                        <SelectItem key={role} value={role}>
                          {ROLE_META[role].label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  <p className="text-xs text-muted-foreground">{ROLE_META[pickedRole].blurb}</p>
                </div>
              </>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowAdd(false)} disabled={adding}>
              Cancel
            </Button>
            <Button onClick={handleAdd} disabled={adding || !pickedUser}>
              {adding ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                  Adding...
                </>
              ) : (
                "Add"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={showInvite} onOpenChange={setShowInvite}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Invite to {researchName}</DialogTitle>
            <DialogDescription>
              They do not need to be in this laboratory yet. Accepting gets them this research and
              nothing else.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <label htmlFor="invite-email" className="text-sm font-medium">
                Email
              </label>
              <Input
                id="invite-email"
                type="email"
                value={inviteEmail}
                onChange={(e) => setInviteEmail(e.target.value)}
                placeholder="name@institution.org"
                onKeyDown={(e) => {
                  if (e.key === "Enter" && inviteEmail.trim() && !inviting) handleInvite();
                }}
              />
            </div>

            <div className="space-y-2">
              <label className="text-sm font-medium">Role</label>
              <Select value={inviteRole} onValueChange={(v) => setInviteRole(v as ResearchRole)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {assignableRoles.map((role) => (
                    <SelectItem key={role} value={role}>
                      {ROLE_META[role].label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">{ROLE_META[inviteRole].blurb}</p>
            </div>

            {/* Said plainly, because the person sending it is vouching for
                somebody and should know exactly what they are handing over. */}
            <div className="rounded-md border border-border bg-muted/30 px-3 py-2">
              <p className="text-xs text-muted-foreground">
                This is access to <span className="text-foreground">{researchName}</span> only. They
                will not see the laboratory&apos;s other research, its stock room, its equipment,
                its audit trail or its settings.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowInvite(false)} disabled={inviting}>
              Cancel
            </Button>
            <Button onClick={handleInvite} disabled={inviting || !inviteEmail.trim()}>
              {inviting ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                  Sending...
                </>
              ) : (
                "Send invitation"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
