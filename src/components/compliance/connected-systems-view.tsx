"use client";

import * as React from "react";
import Link from "next/link";
import {
  IconPlus,
  IconLoader2,
  IconCheck,
  IconX,
  IconAlertTriangle,
  IconQuestionMark,
  IconPlugConnected,
  IconRefresh,
  IconTrash,
  IconLock,
  IconServer,
  IconExternalLink,
  IconEyeOff,
  IconPencil,
  IconSparkles,
  IconRobot,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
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
  connectSystemAction,
  probeSystemAction,
  probeEstateAction,
  disconnectSystemAction,
  setComplianceEnabledAction,
  suggestConnectorChecksAction,
  approveCustomCheckAction,
  rejectCustomCheckAction,
} from "@/src/lib/actions/connected-systems";
import { setWriteEnabledAction } from "@/src/lib/actions/connectors";
import type { ConnectorAuth } from "@/src/lib/db/schema";

// ──────────────────────────────────────────────────────────────────────────────
// Types — mirrors of what the server actions return
// ──────────────────────────────────────────────────────────────────────────────

export interface CatalogueItem {
  id: string;
  name: string;
  vendor: string;
  category: string;
  summary: string;
  baseUrlExample: string;
  authKind: "bearer" | "api_key" | "basic" | "none";
  authHeaderName?: string;
  credentialHint: string;
  docsUrl?: string;
  typicallyOnPremise: boolean;
  checks: { key: string; title: string; capability: string; description: string }[];
}

export interface CustomCheck {
  id: string;
  key: string;
  title: string;
  capability: string;
  description: string;
  approved: boolean;
  proposedBy: string;
}

export interface ConnectedSystem {
  id: string;
  name: string;
  baseUrl: string;
  catalogueId: string | null;
  status: string;
  complianceEnabled: boolean;
  allowPrivateNetwork: boolean;
  writeEnabled: boolean;
  lastProbedAt: Date | string | null;
  authSummary: { type: string; hint: string | null; encrypted: boolean };
  results: {
    checkKey: string;
    capability: string;
    status: string;
    detail: string;
    measuredAt: Date | string;
  }[];
  customChecks: CustomCheck[];
}

const CATEGORY_LABELS: Record<string, string> = {
  eln: "Electronic lab notebook",
  lims: "LIMS / sample management",
  edc: "Electronic data capture",
  storage: "Storage and backup",
  identity: "Identity and access",
  instrument: "Instrument software",
  generic: "Other",
};

const CAPABILITY_LABELS: Record<string, string> = {
  audit_trail: "Audit trail",
  access_control: "Access control",
  authentication_strength: "Authentication strength",
  electronic_signature: "Electronic signatures",
  data_retention: "Data retention",
  encryption: "Encryption",
  backup: "Backup and recovery",
  reachability: "Reachable",
};

function statusVisual(status: string): { icon: typeof IconCheck; tone: string; label: string } {
  switch (status) {
    case "PASS":
      return { icon: IconCheck, tone: "text-[var(--accent-green)]", label: "Pass" };
    case "FAIL":
      return { icon: IconX, tone: "text-[var(--accent-red)]", label: "Fail" };
    case "PARTIAL":
      return { icon: IconAlertTriangle, tone: "text-[var(--accent-amber)]", label: "Partial" };
    case "ERROR":
      return { icon: IconAlertTriangle, tone: "text-[var(--accent-orange)]", label: "Error" };
    case "UNKNOWN":
    default:
      return { icon: IconQuestionMark, tone: "text-muted-foreground", label: "Not visible" };
  }
}

function relativeTime(value: Date | string | null): string {
  if (!value) return "never";
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return `${Math.round(hours / 24)}d ago`;
}

// ──────────────────────────────────────────────────────────────────────────────
// Connect dialog
// ──────────────────────────────────────────────────────────────────────────────

function ConnectDialog({
  orgSlug,
  catalogue,
  open,
  onOpenChange,
}: {
  orgSlug: string;
  catalogue: CatalogueItem[];
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [selected, setSelected] = React.useState<CatalogueItem | null>(null);
  const [name, setName] = React.useState("");
  const [baseUrl, setBaseUrl] = React.useState("");
  const [secret, setSecret] = React.useState("");
  const [username, setUsername] = React.useState("");
  const [onPremise, setOnPremise] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  const reset = () => {
    setSelected(null);
    setName("");
    setBaseUrl("");
    setSecret("");
    setUsername("");
    setOnPremise(false);
  };

  const pick = (entry: CatalogueItem) => {
    setSelected(entry);
    setName(entry.name);
    setOnPremise(entry.typicallyOnPremise);
  };

  const handleConnect = async () => {
    if (!selected) return;

    let auth: ConnectorAuth;
    switch (selected.authKind) {
      case "bearer":
        auth = { type: "bearer", token: secret };
        break;
      case "api_key":
        auth = { type: "api_key", headerName: selected.authHeaderName ?? "X-API-Key", value: secret };
        break;
      case "basic":
        auth = { type: "basic", username, password: secret };
        break;
      case "none":
      default:
        auth = { type: "none" };
    }

    setSaving(true);
    try {
      const res = await connectSystemAction(orgSlug, {
        catalogueId: selected.id,
        name,
        baseUrl,
        auth,
        allowPrivateNetwork: onPremise,
      });

      if (!res.success) {
        toast.error(res.error);
        return;
      }

      toast.success(`${name} connected and verified.`);
      onOpenChange(false);
      reset();
      window.location.reload();
    } catch {
      toast.error("The system could not be connected.");
    } finally {
      setSaving(false);
    }
  };

  const grouped = React.useMemo(() => {
    const map = new Map<string, CatalogueItem[]>();
    for (const entry of catalogue) {
      const list = map.get(entry.category) ?? [];
      list.push(entry);
      map.set(entry.category, list);
    }
    return [...map.entries()];
  }, [catalogue]);

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) reset();
      }}
    >
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{selected ? `Connect ${selected.name}` : "Connect a system"}</DialogTitle>
          <DialogDescription>
            {selected
              ? "Archon will hold a read-only credential for this system and check it on every compliance sweep."
              : "Pick the system to connect. Archon reads its configuration — it never writes to it."}
          </DialogDescription>
        </DialogHeader>

        {!selected ? (
          <div className="space-y-5 py-2">
            {grouped.map(([category, entries]) => (
              <div key={category}>
                <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                  {CATEGORY_LABELS[category] ?? category}
                </h3>
                <div className="grid sm:grid-cols-2 gap-2">
                  {entries.map((entry) => (
                    <button
                      key={entry.id}
                      type="button"
                      onClick={() => pick(entry)}
                      className="text-left rounded-md border border-border p-3 hover:border-[var(--border-hover)] hover:bg-muted/40 transition-colors"
                    >
                      <div className="flex items-center gap-2">
                        <IconServer className="h-4 w-4 text-muted-foreground shrink-0" />
                        <span className="text-sm font-medium">{entry.name}</span>
                      </div>
                      <p className="text-xs text-muted-foreground mt-1 line-clamp-2">{entry.summary}</p>
                      <p className="text-[11px] text-muted-foreground mt-1.5">
                        {entry.checks.length} compliance check{entry.checks.length === 1 ? "" : "s"}
                      </p>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="space-y-4 py-2">
            <p className="text-sm text-muted-foreground">{selected.summary}</p>

            <div className="rounded-md border border-border bg-muted/30 p-3">
              <p className="text-xs font-medium mb-1">Where to find the credential</p>
              <p className="text-xs text-muted-foreground">{selected.credentialHint}</p>
              {selected.docsUrl && (
                <a
                  href={selected.docsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-xs text-[var(--accent-blue)] inline-flex items-center gap-1 mt-2 hover:underline"
                >
                  Vendor API documentation
                  <IconExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>

            <div className="space-y-2">
              <Label htmlFor="cs-name">Name</Label>
              <Input id="cs-name" value={name} onChange={(e) => setName(e.target.value)} />
              <p className="text-xs text-muted-foreground">
                What this system is called in your laboratory.
              </p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="cs-url">Base URL</Label>
              <Input
                id="cs-url"
                value={baseUrl}
                onChange={(e) => setBaseUrl(e.target.value)}
                placeholder={selected.baseUrlExample}
              />
            </div>

            {selected.authKind === "basic" && (
              <div className="space-y-2">
                <Label htmlFor="cs-user">Username</Label>
                <Input id="cs-user" value={username} onChange={(e) => setUsername(e.target.value)} />
              </div>
            )}

            {selected.authKind !== "none" && (
              <div className="space-y-2">
                <Label htmlFor="cs-secret">
                  {selected.authKind === "basic" ? "Password" : "Token or key"}
                </Label>
                <Input
                  id="cs-secret"
                  type="password"
                  value={secret}
                  onChange={(e) => setSecret(e.target.value)}
                  placeholder="Paste it here"
                />
                <p className="text-xs text-muted-foreground flex items-center gap-1.5">
                  <IconLock className="h-3 w-3" />
                  Encrypted before it is stored. It is never shown again and never sent to a browser.
                </p>
              </div>
            )}

            <div className="flex items-start justify-between gap-4 rounded-md border border-border p-3">
              <div>
                <p className="text-sm font-medium">This system is on our own network</p>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Needed for a system at a private address such as 192.168.1.40. Archon will not reach
                  private addresses without this.
                </p>
              </div>
              <Switch checked={onPremise} onCheckedChange={setOnPremise} />
            </div>

            <div>
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground mb-2">
                What will be checked
              </p>
              <ul className="space-y-1.5">
                {selected.checks.map((check) => (
                  <li key={check.key} className="text-xs text-muted-foreground flex gap-2">
                    <span className="text-[var(--accent-blue)] mt-0.5">•</span>
                    <span>
                      <span className="text-foreground">{check.title}</span> — {check.description}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </div>
        )}

        <DialogFooter>
          {selected && (
            <Button variant="ghost" onClick={() => reset()} disabled={saving}>
              Back
            </Button>
          )}
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          {selected && (
            <Button onClick={handleConnect} disabled={saving || !baseUrl}>
              {saving ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                  Verifying...
                </>
              ) : (
                "Connect and verify"
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// Suggest checks with AI
// ──────────────────────────────────────────────────────────────────────────────

function SuggestChecksDialog({
  orgSlug,
  system,
  open,
  onOpenChange,
}: {
  orgSlug: string;
  system: ConnectedSystem;
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const [description, setDescription] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  const handleSuggest = async () => {
    setSaving(true);
    try {
      const res = await suggestConnectorChecksAction(orgSlug, system.id, description);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(`${res.proposals.length} check(s) proposed — review and approve them below.`);
      onOpenChange(false);
      setDescription("");
      window.location.reload();
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IconSparkles className="h-4 w-4 text-[var(--accent-blue)]" />
            Suggest checks with AI
          </DialogTitle>
          <DialogDescription>
            Describe {system.name}&apos;s API — what it is, and any endpoints or documentation you
            know of. AI will propose read-only checks; nothing runs until you review and approve
            each one.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2 py-2">
          <Label htmlFor="cs-ai-desc">Description</Label>
          <Textarea
            id="cs-ai-desc"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="e.g. This is our sample-tracking LIMS. It has a /api/audit-events endpoint returning recent changes, and /api/users lists accounts. Users are managed via SSO so there's no local password policy."
            rows={6}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancel
          </Button>
          <Button onClick={handleSuggest} disabled={saving || !description.trim()}>
            {saving ? (
              <>
                <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                Thinking...
              </>
            ) : (
              "Propose checks"
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ──────────────────────────────────────────────────────────────────────────────
// System card
// ──────────────────────────────────────────────────────────────────────────────

function SystemCard({
  orgSlug,
  system,
  catalogue,
  aiEnabled,
}: {
  orgSlug: string;
  system: ConnectedSystem;
  catalogue: CatalogueItem[];
  aiEnabled: boolean;
}) {
  const [busy, setBusy] = React.useState(false);
  const [showSuggest, setShowSuggest] = React.useState(false);
  const entry = catalogue.find((c) => c.id === system.catalogueId);

  const failures = system.results.filter((r) => r.status === "FAIL");
  const unreachable = system.results.some(
    (r) => r.capability === "reachability" && (r.status === "FAIL" || r.status === "ERROR"),
  );

  const handleProbe = async () => {
    setBusy(true);
    try {
      const res = await probeSystemAction(orgSlug, system.id);
      if (!res.success) toast.error(res.error);
      else {
        toast.success(`${system.name} re-checked.`);
        window.location.reload();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleToggle = async (enabled: boolean) => {
    setBusy(true);
    try {
      const res = await setComplianceEnabledAction(orgSlug, system.id, enabled);
      if (!res.success) toast.error(res.error);
      else window.location.reload();
    } finally {
      setBusy(false);
    }
  };

  const handleWriteToggle = async (enabled: boolean) => {
    setBusy(true);
    try {
      const res = await setWriteEnabledAction(orgSlug, system.id, enabled);
      if (res.error) toast.error(res.error);
      else {
        toast.success(
          enabled
            ? `${system.name} can now be written to. Every write is audited.`
            : `${system.name} is read-only again.`,
        );
        window.location.reload();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleDisconnect = async () => {
    setBusy(true);
    try {
      const res = await disconnectSystemAction(orgSlug, system.id);
      if (!res.success) toast.error(res.error);
      else {
        toast.success(`${system.name} disconnected.`);
        window.location.reload();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleApproveCheck = async (checkId: string) => {
    setBusy(true);
    try {
      const res = await approveCustomCheckAction(orgSlug, checkId);
      if (!res.success) toast.error(res.error);
      else {
        toast.success("Check approved — it will run from the next sweep.");
        window.location.reload();
      }
    } finally {
      setBusy(false);
    }
  };

  const handleRejectCheck = async (checkId: string) => {
    setBusy(true);
    try {
      const res = await rejectCustomCheckAction(orgSlug, checkId);
      if (!res.success) toast.error(res.error);
      else window.location.reload();
    } finally {
      setBusy(false);
    }
  };

  const pendingChecks = system.customChecks.filter((c) => !c.approved);
  const approvedCustomChecks = system.customChecks.filter((c) => c.approved);

  return (
    <Card className="shadow-none border-border">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="text-sm font-semibold">{system.name}</h3>
              {entry && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                  {entry.name}
                </Badge>
              )}
              {unreachable && (
                <Badge
                  variant="outline"
                  className="text-[10px] px-1.5 py-0 text-[var(--accent-red)] border-[var(--accent-red)]"
                >
                  Unreachable
                </Badge>
              )}
              {!system.complianceEnabled && (
                <Badge variant="outline" className="text-[10px] px-1.5 py-0 gap-1">
                  <IconEyeOff className="h-3 w-3" />
                  Not checked
                </Badge>
              )}
              <Badge
                variant="outline"
                className={`text-[10px] px-1.5 py-0 gap-1 ${
                  system.writeEnabled
                    ? "text-[var(--accent-amber)] border-[var(--accent-amber)]"
                    : "text-muted-foreground"
                }`}
              >
                {system.writeEnabled ? (
                  <>
                    <IconPencil className="h-3 w-3" />
                    Read/write
                  </>
                ) : (
                  <>
                    <IconLock className="h-3 w-3" />
                    Read-only
                  </>
                )}
              </Badge>
            </div>
            <p className="text-xs text-muted-foreground mt-1 font-mono truncate">{system.baseUrl}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {system.authSummary.encrypted ? "Encrypted credential" : "Credential stored"}
              {system.authSummary.hint ? ` ${system.authSummary.hint}` : ""} · checked{" "}
              {relativeTime(system.lastProbedAt)}
              {system.allowPrivateNetwork ? " · private network permitted" : ""}
            </p>
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {aiEnabled && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() => setShowSuggest(true)}
                disabled={busy}
                title="Suggest checks with AI"
              >
                <IconSparkles className="h-4 w-4" />
              </Button>
            )}
            <Button variant="ghost" size="sm" onClick={handleProbe} disabled={busy}>
              {busy ? (
                <IconLoader2 className="h-4 w-4 animate-spin" />
              ) : (
                <IconRefresh className="h-4 w-4" />
              )}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={handleDisconnect}
              disabled={busy}
              className="text-muted-foreground hover:text-[var(--accent-red)]"
            >
              <IconTrash className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {system.results.length > 0 && (
          <div className="space-y-1.5 pt-1">
            {system.results.map((result) => {
              const visual = statusVisual(result.status);
              const Icon = visual.icon;
              const title =
                entry?.checks.find((c) => c.key === result.checkKey)?.title ??
                system.customChecks.find((c) => c.key === result.checkKey)?.title ??
                result.checkKey;

              return (
                <div key={result.checkKey} className="flex items-start gap-2.5">
                  <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${visual.tone}`} />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs font-medium">{title}</span>
                      <span className="text-[10px] text-muted-foreground">
                        {CAPABILITY_LABELS[result.capability] ?? result.capability}
                      </span>
                    </div>
                    <p className="text-xs text-muted-foreground mt-0.5">{result.detail}</p>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {failures.length > 0 && (
          <p className="text-xs text-[var(--accent-amber)] border-t border-border pt-2">
            {failures.length} failing check{failures.length === 1 ? "" : "s"} in this system are
            reducing the requirements they bear on across your frameworks.
          </p>
        )}

        {pendingChecks.length > 0 && (
          <div className="border-t border-border pt-2 space-y-2">
            <p className="text-xs font-medium flex items-center gap-1.5">
              <IconRobot className="h-3.5 w-3.5 text-[var(--accent-blue)]" />
              AI-proposed checks awaiting review
            </p>
            {pendingChecks.map((check) => (
              <div key={check.id} className="rounded-md border border-dashed border-border p-2.5 space-y-1.5">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-xs font-medium">{check.title}</span>
                  <span className="text-[10px] text-muted-foreground">
                    {CAPABILITY_LABELS[check.capability] ?? check.capability}
                  </span>
                </div>
                <p className="text-xs text-muted-foreground">{check.description}</p>
                <div className="flex items-center gap-2 pt-1">
                  <Button size="sm" variant="outline" onClick={() => handleApproveCheck(check.id)} disabled={busy}>
                    <IconCheck className="h-3.5 w-3.5 mr-1" />
                    Approve
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    onClick={() => handleRejectCheck(check.id)}
                    disabled={busy}
                    className="text-muted-foreground hover:text-[var(--accent-red)]"
                  >
                    Reject
                  </Button>
                </div>
              </div>
            ))}
          </div>
        )}

        {approvedCustomChecks.length > 0 && (
          <div className="flex items-center justify-between gap-2 pt-1">
            <p className="text-[11px] text-muted-foreground">
              {approvedCustomChecks.length} AI-proposed check{approvedCustomChecks.length === 1 ? "" : "s"} approved
              and active.
            </p>
          </div>
        )}

        <div className="border-t border-border pt-2 space-y-2">
          <div className="flex items-center justify-between gap-4">
            <span className="text-xs text-muted-foreground">Include in compliance sweeps</span>
            <Switch
              checked={system.complianceEnabled}
              onCheckedChange={handleToggle}
              disabled={busy}
            />
          </div>

          <div className="flex items-start justify-between gap-4">
            <div>
              <span className="text-xs text-muted-foreground">
                Allow Archon to change this system
              </span>
              <p className="text-[11px] text-muted-foreground/70 mt-0.5">
                {system.writeEnabled
                  ? "Writes are permitted, and each one is recorded in the audit chain."
                  : "Read-only. Compliance checks never need more than this."}
              </p>
            </div>
            <Switch checked={system.writeEnabled} onCheckedChange={handleWriteToggle} disabled={busy} />
          </div>
        </div>
      </CardContent>

      {aiEnabled && (
        <SuggestChecksDialog orgSlug={orgSlug} system={system} open={showSuggest} onOpenChange={setShowSuggest} />
      )}
    </Card>
  );
}

// ──────────────────────────────────────────────────────────────────────────────

export function ConnectedSystemsView({
  orgSlug,
  catalogue,
  systems,
  isAdmin,
  aiEnabled,
}: {
  orgSlug: string;
  catalogue: CatalogueItem[];
  systems: ConnectedSystem[];
  isAdmin: boolean;
  aiEnabled: boolean;
}) {
  const [showConnect, setShowConnect] = React.useState(false);
  const [sweeping, setSweeping] = React.useState(false);

  const totalFailures = systems.reduce(
    (n, s) => n + s.results.filter((r) => r.status === "FAIL").length,
    0,
  );

  const handleSweepEstate = async () => {
    setSweeping(true);
    try {
      const res = await probeEstateAction(orgSlug);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `${res.probed} system${res.probed === 1 ? "" : "s"} checked — ${res.failures} failing check${
          res.failures === 1 ? "" : "s"
        }.`,
      );
      window.location.reload();
    } finally {
      setSweeping(false);
    }
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5 animate-fade-up">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="space-y-1 max-w-2xl">
          <h1 className="text-3xl font-bold tracking-tight">Connected systems</h1>
          <p className="text-sm text-muted-foreground">
            An assessment covers your laboratory, not one application. Connect the systems that hold
            your data and Archon will check them on every sweep — the findings feed the same
            framework requirements as everything measured here.{" "}
            <Link
              href={`/${orgSlug}/compliance/systems/about`}
              className="text-[var(--accent-blue)] hover:underline"
            >
              How this works
            </Link>
          </p>
        </div>
        <div className="flex items-center gap-2">
          {systems.length > 0 && (
            <Button variant="outline" size="sm" onClick={handleSweepEstate} disabled={sweeping}>
              {sweeping ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                  Checking...
                </>
              ) : (
                <>
                  <IconRefresh className="h-4 w-4 mr-1" />
                  Check all
                </>
              )}
            </Button>
          )}
          {isAdmin && (
            <Button size="sm" onClick={() => setShowConnect(true)}>
              <IconPlus className="h-4 w-4 mr-1" />
              Connect a system
            </Button>
          )}
        </div>
      </div>

      {systems.length === 0 ? (
        <Card className="shadow-none border-border border-dashed">
          <CardContent className="py-12 text-center space-y-3">
            <IconPlugConnected className="h-8 w-8 mx-auto text-muted-foreground" />
            <div className="space-y-1 max-w-md mx-auto">
              <p className="text-sm font-medium">No systems are connected yet</p>
              <p className="text-xs text-muted-foreground">
                Right now your readiness score describes Archon alone. Connect your LIMS, your data
                capture system or your identity provider and it will describe the laboratory.
              </p>
            </div>
            {isAdmin && (
              <Button size="sm" onClick={() => setShowConnect(true)}>
                <IconPlus className="h-4 w-4 mr-1" />
                Connect a system
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <>
          {totalFailures > 0 && (
            <div className="rounded-md border border-[var(--accent-amber)] bg-[var(--accent-amber)]/5 px-4 py-3">
              <p className="text-sm">
                <span className="font-medium">{totalFailures} failing check</span>
                {totalFailures === 1 ? "" : "s"} across your connected systems. These lower the
                framework requirements they bear on — a gap in a connected system is a gap in the
                laboratory.
              </p>
            </div>
          )}

          <div className="grid gap-4 lg:grid-cols-2">
            {systems.map((system) => (
              <SystemCard
                key={system.id}
                orgSlug={orgSlug}
                system={system}
                catalogue={catalogue}
                aiEnabled={aiEnabled}
              />
            ))}
          </div>
        </>
      )}

      <ConnectDialog
        orgSlug={orgSlug}
        catalogue={catalogue}
        open={showConnect}
        onOpenChange={setShowConnect}
      />
    </div>
  );
}
