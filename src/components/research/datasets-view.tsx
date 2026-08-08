"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { useRouter } from "next/navigation";
import {
  IconSearch,
  IconDatabase,
  IconDots,
  IconTrash,
  IconDownload,
  IconUpload,
  IconFile,
  IconFileSpreadsheet,
  IconBraces,
  IconSparkles,
  IconTable,
} from "@tabler/icons-react";
import { DatasetBuilder } from "@/src/components/research/dataset-builder";
import { DatasetViewer } from "@/src/components/research/dataset-viewer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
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
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { format } from "date-fns";
import { createDataSetAction, deleteDataSetAction, logDataSetDownloadAction } from "@/src/lib/actions/datasets";
import type { Project, User } from "@/src/types";

type DataSetItem = {
  id: string;
  name: string;
  description: string | null;
  fileName: string;
  originalName: string;
  mimeType: string;
  size: number;
  storagePath: string;
  category: string | null;
  tags: string[] | null;
  projectId: string | null;
  organizationId: string;
  uploadedBy: string;
  createdAt: Date;
  updatedAt: Date;
  uploader: User;
  project: Project | null;
};

function fileIcon(mimeType: string) {
  if (mimeType.includes("spreadsheet") || mimeType.includes("excel") || mimeType.includes("csv"))
    return <IconFileSpreadsheet className="h-5 w-5" />;
  if (mimeType.includes("json"))
    return <IconBraces className="h-5 w-5" />;
  return <IconFile className="h-5 w-5" />;
}

function fileTypeBadge(mimeType: string, originalName: string) {
  const ext = originalName.split(".").pop()?.toUpperCase() ?? "FILE";
  return ext;
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function UploadDialog({
  organizationId,
  projects,
  orgSlug,
  onUploaded,
}: {
  organizationId: string;
  projects: Project[];
  orgSlug: string;
  onUploaded: (d: DataSetItem) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [projectId, setProjectId] = React.useState("none");
  const [file, setFile] = React.useState<File | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [dragOver, setDragOver] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const ACCEPTED = ".csv,.xlsx,.xls,.json,.tsv,.pdf";

  const handleFile = (f: File) => {
    setFile(f);
    if (!name) setName(f.name.replace(/\.[^/.]+$/, ""));
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragOver(false);
    const f = e.dataTransfer.files[0];
    if (f) handleFile(f);
  };

  const handleSubmit = async () => {
    if (!file || !name.trim()) {
      toast.error("File and name are required");
      return;
    }
    setLoading(true);
    // In production this would upload to storage; we simulate the path
    const storagePath = `datasets/${organizationId}/${crypto.randomUUID()}/${file.name}`;
    const result = await createDataSetAction({
      name,
      description: description || undefined,
      fileName: file.name,
      originalName: file.name,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      storagePath,
      category: category || undefined,
      projectId: projectId === "none" ? undefined : projectId,
      organizationId,
      orgSlug,
    });
    setLoading(false);
    if (result.success && result.data) {
      const proj = projects.find((p) => p.id === (projectId === "none" ? undefined : projectId)) ?? null;
      // We don't have full user object here; page will refetch on revalidate
      toast.success("Dataset uploaded");
      setOpen(false);
      setName(""); setDescription(""); setCategory(""); setProjectId("none"); setFile(null);
    } else {
      toast.error(result.error ?? "Upload failed");
    }
  };

  return (
    <>
      <Button size="sm" onClick={() => setOpen(true)}>
        <IconUpload className="h-4 w-4 mr-1" />
        Upload Dataset
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Upload Dataset</DialogTitle>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div
              className={`border-2 border-dashed rounded-lg p-6 text-center cursor-pointer transition-colors ${dragOver ? "border-primary bg-primary/5" : "border-muted-foreground/30 hover:border-muted-foreground/60"}`}
              onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
              onDragLeave={() => setDragOver(false)}
              onDrop={handleDrop}
              onClick={() => inputRef.current?.click()}
            >
              <input
                ref={inputRef}
                type="file"
                accept={ACCEPTED}
                className="hidden"
                onChange={(e) => { const f = e.target.files?.[0]; if (f) handleFile(f); }}
              />
              <IconDatabase className="h-8 w-8 mx-auto mb-2 text-muted-foreground" />
              {file ? (
                <p className="text-sm font-medium">{file.name} <span className="text-muted-foreground">({formatSize(file.size)})</span></p>
              ) : (
                <>
                  <p className="text-sm font-medium">Drag & drop or click to upload</p>
                  <p className="text-xs text-muted-foreground mt-1">CSV, Excel, JSON, TSV, PDF — up to 1 GB</p>
                </>
              )}
            </div>
            <div className="space-y-1">
              <Label>Name</Label>
              <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="Dataset name" />
            </div>
            <div className="space-y-1">
              <Label>Description</Label>
              <Input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Optional description" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label>Category</Label>
                <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. Raw Data" />
              </div>
              <div className="space-y-1">
                <Label>Project</Label>
                <Select value={projectId} onValueChange={setProjectId}>
                  <SelectTrigger><SelectValue placeholder="None" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None</SelectItem>
                    {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
            <Button onClick={handleSubmit} disabled={loading || !file}>
              {loading ? "Uploading..." : "Upload"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

function HeaderActions(
  props: {
    organizationId: string;
    projects: Project[];
    orgSlug: string;
    onUploaded: (d: DataSetItem) => void;
  } & { onGenerate: () => void },
) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const container = document.getElementById("header-actions");
  if (!container) return null;

  const { onGenerate, ...uploadProps } = props;

  return createPortal(
    <div className="flex items-center gap-2">
      {/* Generation is the primary action: Archon holds the data, so building
          an extract from it should be easier than finding a file to upload. */}
      <Button size="sm" className="h-9 gap-2" onClick={onGenerate}>
        <IconSparkles className="h-4 w-4" />
        Generate dataset
      </Button>
      <UploadDialog {...uploadProps} />
    </div>,
    container,
  );
}

export function DatasetsView({
  datasets: initialDatasets,
  projects,
  organizationId,
  orgSlug,
}: {
  datasets: DataSetItem[];
  projects: Project[];
  organizationId: string;
  orgSlug: string;
}) {
  const [datasets, setDatasets] = React.useState(initialDatasets);
  const [search, setSearch] = React.useState("");
  const [projectFilter, setProjectFilter] = React.useState("all");
  const [typeFilter, setTypeFilter] = React.useState("all");
  const [deleteId, setDeleteId] = React.useState<string | null>(null);
  const [builderOpen, setBuilderOpen] = React.useState(false);
  const [viewingId, setViewingId] = React.useState<string | null>(null);
  const router = useRouter();

  const fileTypes = React.useMemo(() => {
    const types = new Set<string>();
    datasets.forEach((d) => types.add(d.originalName.split(".").pop()?.toUpperCase() ?? "FILE"));
    return Array.from(types);
  }, [datasets]);

  const filtered = React.useMemo(() => {
    let result = datasets;
    if (search) {
      const lower = search.toLowerCase();
      result = result.filter((d) => d.name.toLowerCase().includes(lower));
    }
    if (projectFilter !== "all") result = result.filter((d) => d.projectId === projectFilter);
    if (typeFilter !== "all") result = result.filter((d) => (d.originalName.split(".").pop()?.toUpperCase()) === typeFilter);
    return result;
  }, [datasets, search, projectFilter, typeFilter]);

  const handleDelete = async () => {
    if (!deleteId) return;
    const result = await deleteDataSetAction(deleteId, orgSlug);
    if (result.success) {
      setDatasets((prev) => prev.filter((d) => d.id !== deleteId));
      toast.success("Dataset deleted");
    } else {
      toast.error(result.error ?? "Failed to delete");
    }
    setDeleteId(null);
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <HeaderActions
        organizationId={organizationId}
        projects={projects}
        orgSlug={orgSlug}
        onUploaded={(d) => setDatasets((prev) => [d, ...prev])}
        onGenerate={() => setBuilderOpen(true)}
      />

      <DatasetBuilder
        open={builderOpen}
        onOpenChange={setBuilderOpen}
        orgSlug={orgSlug}
        // The new row comes from the server so its generated metadata — row
        // count, provenance — is the stored truth rather than a local guess.
        onGenerated={() => router.refresh()}
      />

      <DatasetViewer
        datasetId={viewingId}
        orgSlug={orgSlug}
        open={!!viewingId}
        onOpenChange={(o) => !o && setViewingId(null)}
      />

      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Data Sets</h1>
        <p className="text-sm text-muted-foreground">
          Extracts built from your samples, notebooks, quality records and audit trail —
          filtered to what you need, openable here and downloadable as CSV, Excel or JSON.
        </p>
      </div>

      <div className="flex flex-col sm:flex-row gap-3">
        <div className="relative w-full sm:w-64">
          <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input placeholder="Search datasets..." className="pl-9 h-9" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="flex flex-wrap gap-2">
          <Select value={projectFilter} onValueChange={setProjectFilter}>
            <SelectTrigger className="h-9 w-36"><SelectValue placeholder="All projects" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Projects</SelectItem>
              {projects.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
            </SelectContent>
          </Select>
          <Select value={typeFilter} onValueChange={setTypeFilter}>
            <SelectTrigger className="h-9 w-28"><SelectValue placeholder="All types" /></SelectTrigger>
            <SelectContent>
              <SelectItem value="all">All Types</SelectItem>
              {fileTypes.map((t) => <SelectItem key={t} value={t}>{t}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="text-center py-16">
          {datasets.length === 0 ? (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                No datasets yet. Build one from the records already in Archon.
              </p>
              <Button onClick={() => setBuilderOpen(true)} className="gap-2">
                <IconSparkles className="h-4 w-4" />
                Generate your first dataset
              </Button>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">No datasets match your filters.</p>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filtered.map((d) => (
            <Card key={d.id} className="shadow-none border-muted/60 hover:bg-muted/30 transition-colors">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-start gap-3">
                    <div className="p-2 rounded-md bg-muted text-muted-foreground">
                      {fileIcon(d.mimeType)}
                    </div>
                    <div className="space-y-1">
                      <CardTitle className="text-sm">
                        <button
                          type="button"
                          onClick={() => setViewingId(d.id)}
                          className="text-left hover:underline underline-offset-2"
                        >
                          {d.name}
                        </button>
                      </CardTitle>
                      <CardDescription className="text-xs">{d.description}</CardDescription>
                    </div>
                  </div>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-8 w-8">
                        <IconDots className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => setViewingId(d.id)}>
                        <IconTable className="h-4 w-4 mr-2" />
                        Open
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <a
                          href={`/api/files/${d.storagePath}`}
                          download={d.originalName}
                          onClick={() => void logDataSetDownloadAction(d.id)}
                        >
                          <IconDownload className="h-4 w-4 mr-2" />
                          Download
                        </a>
                      </DropdownMenuItem>
                      <DropdownMenuSeparator />
                      <DropdownMenuItem className="text-destructive" onClick={() => setDeleteId(d.id)}>
                        <IconTrash className="h-4 w-4 mr-2" />
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </CardHeader>
              <CardContent>
                <div className="flex items-center justify-between flex-wrap gap-2">
                  <div className="flex gap-1.5 flex-wrap">
                    <Badge variant="secondary" className="text-xs">
                      {fileTypeBadge(d.mimeType, d.originalName)}
                    </Badge>
                    <Badge variant="outline" className="text-xs">{formatSize(d.size)}</Badge>
                    {d.project && <Badge variant="outline" className="text-xs">{d.project.name}</Badge>}
                  </div>
                  <span className="text-[10px] text-muted-foreground">{format(new Date(d.createdAt), "PP")}</span>
                </div>
                <p className="text-[11px] text-muted-foreground mt-2">by {d.uploader?.name}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <AlertDialog open={!!deleteId} onOpenChange={(o) => !o && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Dataset?</AlertDialogTitle>
            <AlertDialogDescription>This dataset record will be permanently deleted. This action cannot be undone.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete}>Delete</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
