"use client";

import * as React from "react";
import {
  IconThermometer,
  IconDroplet,
  IconWind,
  IconAlertTriangle,
  IconCheck,
  IconTrash,
  IconPencil,
  IconX,
} from "@tabler/icons-react";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Separator } from "@/components/ui/separator";
import { toast } from "sonner";
import { format } from "date-fns";
import { CreateEnvironmentDialog } from "./create-environment-dialog";
import {
  logReadingAction,
  acknowledgeAlertAction,
  deleteEnvironmentAction,
} from "@/src/lib/actions/monitoring";
import type { MonitorParameter } from "@/src/lib/db/schema";

// ─── Types ────────────────────────────────────────────────────────────────────

type MonitorAlert = {
  id: string;
  parameter: string;
  value: string;
  threshold: string;
  direction: string;
  acknowledged: boolean;
  createdAt: Date;
  acknowledgedAt?: Date | null;
};

type MonitorReading = {
  id: string;
  parameter: string;
  value: string;
  unit: string;
  recordedAt: Date;
  isAlert: boolean;
};

type EnvironmentDetail = {
  id: string;
  name: string;
  location?: string | null;
  description?: string | null;
  parameters: MonitorParameter[];
  isActive: boolean;
  readings?: MonitorReading[];
  alerts?: MonitorAlert[];
};

// ─── Sparkline ────────────────────────────────────────────────────────────────

function Sparkline({
  readings,
  parameter,
  unit,
}: {
  readings: MonitorReading[];
  parameter: string;
  unit: string;
}) {
  const filtered = readings
    .filter((r) => r.parameter.toLowerCase() === parameter.toLowerCase())
    .slice(0, 24)
    .reverse();

  if (filtered.length < 2) {
    return (
      <div className="h-10 flex items-center text-xs text-muted-foreground">
        Not enough data
      </div>
    );
  }

  const values = filtered.map((r) => parseFloat(r.value)).filter((v) => !isNaN(v));
  if (values.length < 2) return null;

  const min = Math.min(...values);
  const max = Math.max(...values);
  const range = max - min || 1;

  const W = 120;
  const H = 32;
  const step = W / (values.length - 1);

  const points = values
    .map((v, i) => {
      const x = i * step;
      const y = H - ((v - min) / range) * H;
      return `${x},${y}`;
    })
    .join(" ");

  return (
    <svg
      width={W}
      height={H}
      viewBox={`0 0 ${W} ${H}`}
      className="overflow-visible"
      aria-label={`Sparkline for ${parameter}`}
    >
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
        className="text-primary"
      />
    </svg>
  );
}

// ─── Status dot helper ────────────────────────────────────────────────────────

function getParamStatus(
  value: string,
  param: MonitorParameter,
): "green" | "yellow" | "red" | "none" {
  const num = parseFloat(value);
  if (isNaN(num)) return "none";
  if (!param.alertEnabled) return "green";

  const { minThreshold, maxThreshold } = param;

  if (maxThreshold !== undefined && num > maxThreshold) return "red";
  if (minThreshold !== undefined && num < minThreshold) return "red";

  const tenPct = (v: number) => v * 0.1;
  if (maxThreshold !== undefined && num > maxThreshold - tenPct(maxThreshold)) return "yellow";
  if (minThreshold !== undefined && num < minThreshold + tenPct(minThreshold)) return "yellow";

  return "green";
}

const STATUS_DOT: Record<string, string> = {
  green: "bg-green-500",
  yellow: "bg-yellow-400",
  red: "bg-red-500",
  none: "bg-muted",
};

// ─── Log reading inline form ──────────────────────────────────────────────────

function LogReadingForm({
  environment,
  orgSlug,
  onLogged,
}: {
  environment: EnvironmentDetail;
  orgSlug: string;
  onLogged: () => void;
}) {
  const params = environment.parameters;
  const [values, setValues] = React.useState<Record<string, string>>(() =>
    Object.fromEntries(params.map((p) => [p.name, ""])),
  );
  const [saving, setSaving] = React.useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const readings = params
      .filter((p) => values[p.name]?.trim() !== "")
      .map((p) => ({ parameter: p.name, value: values[p.name].trim(), unit: p.unit }));

    if (readings.length === 0) {
      toast.error("Enter at least one reading value");
      return;
    }

    setSaving(true);
    try {
      const result = await logReadingAction(orgSlug, environment.id, readings);
      if (result.error) {
        toast.error(result.error);
      } else {
        toast.success("Readings logged");
        setValues(Object.fromEntries(params.map((p) => [p.name, ""])));
        onLogged();
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <div className="grid grid-cols-2 gap-3">
        {params.map((p) => (
          <div key={p.name} className="space-y-1">
            <Label className="text-xs">
              {p.name} ({p.unit})
            </Label>
            <Input
              type="number"
              step="any"
              placeholder={`Enter ${p.unit}`}
              value={values[p.name] ?? ""}
              onChange={(e) => setValues((v) => ({ ...v, [p.name]: e.target.value }))}
              className="h-8 text-sm"
            />
          </div>
        ))}
      </div>
      <Button type="submit" size="sm" disabled={saving}>
        {saving ? "Logging..." : "Log Reading"}
      </Button>
    </form>
  );
}

// ─── Main component ───────────────────────────────────────────────────────────

interface EnvironmentDetailSheetProps {
  environment: EnvironmentDetail;
  orgSlug: string;
  onClose: () => void;
  onUpdated: (env: any) => void;
  onDeleted: (id: string) => void;
  stats?: Record<
    string,
    { min: number; max: number; avg: number; current: string; unit: string; count: number }
  >;
  readings?: MonitorReading[];
}

export function EnvironmentDetailSheet({
  environment: initialEnv,
  orgSlug,
  onClose,
  onUpdated,
  onDeleted,
  stats = {},
  readings = [],
}: EnvironmentDetailSheetProps) {
  const [environment, setEnvironment] = React.useState(initialEnv);
  const [editOpen, setEditOpen] = React.useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);
  const [localAlerts, setLocalAlerts] = React.useState<MonitorAlert[]>(
    (initialEnv.alerts ?? []) as MonitorAlert[],
  );

  React.useEffect(() => {
    setEnvironment(initialEnv);
    setLocalAlerts((initialEnv.alerts ?? []) as MonitorAlert[]);
  }, [initialEnv]);

  const handleAcknowledge = async (alertId: string) => {
    const result = await acknowledgeAlertAction(alertId, orgSlug);
    if (result.error) {
      toast.error(result.error);
    } else {
      setLocalAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId ? { ...a, acknowledged: true, acknowledgedAt: new Date() } : a,
        ),
      );
      toast.success("Alert acknowledged");
    }
  };

  const handleDelete = async () => {
    setDeleting(true);
    const result = await deleteEnvironmentAction(environment.id, orgSlug);
    setDeleting(false);
    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success("Environment deleted");
      onDeleted(environment.id);
      onClose();
    }
  };

  const unacknowledgedAlerts = localAlerts.filter((a) => !a.acknowledged);
  const allAlerts = localAlerts;

  return (
    <>
      <Sheet open onOpenChange={(o) => !o && onClose()}>
        <SheetContent className="w-full sm:max-w-2xl overflow-y-auto">
          <SheetHeader className="pb-4">
            <div className="flex items-start justify-between">
              <div>
                <SheetTitle className="text-xl">{environment.name}</SheetTitle>
                {environment.location && (
                  <p className="text-sm text-muted-foreground mt-0.5">
                    {environment.location}
                  </p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => setEditOpen(true)}
                >
                  <IconPencil className="h-3.5 w-3.5 mr-1" />
                  Edit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-destructive border-destructive/30 hover:bg-destructive/10"
                  onClick={() => setDeleteDialogOpen(true)}
                >
                  <IconTrash className="h-3.5 w-3.5 mr-1" />
                  Delete
                </Button>
              </div>
            </div>
            {environment.description && (
              <p className="text-sm text-muted-foreground">{environment.description}</p>
            )}
            <Badge
              variant={environment.isActive ? "default" : "secondary"}
              className="w-fit"
            >
              {environment.isActive ? "Active" : "Inactive"}
            </Badge>
          </SheetHeader>

          <div className="space-y-6">
            {/* Parameters & Stats */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                Parameters (24h)
              </p>
              {environment.parameters.length === 0 ? (
                <p className="text-sm text-muted-foreground">No parameters defined.</p>
              ) : (
                <div className="space-y-3">
                  {environment.parameters.map((param) => {
                    const s = stats[param.name];
                    const currentValue = s?.current ?? "—";
                    const status = s ? getParamStatus(currentValue, param) : "none";

                    return (
                      <div
                        key={param.name}
                        className="flex items-center gap-4 p-3 rounded-lg border border-border bg-[var(--surface-1)]"
                      >
                        <div className="flex items-center gap-2 min-w-[140px]">
                          <span
                            className={`h-2.5 w-2.5 rounded-full shrink-0 ${STATUS_DOT[status]}`}
                          />
                          <span className="text-sm font-medium">{param.name}</span>
                        </div>

                        <div className="flex-1">
                          <div className="text-xl font-bold tabular-nums">
                            {currentValue !== "—"
                              ? `${currentValue} ${param.unit}`
                              : "—"}
                          </div>
                          {s && (
                            <div className="text-xs text-muted-foreground">
                              Min {s.min.toFixed(1)} · Avg {s.avg.toFixed(1)} · Max{" "}
                              {s.max.toFixed(1)} {param.unit}
                            </div>
                          )}
                        </div>

                        <Sparkline
                          readings={readings}
                          parameter={param.name}
                          unit={param.unit}
                        />

                        {param.alertEnabled && (
                          <div className="text-xs text-muted-foreground whitespace-nowrap">
                            {param.minThreshold !== undefined && `≥${param.minThreshold}`}
                            {param.minThreshold !== undefined &&
                              param.maxThreshold !== undefined &&
                              " "}
                            {param.maxThreshold !== undefined && `≤${param.maxThreshold}`}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <Separator />

            {/* Log Reading */}
            {environment.parameters.length > 0 && (
              <div>
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                  Log Reading
                </p>
                <LogReadingForm
                  environment={environment}
                  orgSlug={orgSlug}
                  onLogged={() => {}}
                />
              </div>
            )}

            <Separator />

            {/* Alert history */}
            <div>
              <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">
                Alert History
                {unacknowledgedAlerts.length > 0 && (
                  <Badge variant="destructive" className="ml-2 text-[10px]">
                    {unacknowledgedAlerts.length} unack.
                  </Badge>
                )}
              </p>

              {allAlerts.length === 0 ? (
                <p className="text-sm text-muted-foreground">No alerts recorded.</p>
              ) : (
                <div className="rounded-md border border-border">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Parameter</TableHead>
                        <TableHead>Value</TableHead>
                        <TableHead>Threshold</TableHead>
                        <TableHead>Direction</TableHead>
                        <TableHead>Time</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {allAlerts.map((alert) => (
                        <TableRow key={alert.id} className="hover:bg-muted/20">
                          <TableCell className="font-medium text-sm">
                            {alert.parameter}
                          </TableCell>
                          <TableCell className="text-sm">{alert.value}</TableCell>
                          <TableCell className="text-sm">{alert.threshold}</TableCell>
                          <TableCell>
                            <Badge
                              variant="outline"
                              className={
                                alert.direction === "above"
                                  ? "border-red-500/30 text-red-600 bg-red-500/10 text-xs"
                                  : "border-blue-500/30 text-blue-600 bg-blue-500/10 text-xs"
                              }
                            >
                              {alert.direction === "above" ? "↑ Above" : "↓ Below"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">
                            {format(new Date(alert.createdAt), "PP p")}
                          </TableCell>
                          <TableCell>
                            {alert.acknowledged ? (
                              <Badge
                                variant="outline"
                                className="text-xs border-green-500/30 text-green-600 bg-green-500/10"
                              >
                                <IconCheck className="h-3 w-3 mr-1" />
                                Ack&apos;d
                              </Badge>
                            ) : (
                              <Button
                                variant="outline"
                                size="sm"
                                className="h-7 text-xs"
                                onClick={() => handleAcknowledge(alert.id)}
                              >
                                Acknowledge
                              </Button>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </div>
          </div>
        </SheetContent>
      </Sheet>

      {/* Edit dialog */}
      <CreateEnvironmentDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        orgSlug={orgSlug}
        initial={environment}
        onSave={(updated) => {
          setEnvironment((e) => ({ ...e, ...updated }));
          onUpdated(updated);
          setEditOpen(false);
        }}
      />

      {/* Delete confirm */}
      <AlertDialog
        open={deleteDialogOpen}
        onOpenChange={(o) => !o && setDeleteDialogOpen(false)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Environment?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete &ldquo;{environment.name}&rdquo; and all its
              readings and alerts.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} disabled={deleting}>
              {deleting ? "Deleting..." : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
