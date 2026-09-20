"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  IconSearch,
  IconPlus,
  IconDots,
  IconTrash,
  IconExternalLink,
  IconUpload,
  IconFlask,
  IconUser,
  IconDownload,
  IconSettings,
  IconDatabase,
  IconFolderOff,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { DataTable } from "@/components/ui/data-table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ColumnDef } from "@tanstack/react-table";
import { format } from "date-fns";
import Link from "next/link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "sonner";
import { deleteSampleAction } from "@/src/lib/actions/samples";
import { moveSamplesToFolderAction } from "@/src/lib/actions/sample-folders";
import {
  SampleFolderRail,
  type FolderSelection,
  type SampleFolderSummary,
} from "./sample-folder-rail";
import { SampleStageBadge } from "./sample-stage-badge";
import { CreateSampleDialog } from "./create-sample-dialog";
import { SampleImportDialog } from "./sample-import-dialog";
import type { Sample, SampleStage, Workflow, User, StageDefinition } from "@/src/types";

type OrgMember = { user: User };

type SampleWithRelations = Sample & {
  workflow: Workflow;
  creator: User | null;
  assignee: User | null;
  stages: SampleStage[];
  folder?: { id: string; name: string; color: string } | null;
};

function HeaderActions({
  projectId,
  workflows,
  orgSlug,
  orgMembers,
  folders,
  activeFolderId,
}: {
  projectId: string;
  workflows: Workflow[];
  orgSlug: string;
  orgMembers: OrgMember[];
  folders: SampleFolderSummary[];
  activeFolderId: string | null;
}) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  const container = document.getElementById("header-actions");
  if (!container) return null;

  return createPortal(
    <div className="flex items-center gap-2">
      <Link href={`/${orgSlug}/settings/workflows`}>
        <Button variant="ghost" size="sm" className="h-9 gap-2 text-muted-foreground">
          <IconSettings className="h-4 w-4" />
          Workflows
        </Button>
      </Link>
      <SampleImportDialog projectId={projectId} workflows={workflows} orgSlug={orgSlug}>
        <Button variant="outline" size="sm" className="h-9 gap-2">
          <IconUpload className="h-4 w-4" />
          Import
        </Button>
      </SampleImportDialog>
      {/* The folder currently being viewed is passed through as the default, so
          registering a sample while looking at "Blood" files it in Blood rather
          than making the person choose the same thing again. */}
      <CreateSampleDialog
        projectId={projectId}
        workflows={workflows}
        orgSlug={orgSlug}
        orgMembers={orgMembers}
        folders={folders}
        defaultFolderId={activeFolderId}
      >
        <Button size="sm" className="h-9 gap-2">
          <IconPlus className="h-4 w-4" />
          New Sample
        </Button>
      </CreateSampleDialog>
    </div>,
    container,
  );
}

export function SampleListView({
  samples: initialSamples,
  workflows,
  projectId,
  projectName,
  orgSlug,
  orgMembers = [],
  organizationId,
  folders = [],
  unfiledCount = 0,
  canManageFolders = true,
}: {
  samples: SampleWithRelations[];
  workflows: Workflow[];
  projectId: string;
  projectName: string;
  orgSlug: string;
  orgMembers?: OrgMember[];
  organizationId: string;
  folders?: SampleFolderSummary[];
  unfiledCount?: number;
  canManageFolders?: boolean;
}) {
  const [samples, setSamples] = React.useState(initialSamples);
  const [searchTerm, setSearchTerm] = React.useState("");

  React.useEffect(() => {
    setSamples(initialSamples);
  }, [initialSamples]);
  const [stageFilter, setStageFilter] = React.useState<string>("all");
  const [folderFilter, setFolderFilter] = React.useState<FolderSelection>("all");
  const [movingId, setMovingId] = React.useState<string | null>(null);

  const handleExportCSV = () => {
    const rows = filteredSamples.map((s) => {
      const stageData = s.stages.reduce<Record<string, string>>((acc, stage) => {
        const def = (s.workflow.stages as StageDefinition[]).find((d) => d.key === stage.stageKey);
        acc[`stage_${def?.name ?? stage.stageKey}_status`] = stage.status;
        return acc;
      }, {});
      return {
        id: s.externalId,
        workflow: s.workflow.name,
        status: s.status,
        current_stage: getStageName(s),
        assigned_to: s.assignee?.name ?? "",
        created_at: s.createdAt.toString(),
        ...stageData,
      };
    });

    if (rows.length === 0) return;
    const headers = Array.from(new Set(rows.flatMap((r) => Object.keys(r))));
    const csv = [
      headers.join(","),
      ...rows.map((r) =>
        headers.map((h) => JSON.stringify((r as Record<string, string>)[h] ?? "")).join(",")
      ),
    ].join("\n");

    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${projectName.replace(/\s+/g, "_")}_samples.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  // Get all unique stage names from workflows
  const allStages = React.useMemo(() => {
    const stageMap = new Map<string, string>();
    for (const w of workflows) {
      for (const s of (w.stages as StageDefinition[])) {
        stageMap.set(s.key, s.name);
      }
    }
    return stageMap;
  }, [workflows]);

  const filteredSamples = React.useMemo(() => {
    let result = samples;
    if (searchTerm) {
      const lower = searchTerm.toLowerCase();
      result = result.filter((s) =>
        s.externalId.toLowerCase().includes(lower),
      );
    }
    if (stageFilter !== "all") {
      result = result.filter((s) => s.currentStage === stageFilter);
    }
    // Filtered here rather than re-fetched, so switching folders is instant and
    // does not discard the search term or stage the person already set.
    if (folderFilter === "unfiled") {
      result = result.filter((s) => !s.folderId);
    } else if (folderFilter !== "all") {
      result = result.filter((s) => s.folderId === folderFilter);
    }
    return result;
  }, [samples, searchTerm, stageFilter, folderFilter]);

  const handleMoveToFolder = async (sampleId: string, folderId: string | null) => {
    setMovingId(sampleId);
    try {
      const res = await moveSamplesToFolderAction(orgSlug, projectId, [sampleId], folderId);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      const target = folders.find((f) => f.id === folderId) ?? null;
      // Updated in place rather than reloaded: the person is mid-triage, and a
      // refresh would throw away their search and folder selection.
      setSamples((prev) =>
        prev.map((s) =>
          s.id === sampleId
            ? {
                ...s,
                folderId,
                folder: target
                  ? { id: target.id, name: target.name, color: target.color }
                  : null,
              }
            : s,
        ),
      );
      toast.success(target ? `Filed in ${target.name}.` : "Unfiled.");
    } finally {
      setMovingId(null);
    }
  };

  const handleDelete = async (sampleId: string) => {
    const result = await deleteSampleAction(sampleId, orgSlug);
    if (result.success) {
      setSamples(samples.filter((s) => s.id !== sampleId));
      toast.success("Sample deleted");
    } else {
      toast.error("Failed to delete sample");
    }
  };

  const getStageName = (sample: SampleWithRelations) => {
    const stages = sample.workflow.stages as StageDefinition[];
    return stages.find((s) => s.key === sample.currentStage)?.name || sample.currentStage;
  };

  const columns: ColumnDef<SampleWithRelations>[] = [
    {
      accessorKey: "externalId",
      header: "Sample ID",
      cell: ({ row }) => (
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-md bg-muted text-muted-foreground">
            <IconFlask className="h-4 w-4" />
          </div>
          <span className="font-medium font-mono">{row.original.externalId}</span>
        </div>
      ),
    },
    {
      id: "currentStage",
      header: "Current Stage",
      cell: ({ row }) => (
        <SampleStageBadge
          stageName={getStageName(row.original)}
          status={row.original.status}
        />
      ),
    },
    {
      id: "folder",
      header: "Folder",
      cell: ({ row }) => {
        const folder = row.original.folder;
        return folder ? (
          <div className="flex items-center gap-1.5 text-sm">
            <span
              className="h-2.5 w-2.5 rounded-full shrink-0"
              style={{ backgroundColor: folder.color }}
            />
            <span>{folder.name}</span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">Unfiled</span>
        );
      },
    },
    {
      id: "assignedTo",
      header: "Assigned To",
      cell: ({ row }) => {
        const assignee = row.original.assignee;
        return assignee ? (
          <div className="flex items-center gap-1.5 text-sm">
            <IconUser className="h-3.5 w-3.5 text-muted-foreground" />
            <span>{assignee.name}</span>
          </div>
        ) : (
          <span className="text-xs text-muted-foreground">—</span>
        );
      },
    },
    {
      accessorKey: "updatedAt",
      header: "Last Updated",
      cell: ({ row }) => (
        <span className="text-muted-foreground text-xs">
          {format(new Date(row.original.updatedAt), "PPp")}
        </span>
      ),
    },
    {
      id: "actions",
      cell: ({ row }) => (
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
            <Link href={`/${orgSlug}/samples/${row.original.id}`}>
              <IconExternalLink className="h-4 w-4" />
            </Link>
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <IconDots className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem asChild>
                <Link href={`/${orgSlug}/samples/${row.original.id}`}>
                  View Details
                </Link>
              </DropdownMenuItem>

              {canManageFolders && folders.length > 0 && (
                <>
                  <DropdownMenuSeparator />
                  <DropdownMenuLabel className="text-xs font-normal text-muted-foreground">
                    File in folder
                  </DropdownMenuLabel>
                  {folders.map((f) => (
                    <DropdownMenuItem
                      key={f.id}
                      disabled={movingId === row.original.id || row.original.folderId === f.id}
                      onClick={() => handleMoveToFolder(row.original.id, f.id)}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full mr-2 shrink-0"
                        style={{ backgroundColor: f.color }}
                      />
                      {f.name}
                    </DropdownMenuItem>
                  ))}
                  {row.original.folderId && (
                    <DropdownMenuItem
                      disabled={movingId === row.original.id}
                      onClick={() => handleMoveToFolder(row.original.id, null)}
                    >
                      <IconFolderOff className="h-4 w-4 mr-2" />
                      Remove from folder
                    </DropdownMenuItem>
                  )}
                </>
              )}

              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive"
                onClick={() => handleDelete(row.original.id)}
              >
                <IconTrash className="h-4 w-4 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      ),
    },
  ];

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <HeaderActions
        projectId={projectId}
        workflows={workflows}
        orgSlug={orgSlug}
        orgMembers={orgMembers}
        folders={folders}
        activeFolderId={
          folderFilter === "all" || folderFilter === "unfiled" ? null : folderFilter
        }
      />

      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">Samples</h1>
        <p className="text-sm text-muted-foreground">
          Track samples through the {projectName} pipeline.
        </p>
      </div>

      {/* What kind of specimen — asked before "which stage", because it is the
          coarser cut and the one that decides whose work a sample even is. */}
      <SampleFolderRail
        orgSlug={orgSlug}
        researchId={projectId}
        folders={folders}
        unfiledCount={unfiledCount}
        totalCount={samples.length}
        selected={folderFilter}
        onSelect={setFolderFilter}
        canManage={canManageFolders}
      />

      {/* Stage summary cards */}
      <div className="flex flex-wrap gap-2">
        <Button
          variant={stageFilter === "all" ? "default" : "outline"}
          size="sm"
          onClick={() => setStageFilter("all")}
        >
          All ({samples.length})
        </Button>
        {Array.from(allStages.entries()).map(([key, name]) => {
          const count = samples.filter((s) => s.currentStage === key).length;
          return (
            <Button
              key={key}
              variant={stageFilter === key ? "default" : "outline"}
              size="sm"
              onClick={() => setStageFilter(key)}
            >
              {name} ({count})
            </Button>
          );
        })}
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="relative w-full sm:w-64">
          <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search by sample ID..."
            className="pl-9 h-9"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
          />
        </div>
        <Button variant="outline" size="sm" className="h-9 gap-2 shrink-0" onClick={handleExportCSV}>
          <IconDownload className="h-4 w-4" />
          Export CSV
        </Button>
      </div>

      {samples.length === 0 ? (
        <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed border-[var(--border)] py-16 text-center">
          <div className="rounded-full bg-[var(--surface-2)] p-4">
            <IconFlask className="h-8 w-8 text-muted-foreground" />
          </div>
          <div>
            <p className="text-sm font-medium">No samples yet</p>
            <p className="text-xs text-muted-foreground mt-1 max-w-xs">
              Add your first sample to start tracking it through the pipeline.
            </p>
          </div>
        </div>
      ) : (
        <Tabs defaultValue="all" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="all">All</TabsTrigger>
            <TabsTrigger value="in_progress">In Progress</TabsTrigger>
            <TabsTrigger value="completed">Completed</TabsTrigger>
            <TabsTrigger value="on_hold">On Hold</TabsTrigger>
            <TabsTrigger value="rejected">Rejected</TabsTrigger>
          </TabsList>
          <TabsContent value="all">
            {filteredSamples.length === 0 && searchTerm ? (
              <p className="text-sm text-muted-foreground text-center py-8">No samples match &ldquo;{searchTerm}&rdquo;</p>
            ) : (
              <DataTable columns={columns} data={filteredSamples} />
            )}
          </TabsContent>
          <TabsContent value="in_progress">
            <DataTable columns={columns} data={filteredSamples.filter((s) => s.status === "IN_PROGRESS")} />
          </TabsContent>
          <TabsContent value="completed">
            <DataTable columns={columns} data={filteredSamples.filter((s) => s.status === "COMPLETED")} />
          </TabsContent>
          <TabsContent value="on_hold">
            <DataTable columns={columns} data={filteredSamples.filter((s) => s.status === "ON_HOLD")} />
          </TabsContent>
          <TabsContent value="rejected">
            <DataTable columns={columns} data={filteredSamples.filter((s) => s.status === "REJECTED")} />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
