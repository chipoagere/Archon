"use client";

import * as React from "react";
import {
  IconActivity,
  IconAlertTriangle,
  IconThermometer,
  IconChartBar,
  IconPlus,
  IconDownload,
  IconX,
  IconCheck,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { toast } from "sonner";
import { Separator } from "@/components/ui/separator";
import { DeviceManager } from "./device-manager";
import { CreateEnvironmentDialog } from "./create-environment-dialog";
import { EnvironmentDetailSheet } from "./environment-detail";
import { acknowledgeAlertAction } from "@/src/lib/actions/monitoring";
import type { MonitorParameter } from "@/src/lib/db/schema";

// ─── Types ────────────────────────────────────────────────────────────────────

type AlertItem = {
  id: string;
  parameter: string;
  value: string;
  threshold: string;
  direction: string;
  acknowledged: boolean;
  createdAt: Date;
  acknowledgedAt?: Date | null;
  environment: { id: string; name: string; location?: string | null };
};

type MonitorReading = {
  id: string;
  parameter: string;
  value: string;
  unit: string;
  recordedAt: Date;
  isAlert: boolean;
};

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

type MonitorEnvironmentWithStats = {
  id: string;
  name: string;
  location?: string | null;
  description?: string | null;
  parameters: MonitorParameter[];
  isActive: boolean;
  alerts?: MonitorAlert[];
  readings?: MonitorReading[];
};

// ─── Threshold status helper ──────────────────────────────────────────────────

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

  const tenPct = (v: number) => Math.abs(v * 0.1);
  if (maxThreshold !== undefined && num > maxThreshold - tenPct(maxThreshold)) return "yellow";
  if (minThreshold !== undefined && num < minThreshold + tenPct(Math.abs(minThreshold))) return "yellow";

  return "green";
}

const STATUS_DOT: Record<string, string> = {
  green: "bg-green-500",
  yellow: "bg-yellow-400",
  red: "bg-red-500",
  none: "bg-muted-foreground/30",
};

// ─── Stat card ────────────────────────────────────────────────────────────────

function StatCard({
  icon: Icon,
  label,
  value,
  className,
}: {
  icon: React.ElementType;
  label: string;
  value: number | string;
  className?: string;
}) {
  return (
    <Card className={className}>
      <CardContent className="flex items-center gap-4 py-4">
        <div className="p-2 rounded-lg bg-primary/10">
          <Icon className="h-5 w-5 text-primary" />
        </div>
        <div>
          <p className="text-xs text-muted-foreground">{label}</p>
          <p className="text-2xl font-bold tabular-nums">{value}</p>
        </div>
      </CardContent>
    </Card>
  );
}

// ─── Environment card ─────────────────────────────────────────────────────────

function EnvironmentCard({
  env,
  onSelect,
}: {
  env: MonitorEnvironmentWithStats;
  onSelect: () => void;
}) {
  const alertCount = env.alerts?.filter((a) => !a.acknowledged).length ?? 0;

  return (
    <button
      type="button"
      onClick={onSelect}
      className="text-left w-full p-4 rounded-lg border border-border bg-background hover:border-primary/50 hover:shadow-sm transition-all"
    >
      <div className="flex items-start justify-between gap-2 mb-3">
        <div className="min-w-0">
          <p className="font-semibold truncate">{env.name}</p>
          {env.location && (
            <p className="text-xs text-muted-foreground truncate">{env.location}</p>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {alertCount > 0 && (
            <Badge
              variant="destructive"
              className="text-[10px] px-1.5 py-0 h-4"
            >
              {alertCount} alert{alertCount !== 1 ? "s" : ""}
            </Badge>
          )}
          <span
            className={`h-2 w-2 rounded-full ${env.isActive ? "bg-green-500" : "bg-muted-foreground/40"}`}
          />
        </div>
      </div>

      {env.parameters.length === 0 ? (
        <p className="text-xs text-muted-foreground italic">No parameters configured</p>
      ) : (
        <div className="flex flex-wrap gap-1.5">
          {env.parameters.map((param) => {
            // Find the latest reading for this param
            const latest = env.readings
              ?.filter((r) => r.parameter.toLowerCase() === param.name.toLowerCase())
              .sort(
                (a, b) =>
                  new Date(b.recordedAt).getTime() - new Date(a.recordedAt).getTime(),
              )[0];

            const currentValue = latest?.value ?? "—";
            const status = latest ? getParamStatus(currentValue, param) : "none";

            return (
              <div
                key={param.name}
                className="flex items-center gap-1 px-2 py-1 rounded-full bg-muted/50 text-xs"
              >
                <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${STATUS_DOT[status]}`} />
                <span className="font-medium">{param.name}</span>
                {latest && (
                  <span className="text-muted-foreground">
                    {currentValue} {param.unit}
                  </span>
                )}
              </div>
            );
          })}
        </div>
      )}
    </button>
  );
}

// ─── Export CSV helper ────────────────────────────────────────────────────────

function exportReadingsCSV(environments: MonitorEnvironmentWithStats[]) {
  const rows: string[][] = [["Environment", "Parameter", "Value", "Unit", "Recorded At", "Alert"]];
  for (const env of environments) {
    for (const r of env.readings ?? []) {
      rows.push([
        env.name,
        r.parameter,
        r.value,
        r.unit,
        new Date(r.recordedAt).toISOString(),
        r.isAlert ? "Yes" : "No",
      ]);
    }
  }
  const csv = rows.map((r) => r.map((c) => `"${c}"`).join(",")).join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `monitor-readings-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

// ─── Main component ───────────────────────────────────────────────────────────

interface MonitoringViewProps {
  environments: MonitorEnvironmentWithStats[];
  alerts: AlertItem[];
  readingsToday: number;
  orgSlug: string;
  organizationId: string;
}

export function MonitoringView({
  environments: initialEnvironments,
  alerts: initialAlerts,
  readingsToday,
  orgSlug,
  organizationId,
}: MonitoringViewProps) {
  const [environments, setEnvironments] = React.useState(initialEnvironments);
  const [alerts, setAlerts] = React.useState(initialAlerts);
  const [alertBannerDismissed, setAlertBannerDismissed] = React.useState(false);
  const [createOpen, setCreateOpen] = React.useState(false);
  const [selectedEnv, setSelectedEnv] = React.useState<MonitorEnvironmentWithStats | null>(null);

  const unacknowledgedAlerts = alerts.filter((a) => !a.acknowledged);

  const handleAcknowledge = async (alertId: string) => {
    const result = await acknowledgeAlertAction(alertId, orgSlug);
    if (result.error) {
      toast.error(result.error);
    } else {
      setAlerts((prev) =>
        prev.map((a) =>
          a.id === alertId ? { ...a, acknowledged: true, acknowledgedAt: new Date() } : a,
        ),
      );
      toast.success("Alert acknowledged");
    }
  };

  const handleEnvCreated = (env: any) => {
    setEnvironments((prev) => [{ ...env, alerts: [], readings: [] }, ...prev]);
  };

  const handleEnvUpdated = (updated: any) => {
    setEnvironments((prev) =>
      prev.map((e) =>
        e.id === updated.id ? { ...e, ...updated } : e,
      ),
    );
    if (selectedEnv?.id === updated.id) {
      setSelectedEnv((prev) => (prev ? { ...prev, ...updated } : prev));
    }
  };

  const handleEnvDeleted = (id: string) => {
    setEnvironments((prev) => prev.filter((e) => e.id !== id));
    if (selectedEnv?.id === id) setSelectedEnv(null);
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5 animate-fade-up">
      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">Environmental Monitoring</h1>
          <p className="text-sm text-muted-foreground">
            Temperature, humidity and other parameters — entered by hand, or reported
            automatically by connected sensors.
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button
            variant="outline"
            size="sm"
            onClick={() => exportReadingsCSV(environments)}
          >
            <IconDownload className="h-4 w-4 mr-1.5" />
            Export CSV
          </Button>
          {/* Kept for a lab that logs readings by hand, but no longer the way
              in: a sensor creates its own environment when it first reports. */}
          <Button variant="outline" size="sm" onClick={() => setCreateOpen(true)}>
            <IconPlus className="h-4 w-4 mr-1" />
            Manual environment
          </Button>
        </div>
      </div>

      <DeviceManager orgSlug={orgSlug} />

      <Separator />

      {/* Summary stats */}
      <div className="grid grid-cols-3 gap-4">
        <StatCard icon={IconActivity} label="Total Environments" value={environments.length} />
        <StatCard
          icon={IconAlertTriangle}
          label="Active Alerts"
          value={unacknowledgedAlerts.length}
          className={unacknowledgedAlerts.length > 0 ? "border-destructive/50" : ""}
        />
        <StatCard icon={IconChartBar} label="Readings Today" value={readingsToday} />
      </div>

      {/* Alert banner */}
      {unacknowledgedAlerts.length > 0 && !alertBannerDismissed && (
        <div className="flex flex-col gap-2 p-4 rounded-lg border border-destructive/40 bg-destructive/5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-destructive font-medium text-sm">
              <IconAlertTriangle className="h-4 w-4" />
              {unacknowledgedAlerts.length} Unacknowledged Alert
              {unacknowledgedAlerts.length !== 1 ? "s" : ""}
            </div>
            <Button
              variant="ghost"
              size="icon"
              className="h-6 w-6 text-muted-foreground"
              onClick={() => setAlertBannerDismissed(true)}
            >
              <IconX className="h-3.5 w-3.5" />
            </Button>
          </div>
          <div className="space-y-1.5">
            {unacknowledgedAlerts.slice(0, 5).map((alert) => (
              <div
                key={alert.id}
                className="flex items-center justify-between gap-3 text-sm"
              >
                <div className="flex items-center gap-2 text-foreground">
                  <span className="font-medium text-muted-foreground">
                    {alert.environment.name}
                  </span>
                  <span className="text-muted-foreground">·</span>
                  <span>{alert.parameter}</span>
                  <span>
                    {alert.direction === "above" ? "↑" : "↓"} {alert.value} (threshold:{" "}
                    {alert.threshold})
                  </span>
                </div>
                <Button
                  variant="outline"
                  size="sm"
                  className="h-6 text-xs px-2 shrink-0"
                  onClick={() => handleAcknowledge(alert.id)}
                >
                  <IconCheck className="h-3 w-3 mr-1" />
                  Acknowledge
                </Button>
              </div>
            ))}
            {unacknowledgedAlerts.length > 5 && (
              <p className="text-xs text-muted-foreground">
                and {unacknowledgedAlerts.length - 5} more…
              </p>
            )}
          </div>
        </div>
      )}

      {/* Environment grid */}
      {environments.length === 0 ? (
        <div className="flex-1 flex flex-col items-center justify-center text-center p-12 text-muted-foreground border border-dashed border-border rounded-lg">
          <IconThermometer className="h-12 w-12 mb-3 opacity-20" />
          <p className="font-medium text-foreground mb-1">No environments yet</p>
          <p className="text-sm mb-4">
            Create your first monitoring environment to start tracking conditions.
          </p>
          <Button onClick={() => setCreateOpen(true)}>
            <IconPlus className="h-4 w-4 mr-1.5" />
            Add Environment
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {environments.map((env) => (
            <EnvironmentCard
              key={env.id}
              env={env}
              onSelect={() => setSelectedEnv(env)}
            />
          ))}
        </div>
      )}

      {/* Create dialog */}
      <CreateEnvironmentDialog
        open={createOpen}
        onOpenChange={setCreateOpen}
        orgSlug={orgSlug}
        onSave={handleEnvCreated}
      />

      {/* Detail sheet */}
      {selectedEnv && (
        <EnvironmentDetailSheet
          environment={selectedEnv}
          orgSlug={orgSlug}
          onClose={() => setSelectedEnv(null)}
          onUpdated={handleEnvUpdated}
          onDeleted={handleEnvDeleted}
          readings={selectedEnv.readings ?? []}
        />
      )}
    </div>
  );
}
