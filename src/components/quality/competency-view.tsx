"use client";

import * as React from "react";
import {
  IconPlus,
  IconCircleCheck,
  IconAlertTriangle,
  IconLoader2,
  IconSchool,
  IconMinus,
  IconClock,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { cn } from "@/src/lib/utils";
import {
  createCompetencyAction,
  setCompetencyRecordAction,
} from "@/src/lib/actions/competency";

interface CompetencyRow {
  id: string;
  name: string;
  description: string | null;
  category: string | null;
  revalidationMonths: number | null;
}

interface MemberRow {
  userId: string;
  name: string;
  email: string;
  role: string | null;
}

interface RecordRow {
  competencyId: string;
  userId: string;
  status: string;
  effectiveStatus: string;
  expiringSoon: boolean;
  assessedAt: Date | null;
  assessmentNotes: string | null;
  validUntil: Date | null;
  trainingCompletedAt: Date | null;
}

interface Props {
  orgSlug: string;
  competencies: CompetencyRow[];
  members: MemberRow[];
  records: RecordRow[];
  canManage: boolean;
  currentUserId: string;
}

const CELL_STATE = {
  COMPETENT: {
    className: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 hover:bg-emerald-500/25",
    Icon: IconCircleCheck,
    label: "Competent",
  },
  IN_TRAINING: {
    className: "bg-amber-500/15 text-amber-600 dark:text-amber-400 hover:bg-amber-500/25",
    Icon: IconSchool,
    label: "In training",
  },
  EXPIRED: {
    className: "bg-red-500/15 text-red-600 dark:text-red-400 hover:bg-red-500/25",
    Icon: IconAlertTriangle,
    label: "Expired",
  },
  SUSPENDED: {
    className: "bg-red-500/15 text-red-600 dark:text-red-400 hover:bg-red-500/25",
    Icon: IconAlertTriangle,
    label: "Suspended",
  },
  NOT_STARTED: {
    className: "bg-muted/40 text-muted-foreground/60 hover:bg-muted",
    Icon: IconMinus,
    label: "Not authorised",
  },
} as const;

const fmt = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "—");

export function CompetencyView({
  orgSlug,
  competencies,
  members,
  records,
  canManage,
  currentUserId,
}: Props) {
  const [createOpen, setCreateOpen] = React.useState(false);
  const [editing, setEditing] = React.useState<{ competency: CompetencyRow; member: MemberRow } | null>(
    null,
  );

  const lookup = React.useMemo(() => {
    const map = new Map<string, RecordRow>();
    for (const r of records) map.set(`${r.competencyId}:${r.userId}`, r);
    return map;
  }, [records]);

  const stats = React.useMemo(() => {
    const competent = records.filter((r) => r.effectiveStatus === "COMPETENT").length;
    const expired = records.filter((r) => r.effectiveStatus === "EXPIRED").length;
    const expiring = records.filter((r) => r.expiringSoon).length;
    const coverage =
      competencies.length * members.length > 0
        ? Math.round((competent / (competencies.length * members.length)) * 100)
        : 0;
    return { competent, expired, expiring, coverage };
  }, [records, competencies.length, members.length]);

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1400px] mx-auto w-full">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Personnel competency matrix</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            ISO/IEC 17025 §6.2. For every activity the laboratory performs, show that the person who
            performed it was authorised and competent at the time. Authorisations lapse automatically
            at their revalidation date.
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setCreateOpen(true)} size="lg" className="gap-2">
            <IconPlus className="size-4" />
            Define competency
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <Stat label="Current authorisations" value={stats.competent} tone="ok" />
        <Stat label="Expired" value={stats.expired} tone={stats.expired > 0 ? "bad" : undefined} />
        <Stat
          label="Expiring within 60 days"
          value={stats.expiring}
          tone={stats.expiring > 0 ? "warn" : undefined}
        />
        <Stat label="Matrix coverage" value={`${stats.coverage}%`} />
      </div>

      {competencies.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <IconSchool className="mx-auto size-8 text-muted-foreground/50" />
            <p className="font-medium mt-3">No competencies defined.</p>
            <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
              Define the activities your laboratory authorises staff to perform &mdash; a
              chromatography method, an autoclave operation, sample reception. Then record training
              and an independent assessment against each one.
            </p>
            {canManage && (
              <Button onClick={() => setCreateOpen(true)} className="mt-4 gap-2">
                <IconPlus className="size-4" />
                Define the first competency
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Matrix</CardTitle>
            <CardDescription>
              {canManage
                ? "Select a cell to record training or an assessment."
                : "Read-only. Owners and administrators record assessments."}
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b">
                    <th className="sticky left-0 z-10 bg-card px-4 py-3 text-left font-medium min-w-[200px]">
                      Staff member
                    </th>
                    {competencies.map((c) => (
                      <th key={c.id} className="px-3 py-3 text-left font-medium min-w-[140px] align-bottom">
                        <div className="text-xs">{c.name}</div>
                        {c.revalidationMonths && (
                          <div className="text-[10px] font-normal text-muted-foreground mt-0.5">
                            revalidate every {c.revalidationMonths}mo
                          </div>
                        )}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {members.map((m) => (
                    <tr key={m.userId} className="border-b last:border-b-0">
                      <td className="sticky left-0 z-10 bg-card px-4 py-2.5">
                        <div className="font-medium">{m.name}</div>
                        <div className="text-xs text-muted-foreground">{m.email}</div>
                      </td>
                      {competencies.map((c) => {
                        const record = lookup.get(`${c.id}:${m.userId}`);
                        const state = (record?.effectiveStatus ?? "NOT_STARTED") as keyof typeof CELL_STATE;
                        const meta = CELL_STATE[state] ?? CELL_STATE.NOT_STARTED;

                        return (
                          <td key={c.id} className="px-3 py-2.5">
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <button
                                  type="button"
                                  disabled={!canManage}
                                  onClick={() => canManage && setEditing({ competency: c, member: m })}
                                  className={cn(
                                    "flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium transition-colors",
                                    meta.className,
                                    canManage ? "cursor-pointer" : "cursor-default",
                                    record?.expiringSoon && "ring-1 ring-amber-500/40",
                                  )}
                                >
                                  <meta.Icon className="size-3.5 shrink-0" />
                                  <span className="truncate">{meta.label}</span>
                                </button>
                              </TooltipTrigger>
                              <TooltipContent side="top" className="max-w-[260px]">
                                <p className="font-medium">{c.name}</p>
                                {record ? (
                                  <div className="text-xs mt-1 space-y-0.5">
                                    <p>Assessed: {fmt(record.assessedAt)}</p>
                                    <p>Valid until: {fmt(record.validUntil)}</p>
                                    {record.assessmentNotes && <p>{record.assessmentNotes}</p>}
                                  </div>
                                ) : (
                                  <p className="text-xs mt-1">No record.</p>
                                )}
                              </TooltipContent>
                            </Tooltip>
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      <CreateCompetencyDialog orgSlug={orgSlug} open={createOpen} onOpenChange={setCreateOpen} />

      {editing && (
        <AssessDialog
          orgSlug={orgSlug}
          competency={editing.competency}
          member={editing.member}
          existing={lookup.get(`${editing.competency.id}:${editing.member.userId}`)}
          isSelf={editing.member.userId === currentUserId}
          onClose={() => setEditing(null)}
        />
      )}
    </div>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: React.ReactNode;
  tone?: "ok" | "bad" | "warn";
}) {
  return (
    <Card>
      <CardContent className="py-4">
        <div
          className={cn(
            "text-2xl font-bold tabular-nums leading-none",
            tone === "ok" && "text-emerald-500",
            tone === "bad" && "text-red-500",
            tone === "warn" && "text-amber-500",
          )}
        >
          {value}
        </div>
        <div className="text-xs text-muted-foreground mt-1.5">{label}</div>
      </CardContent>
    </Card>
  );
}

function CreateCompetencyDialog({
  orgSlug,
  open,
  onOpenChange,
}: {
  orgSlug: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [revalidation, setRevalidation] = React.useState("24");

  const submit = async () => {
    setBusy(true);
    try {
      const result = await createCompetencyAction({
        orgSlug,
        name,
        description: description || undefined,
        category: category || undefined,
        revalidationMonths: revalidation === "none" ? null : Number(revalidation),
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Competency defined");
      setName("");
      setDescription("");
      setCategory("");
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Define a competency</DialogTitle>
          <DialogDescription>
            A named capability the laboratory authorises staff to perform.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="comp-name">Name</Label>
            <Input
              id="comp-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="HPLC operation — method QC-014"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="comp-desc">Description (optional)</Label>
            <Textarea
              id="comp-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={3}
              placeholder="Scope of the authorisation and how competence is assessed."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="comp-cat">Category (optional)</Label>
              <Input
                id="comp-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="Analytical"
              />
            </div>

            <div className="space-y-1.5">
              <Label>Revalidation interval</Label>
              <Select value={revalidation} onValueChange={setRevalidation}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="6">Every 6 months</SelectItem>
                  <SelectItem value="12">Annually</SelectItem>
                  <SelectItem value="24">Every 2 years</SelectItem>
                  <SelectItem value="36">Every 3 years</SelectItem>
                  <SelectItem value="none">Does not expire</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !name.trim()} className="gap-2">
            {busy && <IconLoader2 className="size-4 animate-spin" />}
            Define
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function AssessDialog({
  orgSlug,
  competency,
  member,
  existing,
  isSelf,
  onClose,
}: {
  orgSlug: string;
  competency: CompetencyRow;
  member: MemberRow;
  existing?: RecordRow;
  isSelf: boolean;
  onClose: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [status, setStatus] = React.useState(existing?.status ?? "IN_TRAINING");
  const [notes, setNotes] = React.useState(existing?.assessmentNotes ?? "");
  const [trainingDate, setTrainingDate] = React.useState(
    existing?.trainingCompletedAt ? fmt(existing.trainingCompletedAt) : "",
  );

  const submit = async () => {
    setBusy(true);
    try {
      const result = await setCompetencyRecordAction({
        orgSlug,
        competencyId: competency.id,
        userId: member.userId,
        status: status as "NOT_STARTED" | "IN_TRAINING" | "COMPETENT" | "EXPIRED" | "SUSPENDED",
        trainingCompletedAt: trainingDate || null,
        assessmentNotes: notes || undefined,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Competency record updated");
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{competency.name}</DialogTitle>
          <DialogDescription>
            {member.name} &middot; {member.email}
          </DialogDescription>
        </DialogHeader>

        {isSelf && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2.5">
            <IconAlertTriangle className="size-4 mt-0.5 shrink-0 text-amber-500" />
            <p className="text-sm">
              You cannot certify your own competence. Another owner or administrator must record an
              assessment of <strong>Competent</strong>.
            </p>
          </div>
        )}

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Status</Label>
            <Select value={status} onValueChange={setStatus}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="NOT_STARTED">Not authorised</SelectItem>
                <SelectItem value="IN_TRAINING">In training</SelectItem>
                <SelectItem value="COMPETENT" disabled={isSelf}>
                  Competent — authorised to perform
                </SelectItem>
                <SelectItem value="SUSPENDED">Suspended</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="training-date">Training completed on (optional)</Label>
            <Input
              id="training-date"
              type="date"
              value={trainingDate}
              onChange={(e) => setTrainingDate(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="assess-notes">Assessment notes</Label>
            <Textarea
              id="assess-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="How was competence assessed? Reference the evidence — observed performance, blind sample results, written test."
            />
          </div>

          {competency.revalidationMonths && status === "COMPETENT" && (
            <p className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <IconClock className="size-3.5" />
              This authorisation will expire {competency.revalidationMonths} months from today.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy} className="gap-2">
            {busy && <IconLoader2 className="size-4 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
