"use client";

import * as React from "react";
import Link from "next/link";
import {
  IconPlus,
  IconLoader2,
  IconArchive,
  IconArchiveOff,
  IconUsers,
  IconLock,
  IconArrowUpRight,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  createResearchAction,
  archiveResearchAction,
  reopenResearchAction,
} from "@/src/lib/actions/research";
import { TIER_LABELS as LICENCE_TIER_LABELS } from "@/src/lib/licence/types";

/**
 * The laboratory's researches.
 *
 * Two lists, because they answer different questions. "What are we working on"
 * is a daily question with a small answer; "what did we do in 2024" is an
 * occasional one with a large answer. Merging them buries the first under the
 * second as a laboratory accumulates history.
 */

interface ResearchSummary {
  id: string;
  name: string;
  description: string | null;
  color: string;
  archivedAt: Date | string | null;
  archiveNote: string | null;
  updatedAt: Date | string;
  lead: { id: string; name: string; image?: string | null } | null;
  memberCount: number;
  myRole: "lead" | "contributor" | "viewer" | null;
}

interface Capacity {
  limit: number | null;
  active: number;
  remaining: number | null;
  atLimit: boolean;
  tier: "free" | "pro" | "max";
}

/** Re-exported rather than restated — see src/lib/licence/types.ts. */
const TIER_LABELS: Record<string, string> = LICENCE_TIER_LABELS;

function relativeTime(value: Date | string | null): string {
  if (!value) return "";
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(value).toLocaleDateString();
}

function ResearchCard({
  orgSlug,
  research,
  onChanged,
  canManage,
}: {
  orgSlug: string;
  research: ResearchSummary;
  onChanged: () => void;
  canManage: boolean;
}) {
  const [busy, setBusy] = React.useState(false);
  const archived = research.archivedAt !== null;

  const handleArchive = async () => {
    setBusy(true);
    try {
      const res = await archiveResearchAction(orgSlug, research.id);
      if (!res.success) toast.error(res.error);
      else {
        toast.success(`"${research.name}" archived. Its records stay readable.`);
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleReopen = async () => {
    setBusy(true);
    try {
      const res = await reopenResearchAction(orgSlug, research.id);
      if (!res.success) toast.error(res.error);
      else {
        toast.success(`"${research.name}" reopened.`);
        onChanged();
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="shadow-none border-border hover:border-[var(--border-hover)] transition-colors">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start gap-3">
          <span
            className="h-2.5 w-2.5 rounded-full mt-1.5 shrink-0"
            style={{ backgroundColor: research.color }}
            aria-hidden
          />
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2 flex-wrap">
              <Link
                href={`/${orgSlug}/research/${research.id}`}
                className="text-sm font-semibold hover:underline truncate"
              >
                {research.name}
              </Link>
              {archived && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 gap-1">
                  <IconLock className="h-3 w-3" />
                  Archived
                </Badge>
              )}
              {research.myRole === "lead" && (
                <Badge variant="secondary" className="text-[10px] px-1.5 py-0">
                  You lead
                </Badge>
              )}
            </div>
            {research.description && (
              <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                {research.description}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-3 min-w-0">
            <span className="inline-flex items-center gap-1">
              <IconUsers className="h-3 w-3" />
              {research.memberCount}
            </span>
            {research.lead && <span className="truncate">Led by {research.lead.name}</span>}
            <span className="shrink-0">· {relativeTime(research.updatedAt)}</span>
          </span>

          {canManage && (
            <Button
              variant="ghost"
              size="sm"
              onClick={archived ? handleReopen : handleArchive}
              disabled={busy}
              className="h-7 text-xs shrink-0"
            >
              {busy ? (
                <IconLoader2 className="h-3.5 w-3.5 animate-spin" />
              ) : archived ? (
                <>
                  <IconArchiveOff className="h-3.5 w-3.5 mr-1" />
                  Reopen
                </>
              ) : (
                <>
                  <IconArchive className="h-3.5 w-3.5 mr-1" />
                  Archive
                </>
              )}
            </Button>
          )}
        </div>

        {archived && research.archiveNote && (
          <p className="text-xs text-muted-foreground border-l-2 border-border pl-3">
            {research.archiveNote}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function ResearchListView({
  orgSlug,
  active,
  archived,
  capacity,
  isLabAdmin,
  isResearchOnly = false,
}: {
  orgSlug: string;
  active: ResearchSummary[];
  archived: ResearchSummary[];
  /** Null for somebody who is here on named studies — the plan is not theirs. */
  capacity: Capacity | null;
  isLabAdmin: boolean;
  isResearchOnly?: boolean;
}) {
  const [showCreate, setShowCreate] = React.useState(false);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [leadEmail, setLeadEmail] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [showArchived, setShowArchived] = React.useState(false);

  const refresh = () => window.location.reload();

  const atLimit = capacity?.atLimit ?? false;

  const handleCreate = async () => {
    setSaving(true);
    try {
      const res = await createResearchAction(orgSlug, {
        name,
        description,
        leadEmail: leadEmail.trim() || undefined,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(
        res.invitedLead
          ? `"${name}" opened. ${res.invitedLead} has been invited to lead it.`
          : `"${name}" opened.`,
      );
      setShowCreate(false);
      setName("");
      setDescription("");
      setLeadEmail("");
      refresh();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5 animate-fade-up">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">
            {isResearchOnly ? "Your research" : "Researches"}
          </h1>
          <p className="text-sm text-muted-foreground">
            {isResearchOnly
              ? "The research you have been invited to. Each one has its own records, separate from the rest of the laboratory."
              : "Each research has its own people and its own records. Archive one when the work is done — its records stay readable, and the slot is freed."}
          </p>
        </div>

        {isLabAdmin && (
          <Button size="sm" onClick={() => setShowCreate(true)} disabled={atLimit}>
            <IconPlus className="h-4 w-4 mr-1" />
            New research
          </Button>
        )}
      </div>

      {/* Capacity — shown only when it is close to mattering. */}
      {capacity !== null && capacity.limit !== null && (capacity.atLimit || capacity.remaining! <= 2) && (
        <div
          className={`rounded-md border px-4 py-3 ${
            capacity.atLimit
              ? "border-[var(--accent-amber)] bg-[var(--accent-amber)]/5"
              : "border-border bg-muted/30"
          }`}
        >
          <p className="text-sm">
            {capacity.atLimit ? (
              <>
                <span className="font-medium">
                  All {capacity.limit} research{capacity.limit === 1 ? "" : "es"} on the{" "}
                  {TIER_LABELS[capacity.tier]} plan are open.
                </span>{" "}
                Archive one that has finished to free a slot — archiving is unlimited and nothing
                becomes harder to read — or move to a larger plan.
              </>
            ) : (
              <>
                {capacity.active} of {capacity.limit} researches open on the{" "}
                {TIER_LABELS[capacity.tier]} plan.
              </>
            )}
          </p>
          {capacity.atLimit && isLabAdmin && (
            <Link
              href={`/${orgSlug}/settings/billing`}
              className="text-xs text-[var(--accent-blue)] hover:underline inline-flex items-center gap-1 mt-1"
            >
              Compare plans
              <IconArrowUpRight className="h-3 w-3" />
            </Link>
          )}
        </div>
      )}

      {/* Active */}
      {active.length === 0 ? (
        <div className="text-center py-16 space-y-3">
          <p className="text-sm font-medium">
            {isResearchOnly ? "Nothing open for you yet" : "No open researches"}
          </p>
          <p className="text-xs text-muted-foreground max-w-md mx-auto">
            {isResearchOnly
              ? "You will see a research here once its lead adds you to one. Nothing else in this laboratory is visible to you."
              : "A research is a body of work with its own team — a study, a surveillance programme, a validation exercise."}
          </p>
          {isLabAdmin && !atLimit && (
            <Button size="sm" onClick={() => setShowCreate(true)}>
              <IconPlus className="h-4 w-4 mr-1" />
              New research
            </Button>
          )}
        </div>
      ) : (
        <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {active.map((r) => (
            <ResearchCard
              key={r.id}
              orgSlug={orgSlug}
              research={r}
              onChanged={refresh}
              canManage={isLabAdmin || r.myRole === "lead"}
            />
          ))}
        </div>
      )}

      {/* Archived */}
      {archived.length > 0 && (
        <section className="space-y-3">
          <button
            type="button"
            onClick={() => setShowArchived((v) => !v)}
            className="text-sm font-semibold text-muted-foreground hover:text-foreground inline-flex items-center gap-2"
          >
            <IconArchive className="h-4 w-4" />
            Archived ({archived.length})
            <span className="text-xs font-normal">{showArchived ? "hide" : "show"}</span>
          </button>

          {showArchived && (
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {archived.map((r) => (
                <ResearchCard
                  key={r.id}
                  orgSlug={orgSlug}
                  research={r}
                  onChanged={refresh}
                  canManage={isLabAdmin || r.myRole === "lead"}
                />
              ))}
            </div>
          )}
        </section>
      )}

      <Dialog open={showCreate} onOpenChange={setShowCreate}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>New research</DialogTitle>
            <DialogDescription>
              Name who will lead it. They get full run of this research — its people, its records,
              and closing it when the work is done — and nothing else in the laboratory.
            </DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="space-y-2">
              <Label htmlFor="r-name">Name</Label>
              <Input
                id="r-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Malaria Vector Study 2026"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="r-desc">What is it? (optional)</Label>
              <Textarea
                id="r-desc"
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                rows={3}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="r-lead">Invite a lead (optional)</Label>
              <Input
                id="r-lead"
                type="email"
                value={leadEmail}
                onChange={(e) => setLeadEmail(e.target.value)}
                placeholder="name@institution.org"
              />
              <p className="text-xs text-muted-foreground">
                They do not need to be in this laboratory. Accepting the invitation gets them this
                research and nothing more — not the stock room, not the audit trail, not the other
                studies. Leave it blank and you hold the research yourself until you hand it over.
              </p>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setShowCreate(false)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={handleCreate} disabled={saving || !name.trim()}>
              {saving ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                  Opening...
                </>
              ) : (
                "Open research"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
