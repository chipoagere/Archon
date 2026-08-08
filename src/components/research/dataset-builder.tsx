"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { Textarea } from "@/components/ui/textarea";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  IconDatabase,
  IconLoader2,
  IconAlertTriangle,
  IconTable,
  IconFilter,
  IconColumns,
} from "@tabler/icons-react";
import { toast } from "sonner";
import {
  listDatasetSourcesAction,
  previewDatasetAction,
  generateDatasetAction,
  type DatasetPreview,
} from "@/src/lib/actions/dataset-generate";
import type { DatasetSourceDescriptor, DatasetFilters } from "@/src/lib/datasets/sources";
import type { DatasetFormat } from "@/src/lib/datasets/serialise";

interface Option {
  value: string;
  label: string;
}

/** A sample folder, tagged with the research it belongs to. */
interface FolderOption extends Option {
  projectId: string;
}

/**
 * Builds a dataset from Archon's own records.
 *
 * Source, then filters, then columns — with a live preview beside them, because
 * the question a scientist actually has is "will this extraction contain what I
 * think it does", and only showing the rows answers it.
 */
export function DatasetBuilder({
  open,
  onOpenChange,
  orgSlug,
  onGenerated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  onGenerated?: () => void;
}) {
  const [sources, setSources] = React.useState<DatasetSourceDescriptor[]>([]);
  const [projects, setProjects] = React.useState<Option[]>([]);
  const [workflows, setWorkflows] = React.useState<Option[]>([]);
  const [sampleFolders, setSampleFolders] = React.useState<FolderOption[]>([]);
  const [loadingSources, setLoadingSources] = React.useState(true);

  const [sourceId, setSourceId] = React.useState<string>("");
  const [filters, setFilters] = React.useState<DatasetFilters>({});
  const [selectedColumns, setSelectedColumns] = React.useState<string[]>([]);

  const [preview, setPreview] = React.useState<DatasetPreview | null>(null);
  const [previewing, setPreviewing] = React.useState(false);
  const [previewError, setPreviewError] = React.useState<string | null>(null);

  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [format, setFormat] = React.useState<DatasetFormat>("csv");
  const [generating, setGenerating] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const source = sources.find((s) => s.id === sourceId);

  // ── Load the registry once the dialog opens ─────────────────────────────────
  React.useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setLoadingSources(true);

    void listDatasetSourcesAction(orgSlug).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error ?? "Could not load data sources");
      } else {
        setSources(result.data.sources);
        setProjects(result.data.projects);
        setWorkflows(result.data.workflows);
        setSampleFolders(result.data.sampleFolders ?? []);
        if (!sourceId && result.data.sources.length > 0) {
          setSourceId(result.data.sources[0].id);
        }
      }
      setLoadingSources(false);
    });

    return () => {
      cancelled = true;
    };
    // sourceId intentionally omitted: this seeds the default once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, orgSlug]);

  // ── Re-run the preview whenever the query changes ───────────────────────────
  React.useEffect(() => {
    if (!open || !sourceId) return;

    let cancelled = false;
    setPreviewing(true);
    setPreviewError(null);

    // Debounced: typing in a text filter would otherwise issue a query per
    // keystroke against tables that can be large.
    const timer = setTimeout(() => {
      void previewDatasetAction({ orgSlug, source: sourceId, filters }).then((result) => {
        if (cancelled) return;
        if ("error" in result) {
          setPreviewError(result.error ?? "Preview failed");
          setPreview(null);
        } else {
          setPreview(result.data);
          // Default the column selection to the source's own defaults whenever
          // the available columns change.
          setSelectedColumns((current) => {
            const available = result.data.columns.map((c) => c.key);
            const kept = current.filter((k) => available.includes(k));
            if (kept.length > 0) return kept;
            return result.data.columns.filter((c) => c.default).map((c) => c.key);
          });
        }
        setPreviewing(false);
      });
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [open, orgSlug, sourceId, filters]);

  // Reset when reopened.
  React.useEffect(() => {
    if (open) return;
    setFilters({});
    setSelectedColumns([]);
    setPreview(null);
    setName("");
    setDescription("");
    setError(null);
  }, [open]);

  React.useEffect(() => {
    // Changing source invalidates filters that belonged to the previous one.
    setFilters({});
    setSelectedColumns([]);
    if (source && !name.trim()) setName(`${source.label} export`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceId]);

  const setFilter = (key: string, value: unknown) => {
    setFilters((prev) => {
      const next = { ...prev };
      if (value === undefined || value === null || value === "" || value === false) {
        delete next[key];
      } else {
        next[key] = value;
      }
      // Folders belong to one research, so changing the research invalidates
      // any folder already chosen. Silently keeping it would produce an
      // extraction filtered on a folder from a different study — which matches
      // nothing, and looks like the data is missing rather than the filter
      // being wrong.
      if (key === "projectId") delete next.folderId;
      return next;
    });
  };

  const toggleColumn = (key: string) => {
    setSelectedColumns((prev) =>
      prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
    );
  };

  const visibleColumns = React.useMemo(
    () => (preview ? preview.columns.filter((c) => selectedColumns.includes(c.key)) : []),
    [preview, selectedColumns],
  );

  const handleGenerate = async () => {
    if (!sourceId) return;
    if (!name.trim()) {
      setError("Give the dataset a name.");
      return;
    }
    if (selectedColumns.length === 0) {
      setError("Select at least one column.");
      return;
    }

    setGenerating(true);
    setError(null);

    const result = await generateDatasetAction({
      orgSlug,
      name: name.trim(),
      description: description.trim() || undefined,
      source: sourceId,
      filters,
      // Preserve the source's column order rather than click order, so two
      // people building the same dataset get identically-shaped files.
      columns: preview
        ? preview.columns.filter((c) => selectedColumns.includes(c.key)).map((c) => c.key)
        : selectedColumns,
      format,
      projectId: (filters.projectId as string | undefined) ?? null,
    });

    setGenerating(false);

    if ("error" in result) {
      setError(result.error);
      return;
    }

    toast.success(`“${name.trim()}” generated`, {
      description: `${result.data.rowCount.toLocaleString()} rows · ${result.data.fileName}`,
    });
    onGenerated?.();
    onOpenChange(false);
  };

  const grouped = React.useMemo(() => {
    const map = new Map<string, DatasetSourceDescriptor[]>();
    for (const s of sources) {
      const list = map.get(s.group) ?? [];
      list.push(s);
      map.set(s.group, list);
    }
    return [...map.entries()];
  }, [sources]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* `sm:max-w-*` — DialogContent's own `sm:max-w-sm` wins above 640px otherwise. */}
      <DialogContent className="sm:max-w-6xl w-[calc(100vw-3rem)] h-[88vh] p-0 gap-0 flex flex-col overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle>Generate a dataset</DialogTitle>
          <DialogDescription>
            Build an extract from the records already in Archon. The source, filters and
            columns are stored with the file, so the same extraction can be run again.
          </DialogDescription>
        </DialogHeader>

        <Separator />

        {loadingSources ? (
          <div className="flex-1 flex items-center justify-center text-muted-foreground">
            <IconLoader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : (
          <div className="flex-1 flex min-h-0">
            {/* ── Left: the query ─────────────────────────────────────────── */}
            <ScrollArea className="w-[380px] shrink-0 border-r">
              <div className="p-4 space-y-5">
                <section className="space-y-2">
                  <SectionLabel icon={<IconDatabase className="h-3.5 w-3.5" />}>
                    Data source
                  </SectionLabel>
                  <Select value={sourceId} onValueChange={setSourceId}>
                    <SelectTrigger className="w-full">
                      <SelectValue placeholder="Choose a source" />
                    </SelectTrigger>
                    <SelectContent>
                      {grouped.map(([group, list]) => (
                        <React.Fragment key={group}>
                          <div className="px-2 py-1.5 text-[10px] uppercase tracking-wider text-muted-foreground">
                            {group}
                          </div>
                          {list.map((s) => (
                            <SelectItem key={s.id} value={s.id}>
                              {s.label}
                            </SelectItem>
                          ))}
                        </React.Fragment>
                      ))}
                    </SelectContent>
                  </Select>
                  {source && (
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {source.description}
                    </p>
                  )}
                </section>

                {source && source.filters.length > 0 && (
                  <section className="space-y-3">
                    <SectionLabel icon={<IconFilter className="h-3.5 w-3.5" />}>
                      Filters
                    </SectionLabel>

                    {source.filters.map((filter) => (
                      <FilterControl
                        key={filter.key}
                        filter={filter}
                        filters={filters}
                        projects={projects}
                        workflows={workflows}
                        sampleFolders={sampleFolders}
                        onChange={setFilter}
                      />
                    ))}

                    {Object.keys(filters).length > 0 && (
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => setFilters({})}
                      >
                        Clear filters
                      </Button>
                    )}
                  </section>
                )}

                {preview && preview.columns.length > 0 && (
                  <section className="space-y-2">
                    <div className="flex items-center justify-between">
                      <SectionLabel icon={<IconColumns className="h-3.5 w-3.5" />}>
                        Columns
                      </SectionLabel>
                      <div className="flex gap-1">
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[11px] px-1.5"
                          onClick={() =>
                            setSelectedColumns(preview.columns.map((c) => c.key))
                          }
                        >
                          All
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[11px] px-1.5"
                          onClick={() => setSelectedColumns([])}
                        >
                          None
                        </Button>
                      </div>
                    </div>

                    <div className="rounded-md border divide-y max-h-72 overflow-auto">
                      {preview.columns.map((column) => (
                        <label
                          key={column.key}
                          className="flex items-start gap-2.5 px-3 py-2 cursor-pointer hover:bg-muted/40"
                        >
                          <Checkbox
                            checked={selectedColumns.includes(column.key)}
                            onCheckedChange={() => toggleColumn(column.key)}
                            className="mt-0.5"
                          />
                          <span className="min-w-0">
                            <span className="block text-xs truncate">{column.label}</span>
                            <span className="block text-[10px] text-muted-foreground font-mono truncate">
                              {column.key}
                            </span>
                          </span>
                        </label>
                      ))}
                    </div>
                    <p className="text-[11px] text-muted-foreground">
                      {selectedColumns.length} of {preview.columns.length} selected
                    </p>
                  </section>
                )}
              </div>
            </ScrollArea>

            {/* ── Right: preview and output ───────────────────────────────── */}
            <div className="flex-1 min-w-0 flex flex-col">
              <div className="px-4 py-3 border-b flex items-center justify-between gap-3 shrink-0">
                <div className="flex items-center gap-2 text-sm">
                  <IconTable className="h-4 w-4 text-muted-foreground" />
                  <span className="font-medium">Preview</span>
                  {previewing ? (
                    <IconLoader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                  ) : preview ? (
                    <Badge variant="secondary" className="text-[10px]">
                      {preview.totalRows.toLocaleString()} row
                      {preview.totalRows === 1 ? "" : "s"}
                    </Badge>
                  ) : null}
                </div>
                {preview && preview.truncated && (
                  <span className="text-[11px] text-muted-foreground">
                    Showing the first {preview.rows.length}
                  </span>
                )}
              </div>

              <div className="flex-1 min-h-0 overflow-hidden">
                {previewError ? (
                  <div className="h-full flex items-center justify-center px-6">
                    <p className="text-sm text-destructive">{previewError}</p>
                  </div>
                ) : !preview || visibleColumns.length === 0 ? (
                  <div className="h-full flex items-center justify-center px-6">
                    <p className="text-sm text-muted-foreground text-center">
                      {preview && preview.totalRows === 0
                        ? "No records match these filters."
                        : "Select at least one column to preview."}
                    </p>
                  </div>
                ) : (
                  <ScrollArea className="h-full">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/50 sticky top-0">
                        <tr>
                          {visibleColumns.map((c) => (
                            <th
                              key={c.key}
                              className="px-3 py-2 text-left font-medium whitespace-nowrap border-b"
                            >
                              {c.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {preview.rows.map((row, i) => (
                          <tr key={i} className="border-b last:border-0">
                            {visibleColumns.map((c) => (
                              <td
                                key={c.key}
                                className="px-3 py-1.5 whitespace-nowrap text-muted-foreground max-w-[260px] truncate"
                              >
                                {formatCell(row[c.key])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <ScrollBar orientation="horizontal" />
                  </ScrollArea>
                )}
              </div>

              <Separator />

              <div className="p-4 space-y-3 shrink-0">
                <div className="grid grid-cols-1 sm:grid-cols-[1fr_140px] gap-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="dsName" className="text-xs">
                      Dataset name
                    </Label>
                    <Input
                      id="dsName"
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      className="h-9"
                      placeholder="e.g. Q1 malaria sample results"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label className="text-xs">Format</Label>
                    <Select
                      value={format}
                      onValueChange={(v) => setFormat(v as DatasetFormat)}
                    >
                      <SelectTrigger className="h-9">
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="csv">CSV</SelectItem>
                        <SelectItem value="xlsx">Excel (.xlsx)</SelectItem>
                        <SelectItem value="json">JSON</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                </div>

                <Textarea
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="What is this extract for? (optional)"
                  rows={2}
                  className="text-sm resize-none"
                />

                {error && (
                  <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-2.5">
                    <IconAlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                    <p className="text-xs text-destructive">{error}</p>
                  </div>
                )}
              </div>

              <DialogFooter className="px-4 pb-4 shrink-0 sm:justify-between">
                <span className="text-[11px] text-muted-foreground self-center">
                  {preview
                    ? `${preview.totalRows.toLocaleString()} rows × ${visibleColumns.length} columns`
                    : ""}
                </span>
                <Button
                  onClick={() => void handleGenerate()}
                  disabled={generating || !preview || preview.totalRows === 0}
                >
                  {generating && <IconLoader2 className="h-4 w-4 mr-2 animate-spin" />}
                  Generate dataset
                </Button>
              </DialogFooter>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SectionLabel({
  icon,
  children,
}: {
  icon?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
      {icon}
      {children}
    </div>
  );
}

function FilterControl({
  filter,
  filters,
  projects,
  workflows,
  sampleFolders,
  onChange,
}: {
  filter: DatasetSourceDescriptor["filters"][number];
  filters: DatasetFilters;
  projects: Option[];
  workflows: Option[];
  sampleFolders: FolderOption[];
  onChange: (key: string, value: unknown) => void;
}) {
  if (filter.type === "date-range") {
    return (
      <div className="space-y-1.5">
        <Label className="text-xs">{filter.label}</Label>
        <div className="grid grid-cols-2 gap-2">
          <Input
            type="date"
            value={(filters.from as string) ?? ""}
            onChange={(e) => onChange("from", e.target.value)}
            className="h-8 text-xs"
          />
          <Input
            type="date"
            value={(filters.to as string) ?? ""}
            onChange={(e) => onChange("to", e.target.value)}
            className="h-8 text-xs"
          />
        </div>
        {filter.description && (
          <p className="text-[11px] text-muted-foreground">{filter.description}</p>
        )}
      </div>
    );
  }

  if (filter.type === "boolean") {
    return (
      <label className="flex items-center gap-2.5 cursor-pointer">
        <Checkbox
          checked={!!filters[filter.key]}
          onCheckedChange={(v) => onChange(filter.key, v === true)}
        />
        <span className="text-xs">{filter.label}</span>
      </label>
    );
  }

  const chosenProject = (filters.projectId as string | undefined) ?? "";

  // Only the folders in the chosen research. Two studies may both have a
  // "Blood" folder and they are not the same folder, so offering them
  // unqualified would be a guess.
  const foldersHere = chosenProject
    ? sampleFolders.filter((f) => f.projectId === chosenProject)
    : [];

  if (filter.type === "sample-folder") {
    const value = (filters.folderId as string) ?? "";
    const disabled = !chosenProject || foldersHere.length === 0;

    return (
      <div className="space-y-1.5">
        <Label className="text-xs">{filter.label}</Label>
        <Select
          value={value || "__all__"}
          onValueChange={(v) => onChange("folderId", v === "__all__" ? "" : v)}
          disabled={disabled}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder="Any folder" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">Any folder</SelectItem>
            {foldersHere.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <p className="text-[11px] text-muted-foreground">
          {!chosenProject
            ? "Choose a research above to filter by one of its sample folders."
            : foldersHere.length === 0
              ? "This research has no sample folders yet."
              : (filter.description ?? "Restrict to samples filed in one folder.")}
        </p>
      </div>
    );
  }

  const options: Option[] =
    filter.type === "project"
      ? projects
      : filter.type === "workflow"
        ? workflows
        : (filter.options ?? []);

  if (filter.type === "project" || filter.type === "workflow" || filter.type === "select") {
    const key = filter.type === "project" ? "projectId" : filter.type === "workflow" ? "workflowId" : filter.key;
    const value = (filters[key] as string) ?? "";

    return (
      <div className="space-y-1.5">
        <Label className="text-xs">{filter.label}</Label>
        <Select
          value={value || "__all__"}
          onValueChange={(v) => onChange(key, v === "__all__" ? "" : v)}
        >
          <SelectTrigger className="h-8 text-xs">
            <SelectValue placeholder={`Any ${filter.label.toLowerCase()}`} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">Any</SelectItem>
            {options.map((o) => (
              <SelectItem key={o.value} value={o.value}>
                {o.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    );
  }

  return (
    <div className="space-y-1.5">
      <Label className="text-xs">{filter.label}</Label>
      <Input
        value={(filters[filter.key] as string) ?? ""}
        onChange={(e) => onChange(filter.key, e.target.value)}
        className="h-8 text-xs"
        placeholder={filter.description}
      />
    </div>
  );
}

function formatCell(value: unknown): string {
  if (value === null || value === undefined || value === "") return "—";
  if (typeof value === "boolean") return value ? "Yes" : "No";
  const text = String(value);
  // ISO timestamps are unreadable in a dense table; show the date and time only.
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(text)) return text.slice(0, 16).replace("T", " ");
  return text;
}
