"use client";

import * as React from "react";
import {
  IconCertificate,
  IconAlertTriangle,
  IconCircleCheck,
  IconClock,
  IconLoader2,
  IconBan,
  IconSettings,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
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
  recordCalibrationAction,
  setCalibrationScheduleAction,
  type CalibrationResult,
} from "@/src/lib/actions/calibration";

interface Instrument {
  id: string;
  name: string;
  model: string | null;
  serialNumber: string | null;
  location: string | null;
  status: string;
  requiresCalibration: boolean;
  calibrationIntervalMonths: number | null;
  lastCalibrationDate: Date | null;
  nextCalibrationDate: Date | null;
  calibrationState: "NOT_REQUIRED" | "UNSCHEDULED" | "OVERDUE" | "DUE_SOON" | "IN_CALIBRATION";
  daysUntilDue: number | null;
}

interface Props {
  orgSlug: string;
  instruments: Instrument[];
  canManage: boolean;
}

const STATE_META = {
  OVERDUE: {
    label: "Overdue",
    className: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/25",
    Icon: IconAlertTriangle,
  },
  DUE_SOON: {
    label: "Due soon",
    className: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/25",
    Icon: IconClock,
  },
  IN_CALIBRATION: {
    label: "In calibration",
    className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
    Icon: IconCircleCheck,
  },
  UNSCHEDULED: {
    label: "Not scheduled",
    className: "bg-orange-500/10 text-orange-600 dark:text-orange-400 border-orange-500/25",
    Icon: IconAlertTriangle,
  },
  NOT_REQUIRED: {
    label: "Not required",
    className: "bg-slate-500/10 text-slate-500 border-slate-500/25",
    Icon: IconBan,
  },
} as const;

const fmt = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "—");

export function CalibrationView({ orgSlug, instruments, canManage }: Props) {
  const [recording, setRecording] = React.useState<Instrument | null>(null);
  const [scheduling, setScheduling] = React.useState<Instrument | null>(null);

  const stats = React.useMemo(
    () => ({
      requiring: instruments.filter((i) => i.requiresCalibration).length,
      inCal: instruments.filter((i) => i.calibrationState === "IN_CALIBRATION").length,
      overdue: instruments.filter((i) => i.calibrationState === "OVERDUE").length,
      dueSoon: instruments.filter((i) => i.calibrationState === "DUE_SOON").length,
      quarantined: instruments.filter((i) => i.status === "OUT_OF_SERVICE").length,
    }),
    [instruments],
  );

  // Anything needing attention floats to the top; the rest keeps due-date order.
  const ordered = React.useMemo(() => {
    const rank: Record<Instrument["calibrationState"], number> = {
      OVERDUE: 0,
      UNSCHEDULED: 1,
      DUE_SOON: 2,
      IN_CALIBRATION: 3,
      NOT_REQUIRED: 4,
    };
    return [...instruments].sort((a, b) => rank[a.calibrationState] - rank[b.calibrationState]);
  }, [instruments]);

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1400px] mx-auto w-full">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Calibration schedule</h1>
        <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
          ISO/IEC 17025 §6.4. Instruments whose measurements affect reported results must be
          calibrated on a defined interval, traceable to a reference standard. A failed calibration
          takes the instrument out of service automatically.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-5">
        <Stat label="Requiring calibration" value={stats.requiring} />
        <Stat label="In calibration" value={stats.inCal} tone="ok" />
        <Stat label="Overdue" value={stats.overdue} tone={stats.overdue > 0 ? "bad" : undefined} />
        <Stat label="Due within 30 days" value={stats.dueSoon} tone={stats.dueSoon > 0 ? "warn" : undefined} />
        <Stat
          label="Out of service"
          value={stats.quarantined}
          tone={stats.quarantined > 0 ? "bad" : undefined}
        />
      </div>

      {stats.overdue > 0 && (
        <Card className="border-red-500/30 bg-red-500/[0.03]">
          <CardContent className="flex items-start gap-3 py-4">
            <IconAlertTriangle className="size-5 mt-0.5 shrink-0 text-red-500" />
            <div>
              <p className="font-medium text-sm">
                {stats.overdue} instrument{stats.overdue === 1 ? " is" : "s are"} out of calibration.
              </p>
              <p className="text-sm text-muted-foreground mt-0.5">
                Results produced on an out-of-calibration instrument are challengeable. Calibrate or
                withdraw them from service.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {instruments.length === 0 ? (
        <Card>
          <CardContent className="py-12 text-center">
            <IconCertificate className="mx-auto size-8 text-muted-foreground/50" />
            <p className="font-medium mt-3">No equipment registered.</p>
            <p className="text-sm text-muted-foreground mt-1">
              Register instruments in the equipment module, then set their calibration interval here.
            </p>
          </CardContent>
        </Card>
      ) : (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Instruments</CardTitle>
            <CardDescription>Ordered so that anything needing attention appears first.</CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-sm">
                <thead>
                  <tr className="border-b">
                    <Th>Instrument</Th>
                    <Th>Interval</Th>
                    <Th>Last calibrated</Th>
                    <Th>Next due</Th>
                    <Th>State</Th>
                    {canManage && <Th className="text-right">Actions</Th>}
                  </tr>
                </thead>
                <tbody>
                  {ordered.map((i) => {
                    const meta = STATE_META[i.calibrationState];
                    return (
                      <tr key={i.id} className="border-b last:border-b-0">
                        <td className="px-4 py-3">
                          <div className="font-medium">{i.name}</div>
                          <div className="text-xs text-muted-foreground">
                            {[i.model, i.serialNumber && `S/N ${i.serialNumber}`, i.location]
                              .filter(Boolean)
                              .join(" · ") || "—"}
                          </div>
                          {i.status === "OUT_OF_SERVICE" && (
                            <Badge variant="outline" className="mt-1 text-[10px] border-red-500/30 text-red-500">
                              Out of service
                            </Badge>
                          )}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">
                          {i.calibrationIntervalMonths ? `${i.calibrationIntervalMonths} months` : "—"}
                        </td>
                        <td className="px-4 py-3 text-muted-foreground">{fmt(i.lastCalibrationDate)}</td>
                        <td className="px-4 py-3">
                          <span className={cn(i.calibrationState === "OVERDUE" && "text-red-500 font-medium")}>
                            {fmt(i.nextCalibrationDate)}
                          </span>
                          {i.daysUntilDue !== null && i.requiresCalibration && (
                            <div className="text-xs text-muted-foreground">
                              {i.daysUntilDue < 0
                                ? `${Math.abs(i.daysUntilDue)} days overdue`
                                : `in ${i.daysUntilDue} days`}
                            </div>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <Badge variant="outline" className={cn("text-[10px] gap-1", meta.className)}>
                            <meta.Icon className="size-3" />
                            {meta.label}
                          </Badge>
                        </td>
                        {canManage && (
                          <td className="px-4 py-3">
                            <div className="flex justify-end gap-1.5">
                              <Button variant="ghost" size="sm" onClick={() => setScheduling(i)}>
                                <IconSettings className="size-3.5" />
                              </Button>
                              <Button
                                variant="outline"
                                size="sm"
                                onClick={() => setRecording(i)}
                                disabled={!i.requiresCalibration}
                              >
                                Record calibration
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {recording && (
        <RecordDialog orgSlug={orgSlug} instrument={recording} onClose={() => setRecording(null)} />
      )}
      {scheduling && (
        <ScheduleDialog orgSlug={orgSlug} instrument={scheduling} onClose={() => setScheduling(null)} />
      )}
    </div>
  );
}

function Th({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <th
      className={cn(
        "px-4 py-3 text-left text-xs font-medium uppercase tracking-wider text-muted-foreground",
        className,
      )}
    >
      {children}
    </th>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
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

function RecordDialog({
  orgSlug,
  instrument,
  onClose,
}: {
  orgSlug: string;
  instrument: Instrument;
  onClose: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [performedAt, setPerformedAt] = React.useState(new Date().toISOString().slice(0, 10));
  const [result, setResult] = React.useState<CalibrationResult>("PASS");
  const [performedByExternal, setPerformedByExternal] = React.useState("");
  const [certificateNumber, setCertificateNumber] = React.useState("");
  const [traceableTo, setTraceableTo] = React.useState("");
  const [uncertainty, setUncertainty] = React.useState("");
  const [tolerance, setTolerance] = React.useState("");
  const [asFound, setAsFound] = React.useState("");
  const [asLeft, setAsLeft] = React.useState("");
  const [notes, setNotes] = React.useState("");

  const submit = async () => {
    setBusy(true);
    try {
      const res = await recordCalibrationAction({
        orgSlug,
        equipmentId: instrument.id,
        performedAt,
        result,
        performedByExternal: performedByExternal || undefined,
        certificateNumber: certificateNumber || undefined,
        traceableTo: traceableTo || undefined,
        measurementUncertainty: uncertainty || undefined,
        toleranceSpec: tolerance || undefined,
        asFoundCondition: asFound || undefined,
        asLeftCondition: asLeft || undefined,
        notes: notes || undefined,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Calibration recorded", {
        description: res.quarantined
          ? "The instrument has been taken out of service following the failed result."
          : undefined,
      });
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Record calibration &mdash; {instrument.name}</DialogTitle>
          <DialogDescription>
            The certificate number, reference standard and uncertainty are what demonstrate
            metrological traceability. An assessor will ask for all three.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cal-date">Performed on</Label>
              <Input
                id="cal-date"
                type="date"
                value={performedAt}
                onChange={(e) => setPerformedAt(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label>Result</Label>
              <Select value={result} onValueChange={(v) => setResult(v as CalibrationResult)}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="PASS">Pass</SelectItem>
                  <SelectItem value="PASS_WITH_ADJUSTMENT">Pass with adjustment</SelectItem>
                  <SelectItem value="LIMITED_USE">Limited use</SelectItem>
                  <SelectItem value="FAIL">Fail — withdraw from service</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {result === "FAIL" && (
            <div className="flex items-start gap-2 rounded-lg border border-red-500/25 bg-red-500/[0.05] px-3 py-2.5">
              <IconAlertTriangle className="size-4 mt-0.5 shrink-0 text-red-500" />
              <p className="text-sm">
                Recording a failure will set this instrument to <strong>out of service</strong>.
                Consider also raising a nonconformity to assess results produced since the last
                successful calibration.
              </p>
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="cal-by">Performed by (calibrating body)</Label>
            <Input
              id="cal-by"
              value={performedByExternal}
              onChange={(e) => setPerformedByExternal(e.target.value)}
              placeholder="National Metrology Institute — accreditation no. 1234"
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cal-cert">Certificate number</Label>
              <Input
                id="cal-cert"
                value={certificateNumber}
                onChange={(e) => setCertificateNumber(e.target.value)}
                placeholder="CERT-2026-00841"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cal-trace">Traceable to</Label>
              <Input
                id="cal-trace"
                value={traceableTo}
                onChange={(e) => setTraceableTo(e.target.value)}
                placeholder="SI via NMI reference standard RS-04"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cal-unc">Measurement uncertainty</Label>
              <Input
                id="cal-unc"
                value={uncertainty}
                onChange={(e) => setUncertainty(e.target.value)}
                placeholder="±0.2 °C (k=2)"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cal-tol">Tolerance specification</Label>
              <Input
                id="cal-tol"
                value={tolerance}
                onChange={(e) => setTolerance(e.target.value)}
                placeholder="±0.5 °C"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="cal-found">As-found condition</Label>
              <Input
                id="cal-found"
                value={asFound}
                onChange={(e) => setAsFound(e.target.value)}
                placeholder="Within tolerance"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="cal-left">As-left condition</Label>
              <Input
                id="cal-left"
                value={asLeft}
                onChange={(e) => setAsLeft(e.target.value)}
                placeholder="Within tolerance, no adjustment"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="cal-notes">Notes (optional)</Label>
            <Textarea
              id="cal-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={2}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy} className="gap-2">
            {busy && <IconLoader2 className="size-4 animate-spin" />}
            Record calibration
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ScheduleDialog({
  orgSlug,
  instrument,
  onClose,
}: {
  orgSlug: string;
  instrument: Instrument;
  onClose: () => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const [requires, setRequires] = React.useState(instrument.requiresCalibration);
  const [interval, setInterval] = React.useState(
    String(instrument.calibrationIntervalMonths ?? 12),
  );
  const [nextDue, setNextDue] = React.useState(
    instrument.nextCalibrationDate ? fmt(instrument.nextCalibrationDate) : "",
  );

  const submit = async () => {
    setBusy(true);
    try {
      const res = await setCalibrationScheduleAction({
        orgSlug,
        equipmentId: instrument.id,
        requiresCalibration: requires,
        calibrationIntervalMonths: requires ? Number(interval) : null,
        nextCalibrationDate: requires && nextDue ? nextDue : null,
      });
      if (res.error) {
        toast.error(res.error);
        return;
      }
      toast.success("Calibration schedule updated");
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(v) => !v && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Calibration schedule &mdash; {instrument.name}</DialogTitle>
          <DialogDescription>
            Set this for any instrument whose measurements affect a reported result.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <div className="flex items-center justify-between rounded-lg border px-4 py-3">
            <div>
              <Label htmlFor="requires-cal" className="text-sm font-medium">
                Requires calibration
              </Label>
              <p className="text-sm text-muted-foreground mt-0.5">
                Include this instrument in the calibration schedule.
              </p>
            </div>
            <Switch id="requires-cal" checked={requires} onCheckedChange={setRequires} />
          </div>

          {requires && (
            <>
              <div className="space-y-1.5">
                <Label>Interval</Label>
                <Select value={interval} onValueChange={setInterval}>
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="3">Every 3 months</SelectItem>
                    <SelectItem value="6">Every 6 months</SelectItem>
                    <SelectItem value="12">Annually</SelectItem>
                    <SelectItem value="24">Every 2 years</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="next-due">Next calibration due</Label>
                <Input
                  id="next-due"
                  type="date"
                  value={nextDue}
                  onChange={(e) => setNextDue(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Recording a calibration recalculates this automatically from the interval.
                </p>
              </div>
            </>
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
