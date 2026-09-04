"use client";

import * as React from "react";
import {
  IconPlus,
  IconAlertTriangle,
  IconCircleCheck,
  IconClock,
  IconLoader2,
  IconShieldCheck,
  IconChevronDown,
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
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { toast } from "sonner";
import { cn } from "@/src/lib/utils";
import {
  createNonconformityAction,
  createCapaActionAction,
  updateCapaActionAction,
  updateNonconformityAction,
  verifyEffectivenessAction,
  type NonconformitySeverity,
  type NonconformitySource,
} from "@/src/lib/actions/quality";

// ──────────────────────────────────────────────
// Types (shape returned by getNonconformitiesAction)
// ──────────────────────────────────────────────

interface CapaActionRow {
  id: string;
  actionType: string;
  description: string;
  status: string;
  dueAt: Date | null;
  completedAt: Date | null;
  completionNotes: string | null;
}

interface NonconformityRow {
  id: string;
  reference: string;
  title: string;
  description: string;
  severity: string;
  status: string;
  source: string;
  detectedAt: Date;
  dueAt: Date | null;
  closedAt: Date | null;
  rootCause: string | null;
  immediateAction: string | null;
  effectivenessVerified: boolean;
  effectivenessNotes: string | null;
  actions: CapaActionRow[];
  reporter?: { name: string } | null;
  assignee?: { name: string } | null;
  verifier?: { name: string } | null;
}

interface MemberOption {
  userId: string;
  name: string;
  email: string;
}

interface Props {
  orgSlug: string;
  nonconformities: NonconformityRow[];
  members: MemberOption[];
  canVerify: boolean;
}

// ──────────────────────────────────────────────
// Presentation
// ──────────────────────────────────────────────

const SEVERITY_STYLE: Record<string, string> = {
  CRITICAL: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/25",
  MAJOR: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/25",
  MINOR: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25",
  OBSERVATION: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/25",
};

const STATUS_STYLE: Record<string, string> = {
  CLOSED: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
  CANCELLED: "bg-slate-500/10 text-slate-500 border-slate-500/25",
};

const SEVERITIES: NonconformitySeverity[] = ["OBSERVATION", "MINOR", "MAJOR", "CRITICAL"];
const SOURCES: NonconformitySource[] = [
  "INTERNAL_AUDIT",
  "EXTERNAL_AUDIT",
  "CUSTOMER_COMPLAINT",
  "STAFF_REPORT",
  "EQUIPMENT_FAILURE",
  "PROFICIENCY_TESTING",
  "MANAGEMENT_REVIEW",
  "DEVIATION",
  "OTHER",
];

const humanize = (v: string) =>
  v.replace(/_/g, " ").toLowerCase().replace(/^./, (c) => c.toUpperCase());

const fmt = (d: Date | null | undefined) =>
  d ? new Date(d).toISOString().slice(0, 10) : "—";

const isOverdue = (nc: NonconformityRow) =>
  nc.status !== "CLOSED" &&
  nc.status !== "CANCELLED" &&
  !!nc.dueAt &&
  new Date(nc.dueAt).getTime() < Date.now();

// ──────────────────────────────────────────────

export function NonconformityView({ orgSlug, nonconformities, members, canVerify }: Props) {
  const [createOpen, setCreateOpen] = React.useState(false);
  const [filter, setFilter] = React.useState<"open" | "all" | "overdue">("open");

  const visible = nonconformities.filter((nc) => {
    if (filter === "all") return true;
    if (filter === "overdue") return isOverdue(nc);
    return nc.status !== "CLOSED" && nc.status !== "CANCELLED";
  });

  const stats = {
    open: nonconformities.filter((n) => n.status !== "CLOSED" && n.status !== "CANCELLED").length,
    overdue: nonconformities.filter(isOverdue).length,
    critical: nonconformities.filter(
      (n) => n.severity === "CRITICAL" && n.status !== "CLOSED" && n.status !== "CANCELLED",
    ).length,
    verified: nonconformities.filter((n) => n.effectivenessVerified).length,
  };

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1400px] mx-auto w-full">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Nonconformity &amp; CAPA register</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            ISO/IEC 17025 §7.10 and §8.7. Every nonconformity is driven through root cause,
            corrective action, and an independent effectiveness review before it can be closed.
          </p>
        </div>
        <Button onClick={() => setCreateOpen(true)} size="lg" className="gap-2">
          <IconPlus className="size-4" />
          Record nonconformity
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <StatCard label="Open" value={stats.open} icon={IconClock} />
        <StatCard label="Overdue" value={stats.overdue} icon={IconAlertTriangle} tone={stats.overdue > 0 ? "bad" : undefined} />
        <StatCard label="Critical open" value={stats.critical} icon={IconAlertTriangle} tone={stats.critical > 0 ? "bad" : undefined} />
        <StatCard label="Effectiveness verified" value={stats.verified} icon={IconShieldCheck} tone="ok" />
      </div>

      <div className="flex gap-2">
        {(["open", "overdue", "all"] as const).map((f) => (
          <Button
            key={f}
            variant={filter === f ? "default" : "outline"}
            size="sm"
            onClick={() => setFilter(f)}
          >
            {humanize(f)}
          </Button>
        ))}
      </div>

      {visible.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <IconCircleCheck className="mx-auto size-8 text-muted-foreground/50" />
            <p className="font-medium mt-3">
              {filter === "open" ? "No open nonconformities." : "Nothing to show."}
            </p>
            <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
              {nonconformities.length === 0
                ? "An empty register is commonly raised as a finding in itself — assessors expect a working quality system to surface and close issues. Record them as they arise."
                : "Change the filter to see closed items."}
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-3">
          {visible.map((nc) => (
            <NonconformityCard
              key={nc.id}
              orgSlug={orgSlug}
              nc={nc}
              members={members}
              canVerify={canVerify}
            />
          ))}
        </div>
      )}

      <CreateDialog
        orgSlug={orgSlug}
        open={createOpen}
        onOpenChange={setCreateOpen}
        members={members}
      />
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
}: {
  label: string;
  value: number;
  icon: typeof IconClock;
  tone?: "ok" | "bad";
}) {
  return (
    <Card>
      <CardContent className="flex items-center gap-3 py-4">
        <Icon
          className={cn(
            "size-5 shrink-0",
            tone === "bad" ? "text-red-500" : tone === "ok" ? "text-emerald-500" : "text-muted-foreground",
          )}
        />
        <div>
          <div className={cn("text-2xl font-bold tabular-nums leading-none", tone === "bad" && "text-red-500")}>
            {value}
          </div>
          <div className="text-xs text-muted-foreground mt-1">{label}</div>
        </div>
      </CardContent>
    </Card>
  );
}

// ──────────────────────────────────────────────

function NonconformityCard({
  orgSlug,
  nc,
  members,
  canVerify,
}: {
  orgSlug: string;
  nc: NonconformityRow;
  members: MemberOption[];
  canVerify: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [rootCause, setRootCause] = React.useState(nc.rootCause ?? "");
  const [newAction, setNewAction] = React.useState("");
  const [actionType, setActionType] = React.useState<"CORRECTION" | "CORRECTIVE" | "PREVENTIVE">("CORRECTIVE");
  const [effectivenessNotes, setEffectivenessNotes] = React.useState("");

  const overdue = isOverdue(nc);
  const closed = nc.status === "CLOSED" || nc.status === "CANCELLED";

  const run = async (fn: () => Promise<{ error?: string; success?: boolean }>, ok: string) => {
    setBusy(true);
    try {
      const result = await fn();
      if (result.error) toast.error(result.error);
      else toast.success(ok);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className={cn(overdue && "border-red-500/30")}>
      <Collapsible open={open} onOpenChange={setOpen}>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-2">
                <code className="text-xs font-mono text-muted-foreground">{nc.reference}</code>
                <Badge variant="outline" className={cn("text-[10px]", SEVERITY_STYLE[nc.severity])}>
                  {humanize(nc.severity)}
                </Badge>
                <Badge variant="outline" className={cn("text-[10px]", STATUS_STYLE[nc.status])}>
                  {humanize(nc.status)}
                </Badge>
                {overdue && (
                  <Badge variant="outline" className="text-[10px] border-red-500/30 text-red-500">
                    Overdue
                  </Badge>
                )}
                {nc.effectivenessVerified && (
                  <Badge variant="outline" className="text-[10px] border-emerald-500/30 text-emerald-500">
                    Effectiveness verified
                  </Badge>
                )}
              </div>
              <CardTitle className="text-base mt-2">{nc.title}</CardTitle>
              <CardDescription className="mt-1">
                {humanize(nc.source)} · detected {fmt(nc.detectedAt)} · due {fmt(nc.dueAt)}
                {nc.assignee ? ` · assigned to ${nc.assignee.name}` : ""}
              </CardDescription>
            </div>
            <CollapsibleTrigger asChild>
              <Button variant="ghost" size="sm" className="gap-1.5 shrink-0">
                {nc.actions.length} action{nc.actions.length === 1 ? "" : "s"}
                <IconChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} />
              </Button>
            </CollapsibleTrigger>
          </div>
        </CardHeader>

        <CollapsibleContent>
          <CardContent className="space-y-5 pt-0">
            <Section title="Description">
              <p className="text-sm text-muted-foreground">{nc.description}</p>
            </Section>

            {nc.immediateAction && (
              <Section title="Immediate action taken (§8.7.1)">
                <p className="text-sm text-muted-foreground">{nc.immediateAction}</p>
              </Section>
            )}

            <Section title="Root cause (§8.7.2)">
              {closed ? (
                <p className="text-sm text-muted-foreground">{nc.rootCause || "—"}</p>
              ) : (
                <div className="space-y-2">
                  <Textarea
                    value={rootCause}
                    onChange={(e) => setRootCause(e.target.value)}
                    placeholder="What caused this? Record the analysis method used — 5 Whys, fishbone, fault tree."
                    rows={3}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || rootCause.trim() === (nc.rootCause ?? "")}
                    onClick={() =>
                      run(
                        () =>
                          updateNonconformityAction({
                            orgSlug,
                            id: nc.id,
                            rootCause,
                            status: "INVESTIGATING",
                          }),
                        "Root cause recorded",
                      )
                    }
                  >
                    Save root cause
                  </Button>
                </div>
              )}
            </Section>

            <Section title="Corrective actions">
              <div className="space-y-2">
                {nc.actions.length === 0 && (
                  <p className="text-sm text-muted-foreground italic">No actions recorded yet.</p>
                )}
                {nc.actions.map((a) => (
                  <div
                    key={a.id}
                    className="flex items-start gap-3 rounded-lg border bg-card/50 px-3 py-2.5"
                  >
                    <Badge variant="outline" className="text-[10px] shrink-0">
                      {humanize(a.actionType)}
                    </Badge>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm">{a.description}</p>
                      <p className="text-xs text-muted-foreground mt-0.5">
                        {humanize(a.status)}
                        {a.dueAt ? ` · due ${fmt(a.dueAt)}` : ""}
                        {a.completedAt ? ` · completed ${fmt(a.completedAt)}` : ""}
                      </p>
                    </div>
                    {a.status !== "COMPLETED" && a.status !== "CANCELLED" && !closed && (
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() =>
                          run(
                            () =>
                              updateCapaActionAction({
                                orgSlug,
                                id: a.id,
                                status: "COMPLETED",
                              }),
                            "Action marked complete",
                          )
                        }
                        className="shrink-0"
                      >
                        Complete
                      </Button>
                    )}
                  </div>
                ))}

                {!closed && (
                  <div className="flex flex-wrap gap-2 pt-1">
                    <Select value={actionType} onValueChange={(v) => setActionType(v as typeof actionType)}>
                      <SelectTrigger className="w-[150px]">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="CORRECTION">Correction</SelectItem>
                        <SelectItem value="CORRECTIVE">Corrective</SelectItem>
                        <SelectItem value="PREVENTIVE">Preventive</SelectItem>
                      </SelectContent>
                    </Select>
                    <Input
                      value={newAction}
                      onChange={(e) => setNewAction(e.target.value)}
                      placeholder="Describe the action to be taken…"
                      className="min-w-[220px] flex-1"
                    />
                    <Button
                      size="sm"
                      disabled={busy || !newAction.trim()}
                      onClick={() =>
                        run(async () => {
                          const r = await createCapaActionAction({
                            orgSlug,
                            nonconformityId: nc.id,
                            actionType,
                            description: newAction,
                          });
                          if (!r.error) setNewAction("");
                          return r;
                        }, "Action added")
                      }
                    >
                      Add
                    </Button>
                  </div>
                )}
              </div>
            </Section>

            <Section title="Effectiveness review (§8.7.3)">
              {nc.effectivenessVerified ? (
                <div className="rounded-lg border border-emerald-500/20 bg-emerald-500/[0.04] px-3 py-2.5">
                  <p className="text-sm">{nc.effectivenessNotes}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    Verified by {nc.verifier?.name ?? "—"}
                  </p>
                </div>
              ) : canVerify && !closed ? (
                <div className="space-y-2">
                  <Textarea
                    value={effectivenessNotes}
                    onChange={(e) => setEffectivenessNotes(e.target.value)}
                    placeholder="How was effectiveness determined? Reference the evidence — repeat testing, follow-up audit, trend data."
                    rows={2}
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busy || !effectivenessNotes.trim()}
                    onClick={() =>
                      run(
                        () => verifyEffectivenessAction(orgSlug, nc.id, true, effectivenessNotes),
                        "Effectiveness verified",
                      )
                    }
                  >
                    Record verification
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground italic">
                  Pending. An owner or administrator other than the reporter must verify.
                </p>
              )}
            </Section>

            {!closed && (
              <div className="flex justify-end border-t pt-4">
                <Button
                  disabled={busy}
                  onClick={() =>
                    run(
                      () => updateNonconformityAction({ orgSlug, id: nc.id, status: "CLOSED" }),
                      "Nonconformity closed",
                    )
                  }
                  className="gap-2"
                >
                  {busy && <IconLoader2 className="size-4 animate-spin" />}
                  Close nonconformity
                </Button>
              </div>
            )}
          </CardContent>
        </CollapsibleContent>
      </Collapsible>
    </Card>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h4 className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-2">
        {title}
      </h4>
      {children}
    </div>
  );
}

// ──────────────────────────────────────────────

function CreateDialog({
  orgSlug,
  open,
  onOpenChange,
  members,
}: {
  orgSlug: string;
  open: boolean;
  onOpenChange: (v: boolean) => void;
  members: MemberOption[];
}) {
  const [busy, setBusy] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [severity, setSeverity] = React.useState<NonconformitySeverity>("MINOR");
  const [source, setSource] = React.useState<NonconformitySource>("STAFF_REPORT");
  const [immediateAction, setImmediateAction] = React.useState("");
  const [assignedTo, setAssignedTo] = React.useState<string>("");

  const reset = () => {
    setTitle("");
    setDescription("");
    setSeverity("MINOR");
    setSource("STAFF_REPORT");
    setImmediateAction("");
    setAssignedTo("");
  };

  const submit = async () => {
    setBusy(true);
    try {
      const result = await createNonconformityAction({
        orgSlug,
        title,
        description,
        severity,
        source,
        immediateAction: immediateAction || undefined,
        assignedTo: assignedTo || undefined,
      });
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success("Nonconformity recorded", {
        description: `Reference ${result.nonconformity?.reference}`,
      });
      reset();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record a nonconformity</DialogTitle>
          <DialogDescription>
            A due date is set automatically from the severity, following common accreditation
            practice. You can change it afterwards.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="nc-title">Title</Label>
            <Input
              id="nc-title"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Incubator temperature excursion during assay run"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nc-desc">What happened?</Label>
            <Textarea
              id="nc-desc"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              placeholder="Describe the nonconforming work, when it was detected, and what was affected."
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label>Severity</Label>
              <Select value={severity} onValueChange={(v) => setSeverity(v as NonconformitySeverity)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SEVERITIES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {humanize(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label>Source</Label>
              <Select value={source} onValueChange={(v) => setSource(v as NonconformitySource)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {SOURCES.map((s) => (
                    <SelectItem key={s} value={s}>
                      {humanize(s)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="nc-immediate">Immediate action taken (optional)</Label>
            <Textarea
              id="nc-immediate"
              value={immediateAction}
              onChange={(e) => setImmediateAction(e.target.value)}
              rows={2}
              placeholder="What was done straight away to contain the issue?"
            />
          </div>

          {members.length > 0 && (
            <div className="space-y-1.5">
              <Label>Assign to (optional)</Label>
              <Select value={assignedTo} onValueChange={setAssignedTo}>
                <SelectTrigger>
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  {members.map((m) => (
                    <SelectItem key={m.userId} value={m.userId}>
                      {m.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !title.trim() || !description.trim()} className="gap-2">
            {busy && <IconLoader2 className="size-4 animate-spin" />}
            Record
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
