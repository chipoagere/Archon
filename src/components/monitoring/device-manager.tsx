"use client";

import * as React from "react";
import { formatDistanceToNow } from "date-fns";
import {
  IconCpu,
  IconPlus,
  IconLoader2,
  IconCopy,
  IconCheck,
  IconAlertTriangle,
  IconWifi,
  IconWifiOff,
  IconDots,
  IconRefresh,
  IconTrash,
  IconSettings,
  IconBattery2,
} from "@tabler/icons-react";
import { toast } from "sonner";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/src/lib/utils";
import {
  setDeviceThresholdsAction,
  listDevicesAction,
  registerDeviceAction,
  updateDeviceAction,
  revokeDeviceAction,
  rotateDeviceTokenAction,
  listEnvironmentsForDeviceAction,
  type DeviceSummary,
} from "@/src/lib/actions/monitor-devices";

const INTERVALS = [
  { value: 60, label: "Every minute" },
  { value: 300, label: "Every 5 minutes" },
  { value: 600, label: "Every 10 minutes" },
  { value: 900, label: "Every 15 minutes" },
  { value: 1800, label: "Every 30 minutes" },
  { value: 3600, label: "Hourly" },
];

/**
 * Sensors.
 *
 * The device is the primary object here, not the environment — you plug a
 * sensor in, it starts talking, and Archon builds the environment around what
 * it says. The status column is the reason this screen exists: a sensor that
 * has gone silent looks identical to a freezer holding steady, so "last heard
 * from" is shown before anything else and stays visible whether or not a
 * reading has ever arrived.
 */
export function DeviceManager({ orgSlug }: { orgSlug: string }) {
  const [devices, setDevices] = React.useState<DeviceSummary[]>([]);
  const [environments, setEnvironments] = React.useState<
    { id: string; name: string; parameterCount: number }[]
  >([]);
  const [loading, setLoading] = React.useState(true);
  const [registerOpen, setRegisterOpen] = React.useState(false);
  const [issued, setIssued] = React.useState<{ name: string; token: string } | null>(null);
  const [editing, setEditing] = React.useState<DeviceSummary | null>(null);
  const [thresholdsFor, setThresholdsFor] = React.useState<DeviceSummary | null>(null);
  const [revoking, setRevoking] = React.useState<DeviceSummary | null>(null);

  const load = React.useCallback(async () => {
    const [d, e] = await Promise.all([
      listDevicesAction(orgSlug),
      listEnvironmentsForDeviceAction(orgSlug),
    ]);
    if ("data" in d && d.data) setDevices(d.data);
    if ("data" in e && e.data) setEnvironments(e.data);
    setLoading(false);
  }, [orgSlug]);

  React.useEffect(() => {
    void load();
  }, [load]);

  // Devices report on their own schedule, so the page refreshes itself. Without
  // this the status is only as fresh as the last manual reload, which defeats
  // the purpose of a live monitoring screen.
  React.useEffect(() => {
    const timer = setInterval(() => void load(), 60_000);
    return () => clearInterval(timer);
  }, [load]);

  const handleRevoke = async () => {
    if (!revoking) return;
    const result = await revokeDeviceAction(orgSlug, revoking.id);
    setRevoking(null);
    if ("error" in result) {
      toast.error(result.error ?? "Could not revoke the device");
      return;
    }
    toast.success(`${revoking.name} revoked`);
    void load();
  };

  const handleRotate = async (device: DeviceSummary) => {
    const result = await rotateDeviceTokenAction(orgSlug, device.id);
    if ("error" in result) {
      toast.error(result.error ?? "Could not rotate the token");
      return;
    }
    setIssued({ name: device.name, token: result.data.token });
    void load();
  };

  const offlineCount = devices.filter(
    (d) => d.status === "active" && d.enabled && d.lastSeenAt && !d.isOnline,
  ).length;

  return (
    <div className="space-y-4">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <IconCpu className="h-4 w-4 text-muted-foreground" />
            <h2 className="text-sm font-semibold">Sensors</h2>
            {offlineCount > 0 && (
              <Badge variant="destructive" className="text-[10px]">
                {offlineCount} offline
              </Badge>
            )}
          </div>
          <p className="text-xs text-muted-foreground">
            Link a sensor, flash it, and it starts reporting. Archon learns what it
            measures from its first readings — you then set the alert limits.
          </p>
        </div>
        <Button size="sm" className="gap-2 shrink-0" onClick={() => setRegisterOpen(true)}>
          <IconPlus className="h-4 w-4" />
          Link a sensor
        </Button>
      </div>

      {loading ? (
        <div className="flex items-center justify-center py-10 text-muted-foreground">
          <IconLoader2 className="h-5 w-5 animate-spin" />
        </div>
      ) : devices.length === 0 ? (
        <div className="rounded-lg border border-dashed p-8 text-center space-y-3">
          <p className="text-sm text-muted-foreground">
            No sensors linked yet. Linking one gives you a token to flash onto the board —
            nothing else needs setting up first.
          </p>
          <Button size="sm" onClick={() => setRegisterOpen(true)} className="gap-2">
            <IconPlus className="h-4 w-4" />
            Link your first sensor
          </Button>
        </div>
      ) : (
        <div className="rounded-lg border divide-y">
          {devices.map((device) => (
            <DeviceRow
              key={device.id}
              device={device}
              onEdit={() => setEditing(device)}
              onThresholds={() => setThresholdsFor(device)}
              onRotate={() => void handleRotate(device)}
              onRevoke={() => setRevoking(device)}
              onToggle={async (enabled) => {
                const result = await updateDeviceAction({
                  orgSlug,
                  deviceId: device.id,
                  enabled,
                });
                if ("error" in result) toast.error(result.error ?? "Update failed");
                else void load();
              }}
            />
          ))}
        </div>
      )}

      <RegisterDeviceDialog
        open={registerOpen}
        onOpenChange={setRegisterOpen}
        orgSlug={orgSlug}
        onRegistered={(name, token) => {
          setIssued({ name, token });
          void load();
        }}
      />

      <TokenDialog
        issued={issued}
        orgSlug={orgSlug}
        onClose={() => setIssued(null)}
      />

      {editing && (
        <EditDeviceDialog
          device={editing}
          orgSlug={orgSlug}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      )}

      {thresholdsFor && (
        <ThresholdsDialog
          device={thresholdsFor}
          orgSlug={orgSlug}
          onClose={() => setThresholdsFor(null)}
          onSaved={() => {
            setThresholdsFor(null);
            void load();
          }}
        />
      )}

      <AlertDialog open={!!revoking} onOpenChange={(o) => !o && setRevoking(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke {revoking?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              The device stops being able to submit readings immediately. Readings it has
              already recorded are kept — they are laboratory records, and a reading whose
              source cannot be identified is worth much less at audit.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={() => void handleRevoke()}
            >
              Revoke
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function DeviceRow({
  device,
  onEdit,
  onThresholds,
  onRotate,
  onRevoke,
  onToggle,
}: {
  device: DeviceSummary;
  onEdit: () => void;
  onThresholds: () => void;
  onRotate: () => void;
  onRevoke: () => void;
  onToggle: (enabled: boolean) => void;
}) {
  const revoked = device.status !== "active";
  const neverReported = device.lastSeenAt === null;
  const offline = !revoked && device.enabled && !neverReported && !device.isOnline;

  return (
    <div className={cn("p-4 flex items-start gap-4", revoked && "opacity-60")}>
      <div
        className={cn(
          "h-9 w-9 rounded-md flex items-center justify-center shrink-0",
          offline
            ? "bg-destructive/10 text-destructive"
            : device.isOnline
              ? "bg-emerald-500/10 text-emerald-600"
              : "bg-muted text-muted-foreground",
        )}
      >
        {offline ? <IconWifiOff className="h-4 w-4" /> : <IconWifi className="h-4 w-4" />}
      </div>

      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-sm font-medium">{device.name}</span>
          {revoked && (
            <Badge variant="outline" className="text-[10px]">
              Revoked
            </Badge>
          )}
          {!revoked && !device.enabled && (
            <Badge variant="secondary" className="text-[10px]">
              Paused
            </Badge>
          )}
          {offline && (
            <Badge variant="destructive" className="text-[10px] gap-1">
              <IconAlertTriangle className="h-2.5 w-2.5" />
              Offline
            </Badge>
          )}
          {neverReported && !revoked && (
            <Badge variant="outline" className="text-[10px]">
              Waiting for first reading
            </Badge>
          )}
        </div>

        <div className="text-xs text-muted-foreground">
          {device.location || device.hardware ? (
            <>
              {device.location}
              {device.location && device.hardware ? " · " : ""}
              {device.hardware}
            </>
          ) : (
            "No location set"
          )}
        </div>

        {/* What the sensor measures, learned from what it sent. This is the
            environment — the lab never has to describe it up front. */}
        {device.parameters.length > 0 ? (
          <div className="flex flex-wrap gap-1 pt-0.5">
            {device.parameters.map((p) => (
              <button
                key={p.name}
                type="button"
                onClick={onThresholds}
                className={cn(
                  "rounded-full border px-2 py-0.5 text-[10px] transition-colors hover:border-primary",
                  p.alertEnabled
                    ? "border-emerald-500/40 text-emerald-700 dark:text-emerald-500"
                    : "text-muted-foreground",
                )}
                title={
                  p.alertEnabled
                    ? `Alerts between ${p.minThreshold ?? "−∞"} and ${p.maxThreshold ?? "∞"} ${p.unit}`
                    : "No alert limits set — click to configure"
                }
              >
                {p.name}
                {p.unit ? ` (${p.unit})` : ""}
                {p.alertEnabled
                  ? ` ${p.minThreshold ?? "−∞"}…${p.maxThreshold ?? "∞"}`
                  : " · no limits"}
              </button>
            ))}
          </div>
        ) : !neverReported ? (
          <div className="text-[11px] text-muted-foreground pt-0.5">
            Reporting, but no parameters recognised yet.
          </div>
        ) : null}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted-foreground pt-0.5">
          <span>
            {neverReported
              ? "Never reported"
              : `Last heard ${formatDistanceToNow(new Date(device.lastSeenAt!), { addSuffix: true })}`}
          </span>
          <span>Every {formatSeconds(device.sampleIntervalSeconds)}</span>
          {device.firmwareVersion && <span>fw {device.firmwareVersion}</span>}
          {device.signalStrength !== null && <span>{device.signalStrength} dBm</span>}
          {device.batteryPercent !== null && (
            <span className="inline-flex items-center gap-1">
              <IconBattery2 className="h-3 w-3" />
              {device.batteryPercent}%
            </span>
          )}
          <code className="font-mono">{device.tokenPrefix}…</code>
        </div>
      </div>

      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-8 w-8 shrink-0">
            <IconDots className="h-4 w-4" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onClick={onThresholds} disabled={device.parameters.length === 0}>
            <IconAlertTriangle className="h-4 w-4 mr-2" />
            Alert limits
          </DropdownMenuItem>
          <DropdownMenuItem onClick={onEdit}>
            <IconSettings className="h-4 w-4 mr-2" />
            Sensor settings
          </DropdownMenuItem>
          {!revoked && (
            <DropdownMenuItem onClick={() => onToggle(!device.enabled)}>
              {device.enabled ? "Pause reporting" : "Resume reporting"}
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onClick={onRotate} disabled={revoked}>
            <IconRefresh className="h-4 w-4 mr-2" />
            Rotate token
          </DropdownMenuItem>
          <DropdownMenuItem className="text-destructive" onClick={onRevoke} disabled={revoked}>
            <IconTrash className="h-4 w-4 mr-2" />
            Revoke
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function RegisterDeviceDialog({
  open,
  onOpenChange,
  orgSlug,
  onRegistered,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  onRegistered: (name: string, token: string) => void;
}) {
  const [name, setName] = React.useState("");
  const [hardware, setHardware] = React.useState("ESP32 + DHT22");
  const [location, setLocation] = React.useState("");
  const [interval, setIntervalSeconds] = React.useState(300);
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) {
      setName("");
      setLocation("");
      setError(null);
      setIntervalSeconds(300);
    }
  }, [open]);

  const submit = async () => {
    setSaving(true);
    setError(null);
    const result = await registerDeviceAction({
      orgSlug,
      name,
      hardware,
      location,
      sampleIntervalSeconds: interval,
    });
    setSaving(false);

    if ("error" in result) {
      setError(result.error ?? "Could not register the device");
      return;
    }
    onOpenChange(false);
    onRegistered(result.data.name, result.data.token);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Link a sensor</DialogTitle>
          <DialogDescription>
            Name the sensor and Archon issues a token to flash onto it. What it measures
            is worked out from its first readings — there is nothing to set up in advance.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="devName">What is it monitoring?</Label>
            <Input
              id="devName"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Freezer 2"
            />
            <p className="text-[11px] text-muted-foreground">
              Name it after the thing being watched, not the hardware — this becomes the
              name of the monitored environment.
            </p>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="devHw">Hardware</Label>
              <Input
                id="devHw"
                value={hardware}
                onChange={(e) => setHardware(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="devLoc">Location</Label>
              <Input
                id="devLoc"
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Lab 3, north wall"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Reporting interval</Label>
            <Select
              value={String(interval)}
              onValueChange={(v) => setIntervalSeconds(Number(v))}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INTERVALS.map((i) => (
                  <SelectItem key={i.value} value={String(i.value)}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              Archon raises an offline alert after roughly four missed reports.
            </p>
          </div>

          {error && (
            <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2.5">
              <IconAlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
              <p className="text-xs text-destructive">{error}</p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => void submit()} disabled={saving || !name.trim()}>
            {saving && <IconLoader2 className="h-4 w-4 mr-2 animate-spin" />}
            Link sensor
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Shows the token once, with the config the firmware needs beside it. */
function TokenDialog({
  issued,
  orgSlug,
  onClose,
}: {
  issued: { name: string; token: string } | null;
  orgSlug: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = React.useState<string | null>(null);

  const baseUrl = typeof window !== "undefined" ? window.location.origin : "";
  const ingestUrl = `${baseUrl}/api/v1/monitor/ingest`;

  const copy = async (label: string, value: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(label);
    setTimeout(() => setCopied(null), 1500);
  };

  return (
    <Dialog open={!!issued} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Device token for {issued?.name}</DialogTitle>
          <DialogDescription>
            Copy this now. Archon stores only a hash of it — once this dialog closes the
            token cannot be shown again, and a lost token must be rotated.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <CopyField
            label="Device token"
            value={issued?.token ?? ""}
            copied={copied === "token"}
            onCopy={() => void copy("token", issued?.token ?? "")}
            mono
          />
          <CopyField
            label="Ingest URL"
            value={ingestUrl}
            copied={copied === "url"}
            onCopy={() => void copy("url", ingestUrl)}
            mono
          />

          <Separator />

          <div className="rounded-md bg-muted/50 p-3 space-y-2">
            <p className="text-xs font-medium">Paste into the firmware header</p>
            <pre className="text-[11px] font-mono whitespace-pre-wrap break-all leading-relaxed">
{`#define ARCHON_URL   "${ingestUrl}"
#define ARCHON_TOKEN "${issued?.token ?? ""}"`}
            </pre>
            <Button
              variant="outline"
              size="sm"
              className="h-7 text-xs"
              onClick={() =>
                void copy(
                  "snippet",
                  `#define ARCHON_URL   "${ingestUrl}"\n#define ARCHON_TOKEN "${issued?.token ?? ""}"`,
                )
              }
            >
              {copied === "snippet" ? (
                <IconCheck className="h-3 w-3 mr-1.5" />
              ) : (
                <IconCopy className="h-3 w-3 mr-1.5" />
              )}
              Copy snippet
            </Button>
          </div>

          <p className="text-[11px] text-muted-foreground leading-relaxed">
            The firmware sketch and wiring guide are in{" "}
            <code className="font-mono">docs/SENSORS.md</code> in the repository.
          </p>
        </div>

        <DialogFooter>
          <Button onClick={onClose}>I have copied the token</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function CopyField({
  label,
  value,
  copied,
  onCopy,
  mono,
}: {
  label: string;
  value: string;
  copied: boolean;
  onCopy: () => void;
  mono?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{label}</Label>
      <div className="flex gap-2">
        <Input
          readOnly
          value={value}
          className={cn("h-9 text-xs", mono && "font-mono")}
          onFocus={(e) => e.currentTarget.select()}
        />
        <Button variant="outline" size="icon" className="h-9 w-9 shrink-0" onClick={onCopy}>
          {copied ? <IconCheck className="h-4 w-4" /> : <IconCopy className="h-4 w-4" />}
        </Button>
      </div>
    </div>
  );
}

function EditDeviceDialog({
  device,
  orgSlug,
  onClose,
  onSaved,
}: {
  device: DeviceSummary;
  orgSlug: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = React.useState(device.name);
  const [location, setLocation] = React.useState(device.location ?? "");
  const [interval, setIntervalSeconds] = React.useState(device.sampleIntervalSeconds);
  const [offlineAfter, setOfflineAfter] = React.useState(device.offlineAfterSeconds);
  const [saving, setSaving] = React.useState(false);

  const save = async () => {
    setSaving(true);
    const result = await updateDeviceAction({
      orgSlug,
      deviceId: device.id,
      name,
      location,
      sampleIntervalSeconds: interval,
      offlineAfterSeconds: offlineAfter,
    });
    setSaving(false);
    if ("error" in result) {
      toast.error(result.error ?? "Could not save");
      return;
    }
    toast.success("Device updated", {
      description: "The device picks this up on its next check-in.",
    });
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Configure {device.name}</DialogTitle>
          <DialogDescription>
            Changes reach the device the next time it checks in — no reflashing needed.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="edName">Name</Label>
            <Input id="edName" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="edLoc">Location</Label>
            <Input id="edLoc" value={location} onChange={(e) => setLocation(e.target.value)} />
          </div>
          <div className="space-y-1.5">
            <Label>Reporting interval</Label>
            <Select
              value={String(interval)}
              onValueChange={(v) => {
                const next = Number(v);
                setIntervalSeconds(next);
                // Keep the offline tolerance sensible relative to the interval.
                if (offlineAfter < next * 2) setOfflineAfter(next * 4);
              }}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {INTERVALS.map((i) => (
                  <SelectItem key={i.value} value={String(i.value)}>
                    {i.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Declare offline after</Label>
            <Select value={String(offlineAfter)} onValueChange={(v) => setOfflineAfter(Number(v))}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {[interval * 2, interval * 4, interval * 8, 3600, 7200, 21600]
                  .filter((v, i, arr) => v >= interval * 2 && arr.indexOf(v) === i)
                  .sort((a, b) => a - b)
                  .map((v) => (
                    <SelectItem key={v} value={String(v)}>
                      {formatSeconds(v)} of silence
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
            <p className="text-[11px] text-muted-foreground">
              Must be at least twice the interval, so one dropped report over flaky WiFi
              does not raise an alarm.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={() => void save()} disabled={saving}>
            {saving && <IconLoader2 className="h-4 w-4 mr-2 animate-spin" />}
            Save
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Alert limits for what a sensor reports.
 *
 * The parameters here were discovered from the device's own readings, so this
 * is the only configuration step a laboratory has to do — and it is the one
 * that genuinely needs a human, because nothing but the lab knows what range a
 * given freezer is supposed to hold.
 */
function ThresholdsDialog({
  device,
  orgSlug,
  onClose,
  onSaved,
}: {
  device: DeviceSummary;
  orgSlug: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [rows, setRows] = React.useState(
    device.parameters.map((p) => ({
      name: p.name,
      unit: p.unit,
      minThreshold: p.minThreshold,
      maxThreshold: p.maxThreshold,
      alertEnabled: p.alertEnabled,
    })),
  );
  const [saving, setSaving] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const patch = (index: number, changes: Partial<(typeof rows)[number]>) => {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...changes } : r)));
  };

  const save = async () => {
    setSaving(true);
    setError(null);
    const result = await setDeviceThresholdsAction({
      orgSlug,
      deviceId: device.id,
      parameters: rows,
    });
    setSaving(false);

    if ("error" in result) {
      setError(result.error ?? "Could not save");
      return;
    }
    toast.success("Alert limits saved", {
      description: "The sensor picks these up on its next check-in.",
    });
    onSaved();
  };

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Alert limits — {device.name}</DialogTitle>
          <DialogDescription>
            These readings were discovered from the sensor itself. Set the range each one
            should stay within; Archon alerts when a reading falls outside it.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2 max-h-[50vh] overflow-auto">
          {rows.map((row, i) => (
            <div key={row.name} className="rounded-lg border p-3 space-y-3">
              <label className="flex items-center gap-2.5 cursor-pointer">
                <Checkbox
                  checked={row.alertEnabled}
                  onCheckedChange={(v) => patch(i, { alertEnabled: v === true })}
                />
                <span className="text-sm font-medium">
                  {row.name}
                  {row.unit ? <span className="text-muted-foreground"> ({row.unit})</span> : null}
                </span>
                {!row.alertEnabled && (
                  <span className="text-[11px] text-muted-foreground ml-auto">
                    Recorded, no alerts
                  </span>
                )}
              </label>

              {row.alertEnabled && (
                <div className="grid grid-cols-2 gap-3 pl-7">
                  <div className="space-y-1.5">
                    <Label className="text-xs">Minimum</Label>
                    <Input
                      type="number"
                      step="any"
                      value={row.minThreshold ?? ""}
                      onChange={(e) =>
                        patch(i, {
                          minThreshold: e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                      placeholder="No lower limit"
                      className="h-9"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Maximum</Label>
                    <Input
                      type="number"
                      step="any"
                      value={row.maxThreshold ?? ""}
                      onChange={(e) =>
                        patch(i, {
                          maxThreshold: e.target.value === "" ? null : Number(e.target.value),
                        })
                      }
                      placeholder="No upper limit"
                      className="h-9"
                    />
                  </div>
                </div>
              )}
            </div>
          ))}

          {rows.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-6">
              This sensor has not reported anything yet, so there is nothing to set limits
              on. Come back once it has sent a reading.
            </p>
          )}
        </div>

        {error && (
          <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2.5">
            <IconAlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
            <p className="text-xs text-destructive">{error}</p>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Cancel</Button>
          <Button onClick={() => void save()} disabled={saving || rows.length === 0}>
            {saving && <IconLoader2 className="h-4 w-4 mr-2 animate-spin" />}
            Save limits
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function formatSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds % 3600 === 0) return `${seconds / 3600} h`;
  return `${(seconds / 3600).toFixed(1)} h`;
}
