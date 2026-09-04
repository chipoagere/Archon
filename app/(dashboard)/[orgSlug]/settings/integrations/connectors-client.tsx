"use client";

import * as React from "react";
import { toast } from "sonner";
import {
  IconPlus,
  IconTrash,
  IconPencil,
  IconPlayerPlay,
  IconCircleCheck,
  IconCircleX,
  IconAlertCircle,
  IconLoader2,
  IconRefresh,
  IconHistory,
  IconChevronDown,
  IconChevronRight,
  IconLink,
  IconApi,
  IconArrowRight,
  IconArrowLeft,
  IconArrowsLeftRight,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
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
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  createConnectorAction,
  updateConnectorAction,
  deleteConnectorAction,
  testConnectorAction,
  createEndpointAction,
  updateEndpointAction,
  deleteEndpointAction,
  executeEndpointAction,
  getConnectorLogsAction,
} from "@/src/lib/actions/connectors";
import type { ConnectorAuth, ConnectorDirection, ConnectorResourceType } from "@/src/lib/db/schema";

// ── Types ──────────────────────────────────────────────────────────────────────

type FieldMapping = { archonField: string; externalField: string; transform?: string };

type Endpoint = {
  id: string;
  name: string;
  description: string | null;
  method: string;
  path: string;
  direction: string;
  resourceType: string;
  bodyTemplate: Record<string, unknown> | null;
  fieldMappings: FieldMapping[];
  queryParams: Record<string, string>;
  enabled: boolean;
};

type Connector = {
  id: string;
  name: string;
  description: string | null;
  baseUrl: string;
  auth: ConnectorAuth;
  defaultHeaders: Record<string, string>;
  status: string;
  lastSyncAt: Date | null;
  createdAt: Date;
  endpoints: Endpoint[];
};

type SyncLog = {
  id: string;
  direction: string;
  status: string;
  statusCode: number | null;
  requestUrl: string | null;
  errorMessage: string | null;
  recordsAffected: number | null;
  executedAt: Date;
};

interface Props {
  orgSlug: string;
  initialConnectors: Connector[];
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function StatusIcon({ status }: { status: string }) {
  if (status === "active" || status === "success")
    return <IconCircleCheck className="h-4 w-4 text-[var(--accent-green)]" />;
  if (status === "error")
    return <IconCircleX className="h-4 w-4 text-[var(--accent-red)]" />;
  return <IconAlertCircle className="h-4 w-4 text-[var(--accent-amber)]" />;
}

function DirectionIcon({ direction }: { direction: string }) {
  if (direction === "inbound") return <IconArrowLeft className="h-3.5 w-3.5" />;
  if (direction === "outbound") return <IconArrowRight className="h-3.5 w-3.5" />;
  return <IconArrowsLeftRight className="h-3.5 w-3.5" />;
}

function EmptyState({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: React.ElementType;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-[var(--border)] py-12 text-center">
      <div className="rounded-full bg-[var(--surface-2)] p-3">
        <Icon className="h-6 w-6 text-muted-foreground" />
      </div>
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground mt-1 max-w-xs">{description}</p>
      </div>
      {action}
    </div>
  );
}

// ── Auth fields ────────────────────────────────────────────────────────────────

function AuthFields({
  auth,
  onChange,
}: {
  auth: ConnectorAuth;
  onChange: (a: ConnectorAuth) => void;
}) {
  return (
    <div className="space-y-3">
      <div>
        <Label>Auth Type</Label>
        <Select
          value={auth.type}
          onValueChange={(v) => {
            if (v === "none") onChange({ type: "none" });
            else if (v === "bearer") onChange({ type: "bearer", token: "" });
            else if (v === "api_key") onChange({ type: "api_key", headerName: "X-API-Key", value: "" });
            else if (v === "basic") onChange({ type: "basic", username: "", password: "" });
          }}
        >
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">No Auth</SelectItem>
            <SelectItem value="bearer">Bearer Token</SelectItem>
            <SelectItem value="api_key">API Key (Header)</SelectItem>
            <SelectItem value="basic">Basic Auth</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {auth.type === "bearer" && (
        <div>
          <Label>Token</Label>
          <Input
            type="password"
            placeholder="your-token"
            value={auth.token}
            onChange={(e) => onChange({ type: "bearer", token: e.target.value })}
          />
        </div>
      )}

      {auth.type === "api_key" && (
        <>
          <div>
            <Label>Header Name</Label>
            <Input
              placeholder="X-API-Key"
              value={auth.headerName}
              onChange={(e) => onChange({ ...auth, headerName: e.target.value })}
            />
          </div>
          <div>
            <Label>Value</Label>
            <Input
              type="password"
              placeholder="your-api-key"
              value={auth.value}
              onChange={(e) => onChange({ ...auth, value: e.target.value })}
            />
          </div>
        </>
      )}

      {auth.type === "basic" && (
        <>
          <div>
            <Label>Username</Label>
            <Input
              value={auth.username}
              onChange={(e) => onChange({ ...auth, username: e.target.value })}
            />
          </div>
          <div>
            <Label>Password</Label>
            <Input
              type="password"
              value={auth.password}
              onChange={(e) => onChange({ ...auth, password: e.target.value })}
            />
          </div>
        </>
      )}
    </div>
  );
}

// ── Create/Edit Connector Dialog ───────────────────────────────────────────────

function ConnectorDialog({
  open,
  onClose,
  orgSlug,
  existing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  orgSlug: string;
  existing?: Connector;
  onSaved: (c: Connector) => void;
}) {
  const [name, setName] = React.useState(existing?.name ?? "");
  const [description, setDescription] = React.useState(existing?.description ?? "");
  const [baseUrl, setBaseUrl] = React.useState(existing?.baseUrl ?? "");
  const [auth, setAuth] = React.useState<ConnectorAuth>(
    existing?.auth ?? { type: "none" }
  );
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setName(existing?.name ?? "");
      setDescription(existing?.description ?? "");
      setBaseUrl(existing?.baseUrl ?? "");
      setAuth(existing?.auth ?? { type: "none" });
    }
  }, [open, existing]);

  async function handleSubmit() {
    if (!name.trim() || !baseUrl.trim()) {
      toast.error("Name and Base URL are required");
      return;
    }
    setLoading(true);
    try {
      const result = existing
        ? await updateConnectorAction(orgSlug, existing.id, { name, description, baseUrl, auth })
        : await createConnectorAction(orgSlug, { name, description, baseUrl, auth });

      if ("error" in result) { toast.error(result.error); return; }
      toast.success(existing ? "Connector updated" : "Connector created");
      onSaved({ ...(result.connector as unknown as Connector), endpoints: existing?.endpoints ?? [] });
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit Connector" : "Add API Connector"}</DialogTitle>
          <DialogDescription>
            Connect to any external service. Archon will authenticate using your credentials and can exchange data via configured endpoints.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <Label>Name *</Label>
            <Input placeholder="e.g. REDCap, ODK Central, My LIMS" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label>Description</Label>
            <Input placeholder="Optional — what does this connector do?" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div>
            <Label>Base URL *</Label>
            <Input placeholder="https://redcap.example.com/api" value={baseUrl} onChange={(e) => setBaseUrl(e.target.value)} />
            <p className="text-xs text-muted-foreground mt-1">All endpoints will be relative to this URL.</p>
          </div>
          <Separator />
          <AuthFields auth={auth} onChange={setAuth} />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={loading} className="gap-1.5">
            {loading && <IconLoader2 className="h-4 w-4 animate-spin" />}
            {existing ? "Save Changes" : "Create Connector"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Create/Edit Endpoint Dialog ────────────────────────────────────────────────

function EndpointDialog({
  open,
  onClose,
  orgSlug,
  connectorId,
  existing,
  onSaved,
}: {
  open: boolean;
  onClose: () => void;
  orgSlug: string;
  connectorId: string;
  existing?: Endpoint;
  onSaved: (e: Endpoint) => void;
}) {
  const [name, setName] = React.useState(existing?.name ?? "");
  const [description, setDescription] = React.useState(existing?.description ?? "");
  const [method, setMethod] = React.useState(existing?.method ?? "GET");
  const [path, setPath] = React.useState(existing?.path ?? "/");
  const [direction, setDirection] = React.useState<ConnectorDirection>(
    (existing?.direction as ConnectorDirection) ?? "inbound"
  );
  const [resourceType, setResourceType] = React.useState<ConnectorResourceType>(
    (existing?.resourceType as ConnectorResourceType) ?? "custom"
  );
  const [bodyTemplate, setBodyTemplate] = React.useState(
    existing?.bodyTemplate ? JSON.stringify(existing.bodyTemplate, null, 2) : ""
  );
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setName(existing?.name ?? "");
      setDescription(existing?.description ?? "");
      setMethod(existing?.method ?? "GET");
      setPath(existing?.path ?? "/");
      setDirection((existing?.direction as ConnectorDirection) ?? "inbound");
      setResourceType((existing?.resourceType as ConnectorResourceType) ?? "custom");
      setBodyTemplate(existing?.bodyTemplate ? JSON.stringify(existing.bodyTemplate, null, 2) : "");
    }
  }, [open, existing]);

  async function handleSubmit() {
    if (!name.trim() || !path.trim()) { toast.error("Name and path are required"); return; }
    let parsedBody: Record<string, unknown> | undefined;
    if (bodyTemplate.trim()) {
      try { parsedBody = JSON.parse(bodyTemplate); } catch { toast.error("Invalid JSON in body template"); return; }
    }
    setLoading(true);
    try {
      const data = { name, description, method, path, direction, resourceType, bodyTemplate: parsedBody };
      const result = existing
        ? await updateEndpointAction(orgSlug, existing.id, data)
        : await createEndpointAction(orgSlug, connectorId, data);
      if ("error" in result) { toast.error(result.error); return; }
      toast.success(existing ? "Endpoint updated" : "Endpoint added");
      onSaved(result.endpoint as Endpoint);
      onClose();
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{existing ? "Edit Endpoint" : "Add Endpoint"}</DialogTitle>
          <DialogDescription>
            Define an API operation. Use {"{{variable}}"} placeholders in the path or body that you can fill in when executing.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <div>
            <Label>Name *</Label>
            <Input placeholder="e.g. Get Patients, Submit Result" value={name} onChange={(e) => setName(e.target.value)} />
          </div>
          <div>
            <Label>Description</Label>
            <Input placeholder="What does this endpoint do?" value={description} onChange={(e) => setDescription(e.target.value)} />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label>Method</Label>
              <Select value={method} onValueChange={setMethod}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  {["GET", "POST", "PUT", "PATCH", "DELETE"].map((m) => (
                    <SelectItem key={m} value={m}>{m}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label>Direction</Label>
              <Select value={direction} onValueChange={(v) => setDirection(v as ConnectorDirection)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="inbound">Inbound (read from external)</SelectItem>
                  <SelectItem value="outbound">Outbound (write to external)</SelectItem>
                  <SelectItem value="bidirectional">Bidirectional</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label>Path *</Label>
            <Input placeholder="/records or /records/{{sample_id}}" value={path} onChange={(e) => setPath(e.target.value)} />
            <p className="text-xs text-muted-foreground mt-1">Relative to the connector base URL. Use {"{{variable}}"} for dynamic values.</p>
          </div>
          <div>
            <Label>Archon Resource Type</Label>
            <Select value={resourceType} onValueChange={(v) => setResourceType(v as ConnectorResourceType)}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="samples">Samples</SelectItem>
                <SelectItem value="notebooks">Notebooks</SelectItem>
                <SelectItem value="inventory">Inventory</SelectItem>
                <SelectItem value="protocols">Protocols</SelectItem>
                <SelectItem value="custom">Custom / Other</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {["POST", "PUT", "PATCH"].includes(method) && (
            <div>
              <Label>Request Body Template (JSON)</Label>
              <Textarea
                className="font-mono text-xs"
                rows={6}
                placeholder={'{\n  "patient_id": "{{sample_id}}",\n  "result": "{{result_value}}"\n}'}
                value={bodyTemplate}
                onChange={(e) => setBodyTemplate(e.target.value)}
              />
              <p className="text-xs text-muted-foreground mt-1">Use {"{{variable}}"} placeholders — you fill them in when executing.</p>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={loading}>Cancel</Button>
          <Button onClick={handleSubmit} disabled={loading} className="gap-1.5">
            {loading && <IconLoader2 className="h-4 w-4 animate-spin" />}
            {existing ? "Save Changes" : "Add Endpoint"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Execute Endpoint Dialog ────────────────────────────────────────────────────

function ExecuteDialog({
  open,
  onClose,
  orgSlug,
  connector,
  endpoint,
}: {
  open: boolean;
  onClose: () => void;
  orgSlug: string;
  connector: Connector;
  endpoint: Endpoint;
}) {
  // Extract {{variable}} names from path + body template
  const allText = endpoint.path + JSON.stringify(endpoint.bodyTemplate ?? {});
  const varNames = [...new Set([...allText.matchAll(/\{\{(\w+)\}\}/g)].map((m) => m[1]))];

  const [vars, setVars] = React.useState<Record<string, string>>(
    Object.fromEntries(varNames.map((v) => [v, ""]))
  );
  const [loading, setLoading] = React.useState(false);
  const [result, setResult] = React.useState<{
    ok: boolean;
    statusCode: number | null;
    responseData: unknown;
    errorMessage: string | null;
    recordsAffected: number;
  } | null>(null);

  React.useEffect(() => {
    if (open) {
      setVars(Object.fromEntries(varNames.map((v) => [v, ""])));
      setResult(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  async function handleExecute() {
    setLoading(true);
    try {
      const res = await executeEndpointAction(orgSlug, connector.id, endpoint.id, vars);
      if ("error" in res) { toast.error(res.error); return; }
      setResult(res);
      if (res.ok) toast.success(`Success — ${res.recordsAffected} record(s) affected`);
      else toast.error(`Request failed: ${res.errorMessage}`);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Execute: {endpoint.name}</DialogTitle>
          <DialogDescription>
            <span className="font-mono text-xs">{endpoint.method} {connector.baseUrl}{endpoint.path}</span>
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-2">
          {varNames.length > 0 && (
            <div className="space-y-3">
              <p className="text-sm font-medium">Variables</p>
              {varNames.map((v) => (
                <div key={v}>
                  <Label className="font-mono text-xs">{`{{${v}}}`}</Label>
                  <Input
                    placeholder={`Value for ${v}`}
                    value={vars[v] ?? ""}
                    onChange={(e) => setVars((prev) => ({ ...prev, [v]: e.target.value }))}
                  />
                </div>
              ))}
            </div>
          )}

          {result && (
            <div className="rounded-lg border border-[var(--border)] p-3 space-y-2">
              <div className="flex items-center gap-2">
                <StatusIcon status={result.ok ? "success" : "error"} />
                <span className="text-sm font-medium">
                  {result.ok ? "Success" : "Failed"} {result.statusCode ? `(HTTP ${result.statusCode})` : ""}
                </span>
                {result.ok && (
                  <Badge variant="outline" className="text-xs">{result.recordsAffected} records</Badge>
                )}
              </div>
              {result.errorMessage && (
                <p className="text-xs text-[var(--accent-red)]">{result.errorMessage}</p>
              )}
              {result.responseData != null && (
                <div>
                  <p className="text-xs text-muted-foreground mb-1">Response</p>
                  <pre className="text-xs font-mono bg-[var(--surface-2)] rounded p-2 overflow-auto max-h-40">
                    {JSON.stringify(result.responseData, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>Close</Button>
          <Button onClick={handleExecute} disabled={loading} className="gap-1.5">
            {loading ? <IconLoader2 className="h-4 w-4 animate-spin" /> : <IconPlayerPlay className="h-4 w-4" />}
            Execute
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

// ── Sync Logs Sheet ────────────────────────────────────────────────────────────

function SyncLogsSheet({
  open,
  onClose,
  orgSlug,
  connector,
}: {
  open: boolean;
  onClose: () => void;
  orgSlug: string;
  connector: Connector;
}) {
  const [logs, setLogs] = React.useState<SyncLog[]>([]);
  const [loading, setLoading] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setLoading(true);
      getConnectorLogsAction(orgSlug, connector.id)
        .then((res) => { if ("logs" in res) setLogs(res.logs as SyncLog[]); })
        .finally(() => setLoading(false));
    }
  }, [open, orgSlug, connector.id]);

  return (
    <Sheet open={open} onOpenChange={(v) => !v && onClose()}>
      <SheetContent className="w-full sm:max-w-lg overflow-y-auto">
        <SheetHeader>
          <SheetTitle>Sync Logs — {connector.name}</SheetTitle>
          <SheetDescription>Last 20 requests to/from this connector</SheetDescription>
        </SheetHeader>
        <div className="mt-4 space-y-2">
          {loading ? (
            <div className="flex justify-center py-8">
              <IconLoader2 className="h-5 w-5 animate-spin text-muted-foreground" />
            </div>
          ) : logs.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-8">No sync activity yet</p>
          ) : (
            logs.map((log) => (
              <div key={log.id} className="rounded-lg border border-[var(--border)] p-3 space-y-1">
                <div className="flex items-center gap-2">
                  <StatusIcon status={log.status} />
                  <span className="text-sm font-medium">{log.status === "success" ? "Success" : "Error"}</span>
                  {log.statusCode && <Badge variant="outline" className="text-xs">HTTP {log.statusCode}</Badge>}
                  <Badge variant="outline" className="text-xs gap-1">
                    <DirectionIcon direction={log.direction} />
                    {log.direction}
                  </Badge>
                  <span className="text-xs text-muted-foreground ml-auto">
                    {new Date(log.executedAt).toLocaleString()}
                  </span>
                </div>
                {log.requestUrl && (
                  <p className="text-xs font-mono text-muted-foreground truncate">{log.requestUrl}</p>
                )}
                {log.errorMessage && (
                  <p className="text-xs text-[var(--accent-red)]">{log.errorMessage}</p>
                )}
                {log.recordsAffected != null && log.recordsAffected > 0 && (
                  <p className="text-xs text-muted-foreground">{log.recordsAffected} record(s) affected</p>
                )}
              </div>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

// ── Connector Card ─────────────────────────────────────────────────────────────

function ConnectorCard({
  connector,
  orgSlug,
  onUpdated,
  onDeleted,
}: {
  connector: Connector;
  orgSlug: string;
  onUpdated: (c: Connector) => void;
  onDeleted: (id: string) => void;
}) {
  const [expanded, setExpanded] = React.useState(false);
  const [showEdit, setShowEdit] = React.useState(false);
  const [showLogs, setShowLogs] = React.useState(false);
  const [showAddEndpoint, setShowAddEndpoint] = React.useState(false);
  const [editEndpoint, setEditEndpoint] = React.useState<Endpoint | null>(null);
  const [executeEndpoint, setExecuteEndpoint] = React.useState<Endpoint | null>(null);
  const [endpoints, setEndpoints] = React.useState<Endpoint[]>(connector.endpoints ?? []);
  const [testing, setTesting] = React.useState(false);

  async function handleTest() {
    setTesting(true);
    try {
      const res = await testConnectorAction(orgSlug, connector.id);
      if (res.ok) toast.success(`Connected — HTTP ${res.statusCode}`);
      else toast.error(`Connection failed: ${res.errorMessage}`);
      onUpdated({ ...connector, status: res.ok ? "active" : "error" });
    } finally {
      setTesting(false);
    }
  }

  async function handleDeleteEndpoint(endpointId: string) {
    const res = await deleteEndpointAction(orgSlug, endpointId);
    if ("error" in res) { toast.error(res.error); return; }
    setEndpoints((prev) => prev.filter((e) => e.id !== endpointId));
    toast.success("Endpoint removed");
  }

  return (
    <>
      <div className="rounded-lg border border-[var(--border)] overflow-hidden">
        {/* Header */}
        <div className="flex items-center gap-3 p-4 bg-[var(--surface-1)]">
          <button onClick={() => setExpanded(!expanded)} className="flex items-center gap-1 text-muted-foreground hover:text-foreground transition-colors">
            {expanded ? <IconChevronDown className="h-4 w-4" /> : <IconChevronRight className="h-4 w-4" />}
          </button>
          <StatusIcon status={connector.status} />
          <div className="flex-1 min-w-0">
            <p className="text-sm font-medium truncate">{connector.name}</p>
            <p className="text-xs text-muted-foreground font-mono truncate">{connector.baseUrl}</p>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <Badge variant="outline" className="text-xs">{endpoints.length} endpoint{endpoints.length !== 1 ? "s" : ""}</Badge>
            {connector.lastSyncAt && (
              <span className="text-xs text-muted-foreground hidden sm:block">
                Last sync {new Date(connector.lastSyncAt).toLocaleDateString()}
              </span>
            )}
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleTest} disabled={testing} title="Test connection">
              {testing ? <IconLoader2 className="h-3.5 w-3.5 animate-spin" /> : <IconRefresh className="h-3.5 w-3.5" />}
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setShowLogs(true)} title="View sync logs">
              <IconHistory className="h-3.5 w-3.5" />
            </Button>
            <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setShowEdit(true)} title="Edit connector">
              <IconPencil className="h-3.5 w-3.5" />
            </Button>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive">
                  <IconTrash className="h-3.5 w-3.5" />
                </Button>
              </AlertDialogTrigger>
              <AlertDialogContent>
                <AlertDialogHeader>
                  <AlertDialogTitle>Delete connector?</AlertDialogTitle>
                  <AlertDialogDescription>
                    This will permanently delete &quot;{connector.name}&quot; and all its endpoints and sync logs.
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter>
                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                  <AlertDialogAction
                    className="bg-destructive hover:bg-destructive/90"
                    onClick={async () => {
                      const res = await deleteConnectorAction(orgSlug, connector.id);
                      if ("error" in res) { toast.error(res.error); return; }
                      onDeleted(connector.id);
                      toast.success("Connector deleted");
                    }}
                  >
                    Delete
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        </div>

        {/* Endpoints */}
        {expanded && (
          <div className="border-t border-[var(--border)] divide-y divide-[var(--border)]">
            {endpoints.length === 0 ? (
              <div className="p-4 text-center">
                <p className="text-xs text-muted-foreground">No endpoints yet. Add one to start exchanging data.</p>
              </div>
            ) : (
              endpoints.map((ep) => (
                <div key={ep.id} className="flex items-center gap-3 px-4 py-2.5 bg-[var(--surface-2)]">
                  <Badge variant="outline" className="text-xs font-mono shrink-0">{ep.method}</Badge>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm truncate">{ep.name}</p>
                    <p className="text-xs text-muted-foreground font-mono truncate">{ep.path}</p>
                  </div>
                  <Badge variant="outline" className="text-xs gap-1 shrink-0">
                    <DirectionIcon direction={ep.direction} />
                    {ep.direction}
                  </Badge>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button
                      variant="ghost" size="icon" className="h-7 w-7"
                      onClick={() => setExecuteEndpoint(ep)}
                      title="Execute"
                    >
                      <IconPlayerPlay className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setEditEndpoint(ep)} title="Edit">
                      <IconPencil className="h-3.5 w-3.5" />
                    </Button>
                    <AlertDialog>
                      <AlertDialogTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-7 w-7 text-muted-foreground hover:text-destructive">
                          <IconTrash className="h-3.5 w-3.5" />
                        </Button>
                      </AlertDialogTrigger>
                      <AlertDialogContent>
                        <AlertDialogHeader>
                          <AlertDialogTitle>Remove endpoint?</AlertDialogTitle>
                          <AlertDialogDescription>Remove &quot;{ep.name}&quot;?</AlertDialogDescription>
                        </AlertDialogHeader>
                        <AlertDialogFooter>
                          <AlertDialogCancel>Cancel</AlertDialogCancel>
                          <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={() => handleDeleteEndpoint(ep.id)}>
                            Remove
                          </AlertDialogAction>
                        </AlertDialogFooter>
                      </AlertDialogContent>
                    </AlertDialog>
                  </div>
                </div>
              ))
            )}
            <div className="p-3 flex justify-end bg-[var(--surface-1)]">
              <Button variant="outline" size="sm" onClick={() => setShowAddEndpoint(true)} className="gap-1.5">
                <IconPlus className="h-3.5 w-3.5" />
                Add Endpoint
              </Button>
            </div>
          </div>
        )}
      </div>

      {/* Dialogs */}
      <ConnectorDialog
        open={showEdit}
        onClose={() => setShowEdit(false)}
        orgSlug={orgSlug}
        existing={connector}
        onSaved={(c) => { onUpdated({ ...c, endpoints }); setShowEdit(false); }}
      />
      <SyncLogsSheet open={showLogs} onClose={() => setShowLogs(false)} orgSlug={orgSlug} connector={connector} />
      <EndpointDialog
        open={showAddEndpoint}
        onClose={() => setShowAddEndpoint(false)}
        orgSlug={orgSlug}
        connectorId={connector.id}
        onSaved={(ep) => { setEndpoints((prev) => [...prev, ep]); setShowAddEndpoint(false); }}
      />
      {editEndpoint && (
        <EndpointDialog
          open={!!editEndpoint}
          onClose={() => setEditEndpoint(null)}
          orgSlug={orgSlug}
          connectorId={connector.id}
          existing={editEndpoint}
          onSaved={(ep) => {
            setEndpoints((prev) => prev.map((e) => (e.id === ep.id ? ep : e)));
            setEditEndpoint(null);
          }}
        />
      )}
      {executeEndpoint && (
        <ExecuteDialog
          open={!!executeEndpoint}
          onClose={() => setExecuteEndpoint(null)}
          orgSlug={orgSlug}
          connector={connector}
          endpoint={executeEndpoint}
        />
      )}
    </>
  );
}

// ── Main Component ─────────────────────────────────────────────────────────────

export function ConnectorsClient({ orgSlug, initialConnectors }: Props) {
  const [connectors, setConnectors] = React.useState<Connector[]>(initialConnectors);
  const [showCreate, setShowCreate] = React.useState(false);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <p className="text-sm text-muted-foreground">
          Connect Archon to any external application — REDCap, ODK, custom LIMS, hospital systems, or any REST API. Read and write data in both directions.
        </p>
        <Button size="sm" onClick={() => setShowCreate(true)} className="gap-1.5 shrink-0 ml-4">
          <IconPlus className="h-4 w-4" />
          Add Connector
        </Button>
      </div>

      {connectors.length === 0 ? (
        <EmptyState
          icon={IconApi}
          title="No connectors yet"
          description="Add a connector to start exchanging data with any external API — REDCap, ODK Central, hospital systems, or any custom REST service."
          action={
            <Button onClick={() => setShowCreate(true)} className="gap-1.5">
              <IconPlus className="h-4 w-4" />
              Add Connector
            </Button>
          }
        />
      ) : (
        <div className="space-y-3">
          {connectors.map((c) => (
            <ConnectorCard
              key={c.id}
              connector={c}
              orgSlug={orgSlug}
              onUpdated={(updated) =>
                setConnectors((prev) => prev.map((x) => (x.id === updated.id ? updated : x)))
              }
              onDeleted={(id) => setConnectors((prev) => prev.filter((x) => x.id !== id))}
            />
          ))}
        </div>
      )}

      <ConnectorDialog
        open={showCreate}
        onClose={() => setShowCreate(false)}
        orgSlug={orgSlug}
        onSaved={(c) => {
          setConnectors((prev) => [{ ...c, endpoints: [] } as Connector, ...prev]);
          setShowCreate(false);
        }}
      />
    </div>
  );
}
