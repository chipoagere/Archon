"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  IconBrandSlack,
  IconBrandGithub,
  IconBrandZapier,
  IconWebhook,
  IconFlask,
  IconBrandMeta,
  IconTestPipe,
  IconTrash,
  IconSettings,
  IconPlus,
  IconCheck,
  IconX,
  IconLoader2,
  IconExternalLink,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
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
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  connectIntegrationAction,
  disconnectIntegrationAction,
  testIntegrationAction,
} from "@/src/lib/actions/integrations";
import type { OrgIntegration } from "@/src/types";

// ── Integration catalogue ────────────────────────────────────────────────────

interface IntegrationDef {
  type: string;
  name: string;
  description: string;
  icon: React.ElementType;
  color: string;
  fields: { key: string; label: string; placeholder: string; type?: string; hint?: string }[];
  docsUrl?: string;
}

const INTEGRATION_CATALOGUE: IntegrationDef[] = [
  {
    type: "slack",
    name: "Slack",
    description: "Send sample alerts, overdue warnings, and lab notifications to a Slack channel.",
    icon: IconBrandSlack,
    color: "#4A154B",
    fields: [
      {
        key: "webhookUrl",
        label: "Incoming Webhook URL",
        placeholder: "https://hooks.slack.com/services/...",
        hint: "Create an Incoming Webhook in your Slack App settings.",
      },
      { key: "channel", label: "Channel (optional)", placeholder: "#lab-alerts" },
    ],
    docsUrl: "https://api.slack.com/messaging/webhooks",
  },
  {
    type: "teams",
    name: "Microsoft Teams",
    description: "Post lab notifications to a Teams channel via an Incoming Webhook.",
    icon: IconBrandMeta,
    color: "#5059C9",
    fields: [
      {
        key: "webhookUrl",
        label: "Incoming Webhook URL",
        placeholder: "https://your-org.webhook.office.com/...",
        hint: "Create an Incoming Webhook connector in the Teams channel settings.",
      },
    ],
  },
  {
    type: "zapier",
    name: "Zapier",
    description: "Trigger Zaps on sample creation, stage completion, and other events.",
    icon: IconBrandZapier,
    color: "#FF4A00",
    fields: [
      {
        key: "url",
        label: "Zapier Webhook URL",
        placeholder: "https://hooks.zapier.com/hooks/catch/...",
        hint: "Create a Zap with the Webhooks by Zapier trigger.",
      },
    ],
    docsUrl: "https://zapier.com/apps/webhook/integrations",
  },
  {
    type: "webhook",
    name: "Custom Webhook",
    description: "Forward lab events to any HTTP endpoint — instruments, LIMS, or custom systems.",
    icon: IconWebhook,
    color: "#6366f1",
    fields: [
      { key: "url", label: "Endpoint URL", placeholder: "https://your-system.example.com/archon" },
      {
        key: "secret",
        label: "Signing Secret (optional)",
        placeholder: "mysecret",
        type: "password",
        hint: "Sent as X-Webhook-Secret header.",
      },
    ],
  },
  {
    type: "github",
    name: "GitHub",
    description: "Link protocols, scripts, and analysis notebooks to a GitHub repository.",
    icon: IconBrandGithub,
    color: "#24292e",
    fields: [
      { key: "repoUrl", label: "Repository URL", placeholder: "https://github.com/your-org/lab-protocols" },
      {
        key: "token",
        label: "Personal Access Token (optional)",
        placeholder: "ghp_...",
        type: "password",
        hint: "Required for private repos. Grant repo:read scope.",
      },
    ],
  },
  {
    type: "orcid",
    name: "ORCID",
    description: "Associate researcher profiles with lab members for publications and attribution.",
    icon: IconFlask,
    color: "#A6CE39",
    fields: [
      {
        key: "orcidId",
        label: "ORCID iD",
        placeholder: "0000-0000-0000-0000",
        hint: "Format: XXXX-XXXX-XXXX-XXXX",
      },
      { key: "displayName", label: "Display Name (optional)", placeholder: "Dr. Jane Smith" },
    ],
    docsUrl: "https://orcid.org",
  },
];

// ── Props ────────────────────────────────────────────────────────────────────

interface IntegrationsClientProps {
  orgSlug: string;
  integrations: OrgIntegration[];
}

// ── Main component ───────────────────────────────────────────────────────────

export function IntegrationsClient({ orgSlug, integrations: initialIntegrations }: IntegrationsClientProps) {
  const [integrations, setIntegrations] = React.useState(initialIntegrations);
  const [search, setSearch] = React.useState("");
  const [connectDef, setConnectDef] = React.useState<IntegrationDef | null>(null);
  const [editIntegration, setEditIntegration] = React.useState<OrgIntegration | null>(null);
  const [loadingId, setLoadingId] = React.useState<string | null>(null);

  const filtered = INTEGRATION_CATALOGUE.filter(
    (d) =>
      d.name.toLowerCase().includes(search.toLowerCase()) ||
      d.description.toLowerCase().includes(search.toLowerCase())
  );

  const connectedByType = React.useMemo(() => {
    const map: Record<string, OrgIntegration[]> = {};
    for (const i of integrations) {
      if (!map[i.type]) map[i.type] = [];
      map[i.type].push(i);
    }
    return map;
  }, [integrations]);

  async function handleTest(integration: OrgIntegration) {
    setLoadingId(integration.id);
    const result = await testIntegrationAction(orgSlug, integration.id) as { ok?: boolean; error?: string };
    setLoadingId(null);
    if (result.ok) {
      toast.success(`Test successful for "${integration.name}"`);
      setIntegrations((prev) =>
        prev.map((i) => (i.id === integration.id ? { ...i, status: "active", lastTestedAt: new Date() } : i))
      );
    } else {
      toast.error(`Test failed: ${result.error}`);
      setIntegrations((prev) =>
        prev.map((i) => (i.id === integration.id ? { ...i, status: "error" } : i))
      );
    }
  }

  async function handleDisconnect(integration: OrgIntegration) {
    setLoadingId(integration.id);
    const result = await disconnectIntegrationAction(orgSlug, integration.id);
    setLoadingId(null);
    if (result.error) {
      toast.error(result.error);
    } else {
      toast.success(`"${integration.name}" disconnected`);
      setIntegrations((prev) => prev.filter((i) => i.id !== integration.id));
    }
  }

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h3 className="text-lg font-medium">Integrations</h3>
        <p className="text-sm text-muted-foreground">
          Connect Archon to external tools and services for notifications, automation, and data linking.
        </p>
      </div>
      <Separator />

      {/* Connected integrations */}
      {integrations.length > 0 && (
        <div className="space-y-3">
          <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide">Connected</h4>
          <div className="grid gap-3">
            {integrations.map((integration) => {
              const def = INTEGRATION_CATALOGUE.find((d) => d.type === integration.type);
              return (
                <ConnectedCard
                  key={integration.id}
                  integration={integration}
                  def={def}
                  isLoading={loadingId === integration.id}
                  onTest={() => handleTest(integration)}
                  onEdit={() => setEditIntegration(integration)}
                  onDisconnect={() => handleDisconnect(integration)}
                />
              );
            })}
          </div>
          <Separator />
        </div>
      )}

      {/* Available integrations */}
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <h4 className="text-sm font-medium text-muted-foreground uppercase tracking-wide flex-1">
            Available integrations
          </h4>
          <Input
            placeholder="Search..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-52 h-8 text-sm"
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((def) => {
            const connected = connectedByType[def.type] ?? [];
            return (
              <CatalogueCard
                key={def.type}
                def={def}
                connected={connected}
                onConnect={() => setConnectDef(def)}
                onManage={(i) => setEditIntegration(i)}
              />
            );
          })}
        </div>
      </div>

      {/* Connect dialog */}
      {connectDef && (
        <ConnectDialog
          def={connectDef}
          orgSlug={orgSlug}
          onClose={() => setConnectDef(null)}
          onConnected={(integration) => {
            setIntegrations((prev) => [...prev, integration]);
            setConnectDef(null);
          }}
        />
      )}

      {/* Edit dialog */}
      {editIntegration && (
        <EditDialog
          integration={editIntegration}
          orgSlug={orgSlug}
          onClose={() => setEditIntegration(null)}
          onUpdated={(updated) => {
            setIntegrations((prev) => prev.map((i) => (i.id === updated.id ? updated : i)));
            setEditIntegration(null);
          }}
        />
      )}
    </div>
  );
}

// ── Connected card ────────────────────────────────────────────────────────────

function ConnectedCard({
  integration,
  def,
  isLoading,
  onTest,
  onEdit,
  onDisconnect,
}: {
  integration: OrgIntegration;
  def?: IntegrationDef;
  isLoading: boolean;
  onTest: () => void;
  onEdit: () => void;
  onDisconnect: () => void;
}) {
  const Icon = def?.icon ?? IconWebhook;
  const statusColor =
    integration.status === "active" ? "text-green-500" :
    integration.status === "error" ? "text-red-500" : "text-amber-500";

  return (
    <div className="flex items-center gap-4 rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-4">
      <div
        className="h-10 w-10 rounded-lg flex items-center justify-center flex-shrink-0"
        style={{ background: `${def?.color ?? "#6366f1"}22` }}
      >
        <Icon className="h-5 w-5" style={{ color: def?.color ?? "#6366f1" }} />
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className="font-medium text-white">{integration.name}</span>
          <span className={`text-xs ${statusColor} font-medium`}>
            {integration.status === "active" ? "● Active" : integration.status === "error" ? "● Error" : "● Inactive"}
          </span>
        </div>
        <p className="text-xs text-muted-foreground capitalize">{integration.type} integration</p>
        {integration.lastTestedAt && (
          <p className="text-xs text-muted-foreground">
            Last tested {new Date(integration.lastTestedAt).toLocaleDateString()}
          </p>
        )}
      </div>
      <div className="flex items-center gap-1 flex-shrink-0">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={onTest}
          disabled={isLoading}
          title="Test connection"
        >
          {isLoading ? <IconLoader2 className="h-4 w-4 animate-spin" /> : <IconTestPipe className="h-4 w-4" />}
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onEdit} title="Edit">
          <IconSettings className="h-4 w-4" />
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button variant="ghost" size="icon" className="h-8 w-8 text-red-500 hover:text-red-600" title="Disconnect">
              <IconTrash className="h-4 w-4" />
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Disconnect "{integration.name}"?</AlertDialogTitle>
              <AlertDialogDescription>
                This will remove the integration and stop all notifications to this endpoint.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={onDisconnect} className="bg-red-600 hover:bg-red-700">
                Disconnect
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

// ── Catalogue card ────────────────────────────────────────────────────────────

function CatalogueCard({
  def,
  connected,
  onConnect,
  onManage,
}: {
  def: IntegrationDef;
  connected: OrgIntegration[];
  onConnect: () => void;
  onManage: (i: OrgIntegration) => void;
}) {
  const Icon = def.icon;
  return (
    <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-1)] p-5 flex flex-col gap-3">
      <div className="flex items-start gap-3">
        <div
          className="h-10 w-10 rounded-lg flex items-center justify-center flex-shrink-0"
          style={{ background: `${def.color}22` }}
        >
          <Icon className="h-5 w-5" style={{ color: def.color }} />
        </div>
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="font-semibold text-white">{def.name}</span>
            {def.docsUrl && (
              <a href={def.docsUrl} target="_blank" rel="noreferrer" className="text-muted-foreground hover:text-white">
                <IconExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
          </div>
          <p className="text-sm text-muted-foreground mt-0.5">{def.description}</p>
        </div>
      </div>

      {connected.length > 0 ? (
        <div className="space-y-2">
          {connected.map((i) => (
            <div key={i.id} className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm">
                <IconCheck className="h-3.5 w-3.5 text-green-500" />
                <span className="text-white">{i.name}</span>
              </div>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 text-xs"
                onClick={() => onManage(i)}
              >
                Manage
              </Button>
            </div>
          ))}
          <Button variant="outline" size="sm" className="w-full h-8 gap-1.5 text-xs mt-1" onClick={onConnect}>
            <IconPlus className="h-3.5 w-3.5" />
            Add another
          </Button>
        </div>
      ) : (
        <Button variant="outline" size="sm" className="gap-1.5 self-start" onClick={onConnect}>
          <IconPlus className="h-4 w-4" />
          Connect
        </Button>
      )}
    </div>
  );
}

// ── Connect dialog ────────────────────────────────────────────────────────────

function ConnectDialog({
  def,
  orgSlug,
  onClose,
  onConnected,
}: {
  def: IntegrationDef;
  orgSlug: string;
  onClose: () => void;
  onConnected: (integration: OrgIntegration) => void;
}) {
  const Icon = def.icon;
  const [name, setName] = React.useState(def.name);
  const [fieldValues, setFieldValues] = React.useState<Record<string, string>>({});
  const [loading, setLoading] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const result = await connectIntegrationAction(orgSlug, {
      type: def.type,
      name,
      config: fieldValues as any,
    }) as { error?: string; success?: boolean; integration?: OrgIntegration };
    setLoading(false);
    if (result.error) {
      toast.error(result.error);
    } else if (result.success && result.integration) {
      toast.success(`"${name}" connected`);
      onConnected(result.integration);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div
              className="h-7 w-7 rounded flex items-center justify-center"
              style={{ background: `${def.color}22` }}
            >
              <Icon className="h-4 w-4" style={{ color: def.color }} />
            </div>
            Connect {def.name}
          </DialogTitle>
          <DialogDescription>{def.description}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="int-name">Integration name</Label>
            <Input
              id="int-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={`e.g. ${def.name} - Lab alerts`}
              required
            />
          </div>

          {def.fields.map((field) => (
            <div key={field.key} className="grid gap-2">
              <Label htmlFor={`field-${field.key}`}>{field.label}</Label>
              <Input
                id={`field-${field.key}`}
                type={field.type ?? "text"}
                value={fieldValues[field.key] ?? ""}
                onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                placeholder={field.placeholder}
                required={!field.label.includes("optional")}
              />
              {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
            </div>
          ))}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading || !name.trim()}>
              {loading ? "Connecting..." : "Connect"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Edit dialog ───────────────────────────────────────────────────────────────

function EditDialog({
  integration,
  orgSlug,
  onClose,
  onUpdated,
}: {
  integration: OrgIntegration;
  orgSlug: string;
  onClose: () => void;
  onUpdated: (updated: OrgIntegration) => void;
}) {
  const def = INTEGRATION_CATALOGUE.find((d) => d.type === integration.type);
  const Icon = def?.icon ?? IconWebhook;
  const [name, setName] = React.useState(integration.name);
  const [fieldValues, setFieldValues] = React.useState<Record<string, string>>(
    (integration.config ?? {}) as Record<string, string>
  );
  const [loading, setLoading] = React.useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const { updateIntegrationAction } = await import("@/src/lib/actions/integrations");
    const result = await updateIntegrationAction(orgSlug, integration.id, {
      name,
      config: fieldValues as any,
    }) as { error?: string; success?: boolean; integration?: OrgIntegration };
    setLoading(false);
    if (result.error) {
      toast.error(result.error);
    } else if (result.success && result.integration) {
      toast.success("Integration updated");
      onUpdated(result.integration);
    }
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <div
              className="h-7 w-7 rounded flex items-center justify-center"
              style={{ background: `${def?.color ?? "#6366f1"}22` }}
            >
              <Icon className="h-4 w-4" style={{ color: def?.color ?? "#6366f1" }} />
            </div>
            Edit {integration.name}
          </DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="edit-name">Integration name</Label>
            <Input
              id="edit-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
          </div>

          {def?.fields.map((field) => (
            <div key={field.key} className="grid gap-2">
              <Label htmlFor={`edit-${field.key}`}>{field.label}</Label>
              <Input
                id={`edit-${field.key}`}
                type={field.type ?? "text"}
                value={fieldValues[field.key] ?? ""}
                onChange={(e) => setFieldValues((prev) => ({ ...prev, [field.key]: e.target.value }))}
                placeholder={field.placeholder}
              />
              {field.hint && <p className="text-xs text-muted-foreground">{field.hint}</p>}
            </div>
          ))}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              Cancel
            </Button>
            <Button type="submit" disabled={loading}>
              {loading ? "Saving..." : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
