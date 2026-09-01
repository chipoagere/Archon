"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  IconKey,
  IconWebhook,
  IconPlus,
  IconTrash,
  IconCopy,
  IconCheck,
  IconLoader2,
  IconEye,
  IconEyeOff,
  IconRefresh,
  IconHistory,
  IconExternalLink,
  IconPencil,
  IconPlayerPlay,
  IconCircleCheck,
  IconCircleX,
  IconAlertCircle,
  IconCode,
  IconBook2,
  IconApi,
} from "@tabler/icons-react";
import { ConnectorsClient } from "./connectors-client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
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
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  createApiKeyAction,
  revokeApiKeyAction,
  createWebhookAction,
  updateWebhookAction,
  deleteWebhookAction,
  testWebhookAction,
} from "@/src/lib/actions/api-framework";
import Link from "next/link";

// ── Constants ─────────────────────────────────────────────────────────────────

// Every scope here must be enforced by a real route in app/api/v1/ — see
// docs/api reference. Offering a scope with nothing behind it lets someone
// create a key that looks like it grants access and silently does nothing;
// inventory:read, inventory:write, audit:read and notebooks:write used to be
// listed here with no backing endpoint and have been removed for that reason.
const AVAILABLE_SCOPES = [
  { value: "samples:read", label: "Samples — Read", group: "Samples" },
  { value: "samples:write", label: "Samples — Write", group: "Samples" },
  { value: "notebooks:read", label: "Notebooks — Read", group: "Notebooks" },
  { value: "protocols:read", label: "Protocols — Read", group: "Protocols" },
];

const AVAILABLE_EVENTS = [
  { value: "sample.created", label: "Sample Created", group: "Samples" },
  { value: "sample.updated", label: "Sample Updated", group: "Samples" },
  { value: "sample.completed", label: "Sample Completed", group: "Samples" },
  { value: "notebook.created", label: "Notebook Created", group: "Notebooks" },
  { value: "notebook.finalized", label: "Notebook Finalized", group: "Notebooks" },
  { value: "protocol.executed", label: "Protocol Executed", group: "Protocols" },
  { value: "sop.completed", label: "SOP Completed", group: "SOPs" },
  { value: "inventory.low_stock", label: "Inventory Low Stock", group: "Inventory" },
];

// ── Types ─────────────────────────────────────────────────────────────────────

type ApiKey = {
  id: string;
  name: string;
  keyPrefix: string;
  scopes: string[];
  status: string;
  lastUsedAt: Date | null;
  expiresAt: Date | null;
  createdAt: Date;
};

type ApiWebhook = {
  id: string;
  name: string;
  url: string;
  secret: string | null;
  events: string[];
  status: string;
  lastTriggeredAt: Date | null;
  failureCount: number;
  createdAt: Date;
};

type ExternalConnector = {
  id: string;
  name: string;
  description: string | null;
  baseUrl: string;
  auth: Record<string, unknown>;
  defaultHeaders: Record<string, string>;
  status: string;
  lastSyncAt: Date | null;
  createdAt: Date;
  endpoints: unknown[];
};

interface Props {
  orgSlug: string;
  initialApiKeys: ApiKey[];
  initialWebhooks: ApiWebhook[];
  initialConnectors: ExternalConnector[];
}

// ── Main component ────────────────────────────────────────────────────────────

export function ApiFrameworkClient({ orgSlug, initialApiKeys, initialWebhooks, initialConnectors }: Props) {
  const [apiKeys, setApiKeys] = React.useState<ApiKey[]>(initialApiKeys);
  const [webhooks, setWebhooks] = React.useState<ApiWebhook[]>(initialWebhooks);
  const [showCreateKey, setShowCreateKey] = React.useState(false);
  const [generatedKey, setGeneratedKey] = React.useState<{ plaintext: string; name: string } | null>(null);
  const [showCreateWebhook, setShowCreateWebhook] = React.useState(false);
  const [editWebhook, setEditWebhook] = React.useState<ApiWebhook | null>(null);
  const [deliveryWebhook, setDeliveryWebhook] = React.useState<ApiWebhook | null>(null);

  return (
    <div className="space-y-6 animate-fade-up">
      <div>
        <h3 className="text-lg font-medium">API &amp; Integrations</h3>
        <p className="text-sm text-muted-foreground">
          Manage API keys and webhooks to connect external applications to your Archon lab.
        </p>
      </div>
      <Separator />

      <Tabs defaultValue="connections">
        <TabsList className="mb-4">
          <TabsTrigger value="connections" className="gap-2">
            <IconApi className="h-4 w-4" />
            Connections
          </TabsTrigger>
          <TabsTrigger value="api-keys" className="gap-2">
            <IconKey className="h-4 w-4" />
            API Keys
          </TabsTrigger>
          <TabsTrigger value="webhooks" className="gap-2">
            <IconWebhook className="h-4 w-4" />
            Webhooks
          </TabsTrigger>
        </TabsList>

        {/* ── Connections tab ───────────────────────────────────────────────── */}
        <TabsContent value="connections" className="space-y-4">
          <ConnectorsClient orgSlug={orgSlug} initialConnectors={initialConnectors as Parameters<typeof ConnectorsClient>[0]["initialConnectors"]} />
        </TabsContent>

        {/* ── API Keys tab ─────────────────────────────────────────────────── */}
        <TabsContent value="api-keys" className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-muted-foreground">
                API keys allow external applications to authenticate with Archon&apos;s REST API.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" asChild className="gap-1.5">
                <Link href={`/${orgSlug}/settings/api-docs`}>
                  <IconBook2 className="h-4 w-4" />
                  API Docs
                </Link>
              </Button>
              <Button size="sm" onClick={() => setShowCreateKey(true)} className="gap-1.5">
                <IconPlus className="h-4 w-4" />
                Create Key
              </Button>
            </div>
          </div>

          {apiKeys.length === 0 ? (
            <EmptyState
              icon={IconKey}
              title="No API keys yet"
              description="Create your first API key to start integrating external tools with Archon."
              action={
                <Button onClick={() => setShowCreateKey(true)} className="gap-1.5">
                  <IconPlus className="h-4 w-4" />
                  Create API Key
                </Button>
              }
            />
          ) : (
            <div className="rounded-lg border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
              {apiKeys.map((key) => (
                <ApiKeyRow
                  key={key.id}
                  apiKey={key}
                  orgSlug={orgSlug}
                  onRevoked={() =>
                    setApiKeys((prev) =>
                      prev.map((k) => (k.id === key.id ? { ...k, status: "revoked" } : k))
                    )
                  }
                />
              ))}
            </div>
          )}
        </TabsContent>

        {/* ── Webhooks tab ─────────────────────────────────────────────────── */}
        <TabsContent value="webhooks" className="space-y-4">
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground">
              Webhooks push real-time event notifications to your external systems via HTTP POST.
            </p>
            <Button size="sm" onClick={() => setShowCreateWebhook(true)} className="gap-1.5">
              <IconPlus className="h-4 w-4" />
              Add Webhook
            </Button>
          </div>

          {webhooks.length === 0 ? (
            <EmptyState
              icon={IconWebhook}
              title="No webhooks yet"
              description="Add a webhook endpoint to receive real-time event notifications from Archon."
              action={
                <Button onClick={() => setShowCreateWebhook(true)} className="gap-1.5">
                  <IconPlus className="h-4 w-4" />
                  Add Webhook
                </Button>
              }
            />
          ) : (
            <div className="rounded-lg border border-[var(--border)] divide-y divide-[var(--border)] overflow-hidden">
              {webhooks.map((wh) => (
                <WebhookRow
                  key={wh.id}
                  webhook={wh}
                  orgSlug={orgSlug}
                  onEdit={() => setEditWebhook(wh)}
                  onDeleted={() => setWebhooks((prev) => prev.filter((w) => w.id !== wh.id))}
                  onViewDeliveries={() => setDeliveryWebhook(wh)}
                  onUpdated={(updated) =>
                    setWebhooks((prev) => prev.map((w) => (w.id === updated.id ? updated : w)))
                  }
                />
              ))}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Modals */}
      {showCreateKey && (
        <CreateApiKeyDialog
          orgSlug={orgSlug}
          onClose={() => setShowCreateKey(false)}
          onCreated={(key, plaintext) => {
            setApiKeys((prev) => [key, ...prev]);
            setShowCreateKey(false);
            setGeneratedKey({ plaintext, name: key.name });
          }}
        />
      )}

      {generatedKey && (
        <RevealKeyDialog
          plaintext={generatedKey.plaintext}
          name={generatedKey.name}
          onClose={() => setGeneratedKey(null)}
        />
      )}

      {showCreateWebhook && (
        <WebhookFormDialog
          orgSlug={orgSlug}
          onClose={() => setShowCreateWebhook(false)}
          onSaved={(wh) => {
            setWebhooks((prev) => [wh, ...prev]);
            setShowCreateWebhook(false);
          }}
        />
      )}

      {editWebhook && (
        <WebhookFormDialog
          orgSlug={orgSlug}
          webhook={editWebhook}
          onClose={() => setEditWebhook(null)}
          onSaved={(wh) => {
            setWebhooks((prev) => prev.map((w) => (w.id === wh.id ? wh : w)));
            setEditWebhook(null);
          }}
        />
      )}

      {deliveryWebhook && (
        <DeliveryHistorySheet
          webhook={deliveryWebhook}
          onClose={() => setDeliveryWebhook(null)}
        />
      )}
    </div>
  );
}

// ── Empty state ───────────────────────────────────────────────────────────────

function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  action: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-[var(--border)] bg-[var(--surface-1)] py-12">
      <div className="h-12 w-12 rounded-full bg-[var(--surface-2)] flex items-center justify-center">
        <Icon className="h-6 w-6 text-muted-foreground" />
      </div>
      <div className="text-center">
        <p className="font-medium">{title}</p>
        <p className="text-sm text-muted-foreground mt-1 max-w-xs">{description}</p>
      </div>
      {action}
    </div>
  );
}

// ── API Key Row ───────────────────────────────────────────────────────────────

function ApiKeyRow({
  apiKey,
  orgSlug,
  onRevoked,
}: {
  apiKey: ApiKey;
  orgSlug: string;
  onRevoked: () => void;
}) {
  const [revoking, setRevoking] = React.useState(false);
  const isRevoked = apiKey.status === "revoked";
  const isExpired = apiKey.expiresAt ? new Date(apiKey.expiresAt) < new Date() : false;

  async function handleRevoke() {
    setRevoking(true);
    const result = await revokeApiKeyAction(apiKey.id, orgSlug);
    setRevoking(false);
    if ("error" in result && result.error) {
      toast.error(result.error);
    } else {
      toast.success(`API key "${apiKey.name}" revoked`);
      onRevoked();
    }
  }

  return (
    <div className="flex items-center gap-4 px-4 py-3 bg-[var(--surface-1)]">
      <div className="h-8 w-8 rounded-md bg-[var(--surface-2)] flex items-center justify-center flex-shrink-0">
        <IconKey className="h-4 w-4 text-muted-foreground" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm">{apiKey.name}</span>
          {isRevoked ? (
            <Badge variant="destructive" className="text-xs">Revoked</Badge>
          ) : isExpired ? (
            <Badge variant="outline" className="text-xs text-amber-500 border-amber-500/30">Expired</Badge>
          ) : (
            <Badge variant="outline" className="text-xs text-green-500 border-green-500/30">Active</Badge>
          )}
        </div>
        <div className="flex items-center gap-3 mt-1 flex-wrap">
          <code className="text-xs text-muted-foreground bg-[var(--surface-2)] px-1.5 py-0.5 rounded font-mono">
            {apiKey.keyPrefix}••••••••
          </code>
          {apiKey.scopes.length > 0 && (
            <div className="flex items-center gap-1 flex-wrap">
              {apiKey.scopes.map((s) => (
                <span key={s} className="text-[10px] bg-[var(--surface-2)] text-muted-foreground px-1.5 py-0.5 rounded">
                  {s}
                </span>
              ))}
            </div>
          )}
        </div>
        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
          {apiKey.lastUsedAt ? (
            <span>Last used {new Date(apiKey.lastUsedAt).toLocaleDateString()}</span>
          ) : (
            <span>Never used</span>
          )}
          {apiKey.expiresAt && (
            <span>Expires {new Date(apiKey.expiresAt).toLocaleDateString()}</span>
          )}
          <span>Created {new Date(apiKey.createdAt).toLocaleDateString()}</span>
        </div>
      </div>

      {!isRevoked && (
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              size="sm"
              className="text-red-500 hover:text-red-600 hover:bg-red-500/10 h-8 gap-1.5 flex-shrink-0"
              disabled={revoking}
            >
              {revoking ? (
                <IconLoader2 className="h-4 w-4 animate-spin" />
              ) : (
                <IconTrash className="h-4 w-4" />
              )}
              Revoke
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Revoke &ldquo;{apiKey.name}&rdquo;?</AlertDialogTitle>
              <AlertDialogDescription>
                This API key will immediately stop working. Any applications using it will lose access. This action cannot be undone.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleRevoke} className="bg-red-600 hover:bg-red-700">
                Revoke Key
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      )}
    </div>
  );
}

// ── Webhook Row ───────────────────────────────────────────────────────────────

function WebhookRow({
  webhook,
  orgSlug,
  onEdit,
  onDeleted,
  onViewDeliveries,
  onUpdated,
}: {
  webhook: ApiWebhook;
  orgSlug: string;
  onEdit: () => void;
  onDeleted: () => void;
  onViewDeliveries: () => void;
  onUpdated: (updated: ApiWebhook) => void;
}) {
  const [testing, setTesting] = React.useState(false);
  const [deleting, setDeleting] = React.useState(false);

  const statusColor =
    webhook.status === "active" ? "text-green-500 border-green-500/30" :
    webhook.status === "failed" ? "text-red-500 border-red-500/30" :
    "text-amber-500 border-amber-500/30";

  async function handleTest() {
    setTesting(true);
    const result = await testWebhookAction(webhook.id, orgSlug);
    setTesting(false);
    if ("error" in result && typeof result.error === "string") {
      toast.error(result.error);
    } else if (result.success) {
      toast.success(`Test ping delivered (HTTP ${result.statusCode})`);
      onUpdated({ ...webhook, lastTriggeredAt: new Date() });
    } else {
      toast.error(`Test failed — HTTP ${result.statusCode ?? "network error"}`);
    }
  }

  async function handleDelete() {
    setDeleting(true);
    const result = await deleteWebhookAction(webhook.id, orgSlug);
    setDeleting(false);
    if ("error" in result && result.error) {
      toast.error(result.error);
    } else {
      toast.success(`Webhook "${webhook.name}" deleted`);
      onDeleted();
    }
  }

  return (
    <div className="flex items-start gap-4 px-4 py-3 bg-[var(--surface-1)]">
      <div className="h-8 w-8 rounded-md bg-[var(--surface-2)] flex items-center justify-center flex-shrink-0 mt-0.5">
        <IconWebhook className="h-4 w-4 text-muted-foreground" />
      </div>

      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 flex-wrap">
          <span className="font-medium text-sm">{webhook.name}</span>
          <Badge variant="outline" className={`text-xs ${statusColor}`}>
            {webhook.status}
          </Badge>
          {webhook.failureCount > 0 && (
            <Badge variant="outline" className="text-xs text-amber-500 border-amber-500/30">
              {webhook.failureCount} failure{webhook.failureCount !== 1 ? "s" : ""}
            </Badge>
          )}
        </div>
        <p className="text-xs text-muted-foreground mt-0.5 truncate">{webhook.url}</p>
        {webhook.events.length > 0 && (
          <div className="flex items-center gap-1 flex-wrap mt-1.5">
            {webhook.events.map((e) => (
              <span key={e} className="text-[10px] bg-[var(--surface-2)] text-muted-foreground px-1.5 py-0.5 rounded">
                {e}
              </span>
            ))}
          </div>
        )}
        <div className="flex items-center gap-3 mt-1 text-xs text-muted-foreground">
          {webhook.lastTriggeredAt ? (
            <span>Last triggered {new Date(webhook.lastTriggeredAt).toLocaleDateString()}</span>
          ) : (
            <span>Never triggered</span>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1 flex-shrink-0">
        <Button
          variant="ghost"
          size="icon"
          className="h-8 w-8"
          onClick={handleTest}
          disabled={testing}
          title="Send test ping"
        >
          {testing ? (
            <IconLoader2 className="h-4 w-4 animate-spin" />
          ) : (
            <IconPlayerPlay className="h-4 w-4" />
          )}
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onViewDeliveries} title="Delivery history">
          <IconHistory className="h-4 w-4" />
        </Button>
        <Button variant="ghost" size="icon" className="h-8 w-8" onClick={onEdit} title="Edit">
          <IconPencil className="h-4 w-4" />
        </Button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <Button
              variant="ghost"
              size="icon"
              className="h-8 w-8 text-red-500 hover:text-red-600"
              disabled={deleting}
              title="Delete"
            >
              {deleting ? <IconLoader2 className="h-4 w-4 animate-spin" /> : <IconTrash className="h-4 w-4" />}
            </Button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete &ldquo;{webhook.name}&rdquo;?</AlertDialogTitle>
              <AlertDialogDescription>
                This webhook and its delivery history will be permanently deleted.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Cancel</AlertDialogCancel>
              <AlertDialogAction onClick={handleDelete} className="bg-red-600 hover:bg-red-700">
                Delete
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </div>
  );
}

// ── Create API Key Dialog ─────────────────────────────────────────────────────

function CreateApiKeyDialog({
  orgSlug,
  onClose,
  onCreated,
}: {
  orgSlug: string;
  onClose: () => void;
  onCreated: (key: ApiKey, plaintext: string) => void;
}) {
  const [name, setName] = React.useState("");
  const [scopes, setScopes] = React.useState<string[]>([]);
  const [expiry, setExpiry] = React.useState("");
  const [loading, setLoading] = React.useState(false);

  function toggleScope(value: string) {
    setScopes((prev) => (prev.includes(value) ? prev.filter((s) => s !== value) : [...prev, value]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (scopes.length === 0) {
      toast.error("Select at least one scope");
      return;
    }
    setLoading(true);
    const expiresAt = expiry ? new Date(expiry) : undefined;
    const result = await createApiKeyAction(orgSlug, name, scopes, expiresAt);
    setLoading(false);
    if ("error" in result && result.error) {
      toast.error(result.error);
    } else if ("key" in result && result.key && "plaintext" in result && result.plaintext) {
      onCreated(result.key as ApiKey, result.plaintext as string);
    }
  }

  const groups = [...new Set(AVAILABLE_SCOPES.map((s) => s.group))];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IconKey className="h-5 w-5" />
            Create API Key
          </DialogTitle>
          <DialogDescription>
            Generate a new API key for authenticating external applications with the Archon REST API.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="key-name">Key name</Label>
            <Input
              id="key-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. LIMS Production, Analysis Pipeline"
              required
            />
          </div>

          <div className="grid gap-2">
            <Label>Scopes <span className="text-muted-foreground">(select permissions)</span></Label>
            <div className="rounded-md border border-[var(--border)] p-3 space-y-3">
              {groups.map((group) => (
                <div key={group}>
                  <p className="text-xs font-medium text-muted-foreground mb-1.5">{group}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {AVAILABLE_SCOPES.filter((s) => s.group === group).map((scope) => (
                      <label key={scope.value} className="flex items-center gap-2 cursor-pointer">
                        <Checkbox
                          checked={scopes.includes(scope.value)}
                          onCheckedChange={() => toggleScope(scope.value)}
                        />
                        <span className="text-sm">{scope.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="grid gap-2">
            <Label htmlFor="key-expiry">Expiry date <span className="text-muted-foreground">(optional)</span></Label>
            <Input
              id="key-expiry"
              type="date"
              value={expiry}
              onChange={(e) => setExpiry(e.target.value)}
              min={new Date().toISOString().split("T")[0]}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={loading || !name.trim() || scopes.length === 0}>
              {loading ? (
                <>
                  <IconLoader2 className="h-4 w-4 animate-spin mr-2" />
                  Generating...
                </>
              ) : "Create Key"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Reveal Key Dialog ─────────────────────────────────────────────────────────

function RevealKeyDialog({
  plaintext,
  name,
  onClose,
}: {
  plaintext: string;
  name: string;
  onClose: () => void;
}) {
  const [copied, setCopied] = React.useState(false);
  const [visible, setVisible] = React.useState(true);

  async function handleCopy() {
    await navigator.clipboard.writeText(plaintext);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-green-500">
            <IconCircleCheck className="h-5 w-5" />
            API Key Created
          </DialogTitle>
          <DialogDescription>
            Copy your API key now — it will <strong>never be shown again</strong> after you close this dialog.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 py-2">
          <div className="rounded-lg border border-[var(--border)] bg-[var(--surface-2)] p-3">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-xs font-medium text-muted-foreground">{name}</span>
              <div className="flex items-center gap-1">
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-6 w-6"
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? <IconEyeOff className="h-3.5 w-3.5" /> : <IconEye className="h-3.5 w-3.5" />}
                </Button>
                <Button variant="ghost" size="icon" className="h-6 w-6" onClick={handleCopy}>
                  {copied ? (
                    <IconCheck className="h-3.5 w-3.5 text-green-500" />
                  ) : (
                    <IconCopy className="h-3.5 w-3.5" />
                  )}
                </Button>
              </div>
            </div>
            <code className="text-sm font-mono break-all text-foreground">
              {visible ? plaintext : "•".repeat(plaintext.length)}
            </code>
          </div>

          <div className="flex items-start gap-2 rounded-md bg-amber-500/10 border border-amber-500/20 p-3">
            <IconAlertCircle className="h-4 w-4 text-amber-500 flex-shrink-0 mt-0.5" />
            <p className="text-xs text-amber-500">
              Store this key securely. For security, only the first 10 characters will be shown in the future.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button onClick={handleCopy} variant="outline" className="gap-1.5">
            {copied ? <IconCheck className="h-4 w-4 text-green-500" /> : <IconCopy className="h-4 w-4" />}
            {copied ? "Copied!" : "Copy Key"}
          </Button>
          <Button onClick={onClose}>Done</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Webhook Form Dialog ───────────────────────────────────────────────────────

function WebhookFormDialog({
  orgSlug,
  webhook,
  onClose,
  onSaved,
}: {
  orgSlug: string;
  webhook?: ApiWebhook;
  onClose: () => void;
  onSaved: (wh: ApiWebhook) => void;
}) {
  const isEdit = !!webhook;
  const [name, setName] = React.useState(webhook?.name ?? "");
  const [url, setUrl] = React.useState(webhook?.url ?? "");
  const [secret, setSecret] = React.useState(webhook?.secret ?? "");
  const [events, setEvents] = React.useState<string[]>(webhook?.events ?? []);
  const [loading, setLoading] = React.useState(false);

  function toggleEvent(value: string) {
    setEvents((prev) => (prev.includes(value) ? prev.filter((e) => e !== value) : [...prev, value]));
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (events.length === 0) {
      toast.error("Select at least one event");
      return;
    }
    setLoading(true);

    if (isEdit && webhook) {
      const result = await updateWebhookAction(webhook.id, orgSlug, {
        name,
        url,
        secret: secret || null,
        events,
      });
      setLoading(false);
      if ("error" in result && result.error) {
        toast.error(result.error);
      } else if ("webhook" in result && result.webhook) {
        toast.success("Webhook updated");
        onSaved(result.webhook as ApiWebhook);
      }
    } else {
      const result = await createWebhookAction(orgSlug, { name, url, secret: secret || undefined, events });
      setLoading(false);
      if ("error" in result && result.error) {
        toast.error(result.error);
      } else if ("webhook" in result && result.webhook) {
        toast.success("Webhook created");
        onSaved(result.webhook as ApiWebhook);
      }
    }
  }

  const groups = [...new Set(AVAILABLE_EVENTS.map((e) => e.group))];

  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IconWebhook className="h-5 w-5" />
            {isEdit ? "Edit Webhook" : "Add Webhook"}
          </DialogTitle>
          <DialogDescription>
            Archon will send an HTTP POST to your endpoint when the selected events occur.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="wh-name">Webhook name</Label>
            <Input
              id="wh-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. LIMS Event Sync"
              required
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="wh-url">Endpoint URL</Label>
            <Input
              id="wh-url"
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://your-system.example.com/archon/events"
              required
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="wh-secret">Signing secret <span className="text-muted-foreground">(optional)</span></Label>
            <Input
              id="wh-secret"
              value={secret}
              onChange={(e) => setSecret(e.target.value)}
              placeholder="Sent as X-Webhook-Secret header"
            />
          </div>

          <div className="grid gap-2">
            <Label>Events to subscribe</Label>
            <div className="rounded-md border border-[var(--border)] p-3 space-y-3">
              {groups.map((group) => (
                <div key={group}>
                  <p className="text-xs font-medium text-muted-foreground mb-1.5">{group}</p>
                  <div className="grid grid-cols-2 gap-2">
                    {AVAILABLE_EVENTS.filter((e) => e.group === group).map((evt) => (
                      <label key={evt.value} className="flex items-center gap-2 cursor-pointer">
                        <Checkbox
                          checked={events.includes(evt.value)}
                          onCheckedChange={() => toggleEvent(evt.value)}
                        />
                        <span className="text-sm">{evt.label}</span>
                      </label>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>Cancel</Button>
            <Button type="submit" disabled={loading || !name.trim() || !url.trim() || events.length === 0}>
              {loading ? (
                <>
                  <IconLoader2 className="h-4 w-4 animate-spin mr-2" />
                  {isEdit ? "Saving..." : "Adding..."}
                </>
              ) : isEdit ? "Save Changes" : "Add Webhook"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

// ── Delivery History Sheet ────────────────────────────────────────────────────

function DeliveryHistorySheet({
  webhook,
  onClose,
}: {
  webhook: ApiWebhook;
  onClose: () => void;
}) {
  const [deliveries, setDeliveries] = React.useState<DeliveryEntry[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [expandedId, setExpandedId] = React.useState<string | null>(null);

  React.useEffect(() => {
    async function load() {
      try {
        const res = await fetch(`/api/v1/webhooks/${webhook.id}/deliveries`);
        if (res.ok) {
          const data = await res.json();
          setDeliveries(data);
        }
      } catch {
        // ignore
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [webhook.id]);

  return (
    <Sheet open onOpenChange={(o) => !o && onClose()}>
      <SheetContent className="w-full sm:max-w-xl overflow-y-auto">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2">
            <IconHistory className="h-5 w-5" />
            Delivery History
          </SheetTitle>
          <SheetDescription>{webhook.name} — {webhook.url}</SheetDescription>
        </SheetHeader>

        <div className="mt-6 space-y-2">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground gap-2">
              <IconLoader2 className="h-5 w-5 animate-spin" />
              Loading...
            </div>
          ) : deliveries.length === 0 ? (
            <div className="text-center py-12 text-muted-foreground text-sm">
              No deliveries recorded yet. Use the test button to send a ping.
            </div>
          ) : (
            deliveries.map((d) => (
              <DeliveryEntry
                key={d.id}
                delivery={d}
                expanded={expandedId === d.id}
                onToggle={() => setExpandedId((prev) => (prev === d.id ? null : d.id))}
              />
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

type DeliveryEntry = {
  id: string;
  event: string;
  statusCode: number | null;
  success: boolean;
  responseBody: string | null;
  payload: Record<string, unknown>;
  attemptedAt: string;
};

function DeliveryEntry({
  delivery,
  expanded,
  onToggle,
}: {
  delivery: DeliveryEntry;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <div className="rounded-md border border-[var(--border)] overflow-hidden">
      <button
        className="w-full flex items-center gap-3 px-3 py-2.5 bg-[var(--surface-1)] hover:bg-[var(--surface-2)] transition-colors text-left"
        onClick={onToggle}
      >
        {delivery.success ? (
          <IconCircleCheck className="h-4 w-4 text-green-500 flex-shrink-0" />
        ) : (
          <IconCircleX className="h-4 w-4 text-red-500 flex-shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono bg-[var(--surface-2)] px-1.5 py-0.5 rounded">{delivery.event}</span>
            {delivery.statusCode && (
              <span className={`text-xs font-medium ${delivery.success ? "text-green-500" : "text-red-500"}`}>
                HTTP {delivery.statusCode}
              </span>
            )}
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {new Date(delivery.attemptedAt).toLocaleString()}
          </p>
        </div>
        <IconCode className={`h-4 w-4 text-muted-foreground transition-transform ${expanded ? "rotate-180" : ""}`} />
      </button>

      {expanded && (
        <div className="border-t border-[var(--border)] p-3 bg-[var(--surface-2)] space-y-3">
          <div>
            <p className="text-xs font-medium text-muted-foreground mb-1">Payload</p>
            <pre className="text-xs font-mono overflow-auto max-h-32 text-foreground">
              {JSON.stringify(delivery.payload, null, 2)}
            </pre>
          </div>
          {delivery.responseBody && (
            <div>
              <p className="text-xs font-medium text-muted-foreground mb-1">Response</p>
              <pre className="text-xs font-mono overflow-auto max-h-24 text-muted-foreground">
                {delivery.responseBody}
              </pre>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
