"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  IconAlertTriangle,
  IconCheck,
  IconChevronLeft,
  IconChevronRight,
  IconCircleCheck,
  IconClipboardCheck,
  IconHistory,
  IconLoader2,
  IconPlus,
  IconSettings,
  IconX,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Checkbox } from "@/components/ui/checkbox";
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
import { toast } from "sonner";
import { cn } from "@/src/lib/utils";
import {
  createInstrumentCheckAction,
  getCheckBoardAction,
  getCheckHistoryAction,
  recordCheckResultAction,
  returnInstrumentToServiceAction,
  updateInstrumentCheckAction,
  type CheckFrequency,
  type CheckKind,
} from "@/src/lib/actions/instrument-checks";
import type { CheckBoardRow, CheckResultRow } from "@/src/lib/db/queries/instrument-checks";

interface Instrument {
  id: string;
  name: string;
  model: string | null;
  serialNumber: string | null;
  location: string | null;
  status: string;
}

interface Props {
  orgSlug: string;
  today: string;
  board: CheckBoardRow[];
  adherence: { expected: number; performed: number; failures: number; percent: number | null };
  instruments: Instrument[];
  canManage: boolean;
}

/** Mirrors the server's verdict so the bench sees it before submitting. */
const MARGINAL_BAND = 0.75;

function previewOutcome(row: CheckBoardRow, value: number): "PASS" | "MARGINAL" | "FAIL" {
  if (row.targetValue == null || row.tolerance == null || row.tolerance <= 0) return "PASS";
  const magnitude = Math.abs(value - row.targetValue);
  if (magnitude > row.tolerance) return "FAIL";
  if (magnitude >= row.tolerance * MARGINAL_BAND) return "MARGINAL";
  return "PASS";
}

const STATE_META = {
  PASSED: {
    label: "Checked",
    className: "bg-emerald-500/10 text-emerald-600 border-emerald-500/25",
    Icon: IconCircleCheck,
  },
  MARGINAL: {
    label: "Drifting",
    className: "bg-amber-500/10 text-amber-600 border-amber-500/25",
    Icon: IconAlertTriangle,
  },
  FAILED: {
    label: "Failed",
    className: "bg-red-500/10 text-red-600 border-red-500/25",
    Icon: IconX,
  },
  OUTSTANDING: {
    label: "Outstanding",
    className: "bg-orange-500/10 text-orange-600 border-orange-500/25",
    Icon: IconClipboardCheck,
  },
  NOT_DUE: {
    label: "Not due",
    className: "bg-slate-500/10 text-slate-500 border-slate-500/25",
    Icon: IconClipboardCheck,
  },
} as const;

const OUTCOME_DOT: Record<string, string> = {
  PASS: "bg-emerald-500",
  MARGINAL: "bg-amber-500",
  FAIL: "bg-red-500",
};

const FREQUENCY_LABEL: Record<CheckFrequency, string> = {
  DAILY: "Daily",
  WEEKDAYS: "Weekdays",
  WEEKLY: "Weekly",
  MONTHLY: "Monthly",
};

function shiftDay(day: string, delta: number): string {
  const [y, m, d] = day.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  date.setDate(date.getDate() + delta);
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
}

function humanDay(day: string, today: string): string {
  if (day === today) return "Today";
  if (day === shiftDay(today, -1)) return "Yesterday";
  const [y, m, d] = day.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, {
    weekday: "short",
    day: "numeric",
    month: "short",
  });
}

function criteria(row: CheckBoardRow): string {
  if (row.kind === "PASS_FAIL") return "Pass / fail observation";
  const unit = row.unit ? ` ${row.unit}` : "";
  return `${row.targetValue} ± ${row.tolerance}${unit}`;
}

export function DailyChecksView({
  orgSlug,
  today,
  board: initialBoard,
  adherence,
  instruments,
  canManage,
}: Props) {
  const router = useRouter();
  const [day, setDay] = React.useState(today);
  const [board, setBoard] = React.useState(initialBoard);
  const [loadingDay, setLoadingDay] = React.useState(false);

  const [failing, setFailing] = React.useState<{ row: CheckBoardRow; value: number | null } | null>(
    null,
  );
  const [defining, setDefining] = React.useState(false);
  const [editing, setEditing] = React.useState<CheckBoardRow | null>(null);
  const [historyFor, setHistoryFor] = React.useState<CheckBoardRow | null>(null);
  const [releasing, setReleasing] = React.useState<{ id: string; name: string } | null>(null);

  // A server refresh only ever carries today's board, so it must not overwrite
  // the view when somebody is looking back at an earlier day.
  React.useEffect(() => {
    if (day === today) setBoard(initialBoard);
  }, [initialBoard, day, today]);

  const refresh = React.useCallback(async () => {
    if (day === today) {
      router.refresh();
      return;
    }
    const res = await getCheckBoardAction(orgSlug, day);
    if ("board" in res && res.board) setBoard(res.board);
  }, [day, today, orgSlug, router]);

  const goToDay = async (next: string) => {
    if (next > today) return;
    setLoadingDay(true);
    setDay(next);
    try {
      const res = await getCheckBoardAction(orgSlug, next);
      if (res.error) {
        toast.error(res.error);
        return;
      }
      if ("board" in res && res.board) setBoard(res.board);
    } finally {
      setLoadingDay(false);
    }
  };

  const stats = React.useMemo(() => {
    const due = board.filter((r) => r.dueToday && r.active);
    return {
      due: due.length,
      recorded: due.filter((r) => r.state === "PASSED" || r.state === "MARGINAL").length,
      outstanding: due.filter((r) => r.state === "OUTSTANDING").length,
      failed: due.filter((r) => r.state === "FAILED").length,
      quarantined: new Set(
        board.filter((r) => r.equipmentStatus === "OUT_OF_SERVICE").map((r) => r.equipmentId),
      ).size,
    };
  }, [board]);

  // Grouped by instrument — the unit a person actually walks up to.
  const groups = React.useMemo(() => {
    const map = new Map<string, { instrument: Omit<Instrument, "model"> & { model: string | null }; rows: CheckBoardRow[] }>();
    for (const row of board) {
      const existing = map.get(row.equipmentId);
      if (existing) existing.rows.push(row);
      else
        map.set(row.equipmentId, {
          instrument: {
            id: row.equipmentId,
            name: row.equipmentName,
            model: row.equipmentModel,
            serialNumber: row.equipmentSerial,
            location: row.equipmentLocation,
            status: row.equipmentStatus,
          },
          rows: [row],
        });
    }
    // Anything with an outstanding or failed check floats to the top.
    const rank = (rows: CheckBoardRow[]) =>
      rows.some((r) => r.state === "FAILED")
        ? 0
        : rows.some((r) => r.state === "OUTSTANDING")
          ? 1
          : rows.some((r) => r.state === "MARGINAL")
            ? 2
            : 3;
    return [...map.values()].sort((a, b) => rank(a.rows) - rank(b.rows));
  }, [board]);

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1400px] mx-auto w-full">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Daily instrument checks</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            ISO/IEC 17025 §6.4.10. A calibration certificate shows an instrument was true last
            quarter; the daily check shows it is true this morning. A reading outside tolerance
            withdraws the instrument from service at the moment it is recorded.
          </p>
        </div>
        {canManage && (
          <Button onClick={() => setDefining(true)} className="gap-2">
            <IconPlus className="size-4" />
            Define a check
          </Button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-5">
        <Stat label="Due" value={stats.due} />
        <Stat label="Recorded" value={stats.recorded} tone={stats.recorded > 0 ? "ok" : undefined} />
        <Stat
          label="Outstanding"
          value={stats.outstanding}
          tone={stats.outstanding > 0 ? "warn" : undefined}
        />
        <Stat label="Failed" value={stats.failed} tone={stats.failed > 0 ? "bad" : undefined} />
        <Stat
          label="30-day adherence"
          value={adherence.percent === null ? "N/A" : `${adherence.percent}%`}
          hint={
            adherence.percent === null
              ? "No check has fallen due yet"
              : `${adherence.performed} of ${adherence.expected} expected`
          }
          tone={
            adherence.percent === null
              ? undefined
              : adherence.percent >= 95
                ? "ok"
                : adherence.percent >= 80
                  ? "warn"
                  : "bad"
          }
        />
      </div>

      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" onClick={() => goToDay(shiftDay(day, -1))}>
          <IconChevronLeft className="size-4" />
        </Button>
        <div className="text-sm font-medium min-w-[9rem] text-center tabular-nums">
          {humanDay(day, today)} <span className="text-muted-foreground font-normal">{day}</span>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={() => goToDay(shiftDay(day, 1))}
          disabled={day >= today}
        >
          <IconChevronRight className="size-4" />
        </Button>
        {day !== today && (
          <Button variant="ghost" size="sm" onClick={() => goToDay(today)}>
            Back to today
          </Button>
        )}
        {loadingDay && <IconLoader2 className="size-4 animate-spin text-muted-foreground" />}
      </div>

      {stats.failed > 0 && (
        <Card className="border-red-500/30 bg-red-500/[0.03]">
          <CardContent className="flex items-start gap-3 py-4">
            <IconAlertTriangle className="size-5 mt-0.5 shrink-0 text-red-500" />
            <div>
              <p className="font-medium text-sm">
                {stats.failed} check{stats.failed === 1 ? "" : "s"} failed.
              </p>
              <p className="text-sm text-muted-foreground mt-0.5">
                Any result produced on the affected instruments since the last passing check should
                be reviewed. The instruments are out of service until an administrator releases
                them.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {board.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <IconClipboardCheck className="mx-auto size-8 text-muted-foreground/50" />
            <p className="font-medium mt-3">No checks defined.</p>
            <p className="text-sm text-muted-foreground mt-1 max-w-md mx-auto">
              Define one per instrument and artefact — the 200 g check weight on the balance, the
              reference thermometer in the freezer, the pH 7.00 buffer on the meter.
            </p>
            {canManage && (
              <Button className="mt-4 gap-2" onClick={() => setDefining(true)}>
                <IconPlus className="size-4" />
                Define a check
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map(({ instrument, rows }) => (
            <Card key={instrument.id}>
              <CardHeader className="pb-3 flex-row items-start justify-between gap-4 space-y-0">
                <div>
                  <CardTitle className="text-base flex items-center gap-2">
                    {instrument.name}
                    {instrument.status === "OUT_OF_SERVICE" && (
                      <Badge
                        variant="outline"
                        className="text-[10px] border-red-500/30 text-red-600 bg-red-500/10"
                      >
                        Out of service
                      </Badge>
                    )}
                  </CardTitle>
                  <CardDescription>
                    {[
                      instrument.model,
                      instrument.serialNumber && `S/N ${instrument.serialNumber}`,
                      instrument.location,
                    ]
                      .filter(Boolean)
                      .join(" · ") || "—"}
                  </CardDescription>
                </div>
                {canManage && instrument.status === "OUT_OF_SERVICE" && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setReleasing({ id: instrument.id, name: instrument.name })}
                  >
                    Return to service
                  </Button>
                )}
              </CardHeader>
              <CardContent className="p-0">
                <div className="divide-y">
                  {rows.map((row) => (
                    <CheckRow
                      key={row.id}
                      orgSlug={orgSlug}
                      row={row}
                      day={day}
                      canManage={canManage}
                      onFailure={(value) => setFailing({ row, value })}
                      onRecorded={refresh}
                      onEdit={() => setEditing(row)}
                      onHistory={() => setHistoryFor(row)}
                    />
                  ))}
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {failing && (
        <FailureDialog
          orgSlug={orgSlug}
          row={failing.row}
          value={failing.value}
          day={day}
          onClose={() => setFailing(null)}
          onRecorded={refresh}
        />
      )}
      {defining && (
        <DefineDialog
          orgSlug={orgSlug}
          instruments={instruments}
          onClose={() => setDefining(false)}
          onSaved={refresh}
        />
      )}
      {editing && (
        <EditDialog
          orgSlug={orgSlug}
          row={editing}
          onClose={() => setEditing(null)}
          onSaved={refresh}
        />
      )}
      {historyFor && (
        <HistoryDialog orgSlug={orgSlug} row={historyFor} onClose={() => setHistoryFor(null)} />
      )}
      {releasing && (
        <ReleaseDialog
          orgSlug={orgSlug}
          instrument={releasing}
          onClose={() => setReleasing(null)}
          onReleased={refresh}
        />
      )}
    </div>
  );
}

// ─── One check on the board ─────────────────────────────────────────────────

function CheckRow({
  orgSlug,
  row,
  day,
  canManage,
  onFailure,
  onRecorded,
  onEdit,
  onHistory,
}: {
  orgSlug: string;
  row: CheckBoardRow;
  day: string;
  canManage: boolean;
  onFailure: (value: number | null) => void;
  onRecorded: () => void;
  onEdit: () => void;
  onHistory: () => void;
}) {
  const [value, setValue] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const meta = STATE_META[row.state];

  const parsed = value.trim() === "" ? null : Number(value);
  const preview =
    parsed !== null && !Number.isNaN(parsed) && row.kind === "NUMERIC"
      ? previewOutcome(row, parsed)
      : null;

  const submit = async (outcome?: "PASS" | "FAIL") => {
    // A failure needs a corrective action, so it goes through the dialog.
    if (outcome === "FAIL" || preview === "FAIL") {
      onFailure(row.kind === "NUMERIC" ? parsed : null);
      return;
    }
    if (row.kind === "NUMERIC" && (parsed === null || Number.isNaN(parsed))) {
      toast.error("Enter the reading.");
      return;
    }

    setBusy(true);
    try {
      const res = await recordCheckResultAction({
        orgSlug,
        checkId: row.id,
        checkDate: day,
        value: row.kind === "NUMERIC" ? (parsed as number) : undefined,
        observedOutcome: row.kind === "PASS_FAIL" ? "PASS" : undefined,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      setValue("");
      toast.success(
        res.outcome === "MARGINAL"
          ? "Recorded — inside tolerance but drifting"
          : "Check recorded",
        {
          description:
            res.outcome === "MARGINAL"
              ? "The reading is in the outer quarter of the tolerance band. Watch the trend."
              : undefined,
        },
      );
      onRecorded();
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-3 px-4 py-3">
      <div className="min-w-[15rem] flex-1">
        <div className="flex items-center gap-2">
          <span className="font-medium text-sm">{row.name}</span>
          {!row.active && (
            <Badge variant="outline" className="text-[10px] text-muted-foreground">
              Retired
            </Badge>
          )}
          {row.frequency !== "DAILY" && (
            <Badge variant="outline" className="text-[10px] text-muted-foreground">
              {FREQUENCY_LABEL[row.frequency]}
            </Badge>
          )}
        </div>
        <div className="text-xs text-muted-foreground mt-0.5">
          {criteria(row)}
          {row.referenceStandard && ` · ${row.referenceStandard}`}
        </div>
      </div>

      <TrendStrip trend={row.trend} />

      <div className="min-w-[10rem]">
        <Badge variant="outline" className={cn("text-[10px] gap-1", meta.className)}>
          <meta.Icon className="size-3" />
          {meta.label}
        </Badge>
        {row.current && (
          <div className="text-xs text-muted-foreground mt-1">
            {row.current.value !== null
              ? `${row.current.value}${row.unit ? ` ${row.unit}` : ""}`
              : row.current.outcome === "PASS"
                ? "Passed"
                : "Failed"}
            {row.current.performedByName && ` · ${row.current.performedByName}`}
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5 ml-auto">
        {row.active && (
          <>
            {row.kind === "NUMERIC" ? (
              <>
                <div className="relative">
                  <Input
                    value={value}
                    onChange={(e) => setValue(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") submit();
                    }}
                    inputMode="decimal"
                    placeholder="Reading"
                    aria-label={`Reading for ${row.name}`}
                    className={cn(
                      "w-32 h-9 tabular-nums",
                      preview === "FAIL" && "border-red-500/60 focus-visible:ring-red-500/30",
                      preview === "MARGINAL" && "border-amber-500/60",
                    )}
                  />
                  {row.unit && (
                    <span className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">
                      {row.unit}
                    </span>
                  )}
                </div>
                <Button size="sm" onClick={() => submit()} disabled={busy} className="gap-1.5">
                  {busy ? <IconLoader2 className="size-3.5 animate-spin" /> : <IconCheck className="size-3.5" />}
                  Record
                </Button>
              </>
            ) : (
              <>
                <Button size="sm" onClick={() => submit("PASS")} disabled={busy} className="gap-1.5">
                  {busy ? <IconLoader2 className="size-3.5 animate-spin" /> : <IconCheck className="size-3.5" />}
                  Pass
                </Button>
                <Button size="sm" variant="outline" onClick={() => submit("FAIL")} disabled={busy}>
                  Fail
                </Button>
              </>
            )}
          </>
        )}
        <Button variant="ghost" size="sm" onClick={onHistory} aria-label="History">
          <IconHistory className="size-3.5" />
        </Button>
        {canManage && (
          <Button variant="ghost" size="sm" onClick={onEdit} aria-label="Edit check">
            <IconSettings className="size-3.5" />
          </Button>
        )}
      </div>

      {preview === "FAIL" && (
        <p className="w-full text-xs text-red-600">
          {parsed} is outside {row.targetValue} ± {row.tolerance}
          {row.unit ? ` ${row.unit}` : ""}. Recording it will withdraw the instrument from service.
        </p>
      )}
      {row.today.length > 1 && (
        <p className="w-full text-xs text-muted-foreground">
          {row.today.length} readings recorded on this day — the earlier ones remain in the log.
        </p>
      )}
    </div>
  );
}

function TrendStrip({ trend }: { trend: { date: string; outcome: string | null }[] }) {
  return (
    <div className="flex items-center gap-1" aria-hidden>
      {trend.map((t) => (
        <span
          key={t.date}
          title={`${t.date}: ${t.outcome ?? "not recorded"}`}
          className={cn(
            "size-2.5 rounded-[2px]",
            t.outcome ? OUTCOME_DOT[t.outcome] : "bg-muted border border-dashed border-border",
          )}
        />
      ))}
    </div>
  );
}

function Stat({
  label,
  value,
  hint,
  tone,
}: {
  label: string;
  value: number | string;
  hint?: string;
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
        {hint && <div className="text-[11px] text-muted-foreground/70 mt-0.5">{hint}</div>}
      </CardContent>
    </Card>
  );
}

// ─── Dialogs ────────────────────────────────────────────────────────────────

function FailureDialog({
  orgSlug,
  row,
  value,
  day,
  onClose,
  onRecorded,
}: {
  orgSlug: string;
  row: CheckBoardRow;
  value: number | null;
  day: string;
  onClose: () => void;
  onRecorded: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [correctiveAction, setCorrectiveAction] = React.useState("");
  const [observation, setObservation] = React.useState("");
  const [raiseNc, setRaiseNc] = React.useState(true);

  const submit = async () => {
    if (!correctiveAction.trim()) {
      toast.error("Record the corrective action taken.");
      return;
    }
    setBusy(true);
    try {
      const res = await recordCheckResultAction({
        orgSlug,
        checkId: row.id,
        checkDate: day,
        value: row.kind === "NUMERIC" ? (value ?? undefined) : undefined,
        observedOutcome: row.kind === "PASS_FAIL" ? "FAIL" : undefined,
        observation: observation || undefined,
        correctiveAction,
        raiseNonconformity: raiseNc,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Failed check recorded", {
        description: res.quarantined
          ? "The instrument has been withdrawn from service."
          : undefined,
      });
      onClose();
      onRecorded();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Failed check &mdash; {row.name}</DialogTitle>
          <DialogDescription>
            {row.kind === "NUMERIC" && value !== null ? (
              <>
                {value}
                {row.unit ? ` ${row.unit}` : ""} against {row.targetValue} ± {row.tolerance}
                {row.unit ? ` ${row.unit}` : ""} on {row.equipmentName}.
              </>
            ) : (
              <>{row.equipmentName} did not pass this check.</>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {row.quarantineOnFail && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/25 bg-red-500/[0.05] px-3 py-2.5">
              <IconAlertTriangle className="size-4 mt-0.5 shrink-0 text-red-500" />
              <p className="text-sm">
                Recording this will set <strong>{row.equipmentName}</strong> to out of service. Work
                already done on it since the last passing check should be reviewed.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="fail-action">Corrective action taken</Label>
            <Textarea
              id="fail-action"
              value={correctiveAction}
              onChange={(e) => setCorrectiveAction(e.target.value)}
              rows={3}
              placeholder="Re-levelled the balance and repeated the check; instrument left out of service pending service visit."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fail-obs">Observation (optional)</Label>
            <Input
              id="fail-obs"
              value={observation}
              onChange={(e) => setObservation(e.target.value)}
              placeholder="Draught shield left open; repeat reading also out"
            />
          </div>

          <label className="flex items-start gap-2.5 rounded-lg border px-3 py-2.5 cursor-pointer">
            <Checkbox
              checked={raiseNc}
              onCheckedChange={(v) => setRaiseNc(v === true)}
              className="mt-0.5"
            />
            <span className="text-sm">
              Raise a nonconformity
              <span className="block text-muted-foreground text-xs mt-0.5">
                Opens a major nonconformity against this instrument so the impact on reported
                results is assessed and closed out.
              </span>
            </span>
          </label>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={busy} className="gap-2">
            {busy && <IconLoader2 className="size-4 animate-spin" />}
            Record failure
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function DefineDialog({
  orgSlug,
  instruments,
  onClose,
  onSaved,
}: {
  orgSlug: string;
  instruments: Instrument[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [equipmentId, setEquipmentId] = React.useState(instruments[0]?.id ?? "");
  const [name, setName] = React.useState("");
  const [kind, setKind] = React.useState<CheckKind>("NUMERIC");
  const [frequency, setFrequency] = React.useState<CheckFrequency>("DAILY");
  const [unit, setUnit] = React.useState("");
  const [target, setTarget] = React.useState("");
  const [tolerance, setTolerance] = React.useState("");
  const [reference, setReference] = React.useState("");
  const [instructions, setInstructions] = React.useState("");
  const [quarantineOnFail, setQuarantineOnFail] = React.useState(true);

  const submit = async () => {
    setBusy(true);
    try {
      const res = await createInstrumentCheckAction({
        orgSlug,
        equipmentId,
        name,
        kind,
        frequency,
        unit: unit || undefined,
        targetValue: kind === "NUMERIC" ? Number(target) : null,
        tolerance: kind === "NUMERIC" ? Number(tolerance) : null,
        referenceStandard: reference || undefined,
        instructions: instructions || undefined,
        quarantineOnFail,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Check defined");
      onClose();
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Define an instrument check</DialogTitle>
          <DialogDescription>
            One check per artefact. The tolerance recorded here is what the system judges every
            reading against &mdash; it is the acceptance criterion an assessor will ask to see.
          </DialogDescription>
        </DialogHeader>

        {instruments.length === 0 ? (
          <p className="text-sm text-muted-foreground py-4">
            No equipment is registered. Register the instrument first, then define its checks.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label>Instrument</Label>
              <Select value={equipmentId} onValueChange={setEquipmentId}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {instruments.map((i) => (
                    <SelectItem key={i.id} value={i.id}>
                      {i.name}
                      {i.serialNumber ? ` — ${i.serialNumber}` : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="check-name">Check</Label>
              <Input
                id="check-name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="200 g check weight"
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label>Type</Label>
                <Select value={kind} onValueChange={(v) => setKind(v as CheckKind)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="NUMERIC">Reading against a tolerance</SelectItem>
                    <SelectItem value="PASS_FAIL">Pass / fail observation</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label>Frequency</Label>
                <Select value={frequency} onValueChange={(v) => setFrequency(v as CheckFrequency)}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DAILY">Every day</SelectItem>
                    <SelectItem value="WEEKDAYS">Weekdays only</SelectItem>
                    <SelectItem value="WEEKLY">Weekly</SelectItem>
                    <SelectItem value="MONTHLY">Monthly</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            {kind === "NUMERIC" && (
              <div className="grid gap-4 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor="check-target">Target value</Label>
                  <Input
                    id="check-target"
                    inputMode="decimal"
                    value={target}
                    onChange={(e) => setTarget(e.target.value)}
                    placeholder="200.000"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="check-tol">Tolerance (±)</Label>
                  <Input
                    id="check-tol"
                    inputMode="decimal"
                    value={tolerance}
                    onChange={(e) => setTolerance(e.target.value)}
                    placeholder="0.003"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="check-unit">Unit</Label>
                  <Input
                    id="check-unit"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value)}
                    placeholder="g"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1.5">
              <Label htmlFor="check-ref">Reference standard</Label>
              <Input
                id="check-ref"
                value={reference}
                onChange={(e) => setReference(e.target.value)}
                placeholder="Class E2 200 g weight, cert. CW-4471"
              />
              <p className="text-xs text-muted-foreground">
                The artefact the instrument is checked against. Without it the reading is not
                traceable to anything.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="check-inst">Instructions (optional)</Label>
              <Textarea
                id="check-inst"
                value={instructions}
                onChange={(e) => setInstructions(e.target.value)}
                rows={2}
                placeholder="Allow 30 minutes warm-up. Close the draught shield before reading."
              />
            </div>

            <div className="flex items-center justify-between rounded-lg border px-4 py-3">
              <div>
                <Label htmlFor="check-quarantine" className="text-sm font-medium">
                  Withdraw from service on failure
                </Label>
                <p className="text-sm text-muted-foreground mt-0.5">
                  Leave on for any instrument whose reading affects a reported result.
                </p>
              </div>
              <Switch
                id="check-quarantine"
                checked={quarantineOnFail}
                onCheckedChange={setQuarantineOnFail}
              />
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button
            onClick={submit}
            disabled={busy || instruments.length === 0}
            className="gap-2"
          >
            {busy && <IconLoader2 className="size-4 animate-spin" />}
            Define check
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function EditDialog({
  orgSlug,
  row,
  onClose,
  onSaved,
}: {
  orgSlug: string;
  row: CheckBoardRow;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [name, setName] = React.useState(row.name);
  const [frequency, setFrequency] = React.useState<CheckFrequency>(row.frequency);
  const [unit, setUnit] = React.useState(row.unit ?? "");
  const [target, setTarget] = React.useState(row.targetValue?.toString() ?? "");
  const [tolerance, setTolerance] = React.useState(row.tolerance?.toString() ?? "");
  const [reference, setReference] = React.useState(row.referenceStandard ?? "");
  const [instructions, setInstructions] = React.useState(row.instructions ?? "");
  const [quarantineOnFail, setQuarantineOnFail] = React.useState(row.quarantineOnFail);
  const [active, setActive] = React.useState(row.active);

  const submit = async () => {
    setBusy(true);
    try {
      const res = await updateInstrumentCheckAction({
        orgSlug,
        id: row.id,
        name,
        frequency,
        unit: unit || null,
        targetValue: row.kind === "NUMERIC" ? Number(target) : null,
        tolerance: row.kind === "NUMERIC" ? Number(tolerance) : null,
        referenceStandard: reference || null,
        instructions: instructions || null,
        quarantineOnFail,
        active,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Check updated");
      onClose();
      onSaved();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Edit check &mdash; {row.equipmentName}</DialogTitle>
          <DialogDescription>
            Retuning a tolerance changes what counts as a pass from now on. Past results keep the
            verdict they were given, and the change is recorded in the audit trail.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="edit-name">Check</Label>
            <Input id="edit-name" value={name} onChange={(e) => setName(e.target.value)} />
          </div>

          <div className="space-y-1.5">
            <Label>Frequency</Label>
            <Select value={frequency} onValueChange={(v) => setFrequency(v as CheckFrequency)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="DAILY">Every day</SelectItem>
                <SelectItem value="WEEKDAYS">Weekdays only</SelectItem>
                <SelectItem value="WEEKLY">Weekly</SelectItem>
                <SelectItem value="MONTHLY">Monthly</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {row.kind === "NUMERIC" && (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="edit-target">Target value</Label>
                <Input
                  id="edit-target"
                  inputMode="decimal"
                  value={target}
                  onChange={(e) => setTarget(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-tol">Tolerance (±)</Label>
                <Input
                  id="edit-tol"
                  inputMode="decimal"
                  value={tolerance}
                  onChange={(e) => setTolerance(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="edit-unit">Unit</Label>
                <Input id="edit-unit" value={unit} onChange={(e) => setUnit(e.target.value)} />
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="edit-ref">Reference standard</Label>
            <Input
              id="edit-ref"
              value={reference}
              onChange={(e) => setReference(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="edit-inst">Instructions</Label>
            <Textarea
              id="edit-inst"
              value={instructions}
              onChange={(e) => setInstructions(e.target.value)}
              rows={2}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border px-4 py-3">
            <Label htmlFor="edit-quarantine" className="text-sm font-medium">
              Withdraw from service on failure
            </Label>
            <Switch
              id="edit-quarantine"
              checked={quarantineOnFail}
              onCheckedChange={setQuarantineOnFail}
            />
          </div>

          <div className="flex items-center justify-between rounded-lg border px-4 py-3">
            <div>
              <Label htmlFor="edit-active" className="text-sm font-medium">
                Active
              </Label>
              <p className="text-sm text-muted-foreground mt-0.5">
                Retiring a check takes it off the board. Its results are kept.
              </p>
            </div>
            <Switch id="edit-active" checked={active} onCheckedChange={setActive} />
          </div>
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

function HistoryDialog({
  orgSlug,
  row,
  onClose,
}: {
  orgSlug: string;
  row: CheckBoardRow;
  onClose: () => void;
}) {
  const [history, setHistory] = React.useState<CheckResultRow[] | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    getCheckHistoryAction(orgSlug, row.id).then((res) => {
      if (cancelled) return;
      if (res.error) {
        toast.error(res.error);
        setHistory([]);
        return;
      }
      if ("history" in res && res.history) setHistory(res.history);
    });
    return () => {
      cancelled = true;
    };
  }, [orgSlug, row.id]);

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {row.name} &mdash; {row.equipmentName}
          </DialogTitle>
          <DialogDescription>
            {criteria(row)}
            {row.referenceStandard ? ` · ${row.referenceStandard}` : ""}
          </DialogDescription>
        </DialogHeader>

        {history === null ? (
          <div className="py-10 text-center">
            <IconLoader2 className="mx-auto size-5 animate-spin text-muted-foreground" />
          </div>
        ) : history.length === 0 ? (
          <p className="py-10 text-center text-sm text-muted-foreground">
            Nothing recorded against this check yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-sm">
              <thead>
                <tr className="border-b">
                  <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Day
                  </th>
                  <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Reading
                  </th>
                  <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Deviation
                  </th>
                  <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    Outcome
                  </th>
                  <th className="px-3 py-2 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground">
                    By
                  </th>
                </tr>
              </thead>
              <tbody>
                {history.map((h) => (
                  <tr key={h.id} className="border-b last:border-b-0 align-top">
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">
                      {h.checkDate}
                      <div className="text-xs text-muted-foreground">
                        {new Date(h.performedAt).toLocaleTimeString(undefined, {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </div>
                    </td>
                    <td className="px-3 py-2 tabular-nums">
                      {h.value !== null ? `${h.value}${row.unit ? ` ${row.unit}` : ""}` : "—"}
                    </td>
                    <td className="px-3 py-2 tabular-nums text-muted-foreground">
                      {h.deviation !== null
                        ? `${h.deviation > 0 ? "+" : ""}${Number(h.deviation.toFixed(6))}`
                        : "—"}
                    </td>
                    <td className="px-3 py-2">
                      <Badge
                        variant="outline"
                        className={cn(
                          "text-[10px]",
                          h.outcome === "PASS" &&
                            "bg-emerald-500/10 text-emerald-600 border-emerald-500/25",
                          h.outcome === "MARGINAL" &&
                            "bg-amber-500/10 text-amber-600 border-amber-500/25",
                          h.outcome === "FAIL" && "bg-red-500/10 text-red-600 border-red-500/25",
                        )}
                      >
                        {h.outcome}
                      </Badge>
                      {h.quarantined && (
                        <div className="text-[11px] text-red-600 mt-1">Withdrawn from service</div>
                      )}
                      {h.correctiveAction && (
                        <div className="text-xs text-muted-foreground mt-1 max-w-sm">
                          {h.correctiveAction}
                        </div>
                      )}
                      {h.observation && (
                        <div className="text-xs text-muted-foreground mt-1 max-w-sm">
                          {h.observation}
                        </div>
                      )}
                    </td>
                    <td className="px-3 py-2 text-muted-foreground whitespace-nowrap">
                      {h.performedByName ?? "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ReleaseDialog({
  orgSlug,
  instrument,
  onClose,
  onReleased,
}: {
  orgSlug: string;
  instrument: { id: string; name: string };
  onClose: () => void;
  onReleased: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [reason, setReason] = React.useState("");

  const submit = async () => {
    setBusy(true);
    try {
      const res = await returnInstrumentToServiceAction({
        orgSlug,
        equipmentId: instrument.id,
        reason,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Instrument returned to service");
      onClose();
      onReleased();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Return {instrument.name} to service</DialogTitle>
          <DialogDescription>
            A passing check shows the instrument reads true again. It does not show that the work
            done on it in between was sound &mdash; that judgement is yours, and it is recorded
            under your name.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-1.5">
          <Label htmlFor="release-reason">Reason</Label>
          <Textarea
            id="release-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            placeholder="Balance re-levelled and re-checked against the 200 g weight; three consecutive readings within tolerance. No results were reported on this instrument during the affected period."
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy} className="gap-2">
            {busy && <IconLoader2 className="size-4 animate-spin" />}
            Return to service
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
