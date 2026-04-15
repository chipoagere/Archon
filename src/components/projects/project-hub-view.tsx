"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  IconFolder,
  IconFileText,
  IconPlus,
  IconSearch,
  IconDots,
  IconTrash,
  IconExternalLink,
  IconFlask,
  IconUpload,
  IconUser,
  IconPackage,
  IconTool,
  IconClock,
  IconRefresh,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
  CardFooter,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "@/components/ui/data-table";
import { Progress } from "@/components/ui/progress";
import { ColumnDef } from "@tanstack/react-table";
import {
  Project,
  Notebook,
  User,
  Sample,
  SampleStage,
  Workflow,
  StageDefinition,
} from "@/src/types";
import { format } from "date-fns";
import Link from "next/link";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { createNotebookAction, deleteNotebookAction } from "@/src/lib/actions/notebooks";
import { deleteSampleAction } from "@/src/lib/actions/samples";
import { toast } from "sonner";
import { CreateSampleDialog } from "@/src/components/samples/create-sample-dialog";
import { SampleImportDialog } from "@/src/components/samples/sample-import-dialog";
import { SampleStageBadge } from "@/src/components/samples/sample-stage-badge";
import { GitHubRepoPanel } from "./github-repo-panel";
import { LogStockUsageDialog } from "./log-stock-usage-dialog";
import { AssignEquipmentDialog } from "./assign-equipment-dialog";
import { cn } from "@/src/lib/utils";
import type { GitHubRepoData } from "@/src/lib/actions/integrations";
import { getProjectResourcesAction } from "@/src/lib/actions/project-inventory";
import type { StockItem, Equipment } from "@/src/types";

type ProjectWithCreator = Project & { creator: User | null };
type OrgMember = { user: User };

type SampleWithRelations = Sample & {
  workflow: Workflow;
  creator: User | null;
  assignee: User | null;
  stages: SampleStage[];
};

type StockUsageRecord = {
  id: string;
  projectId: string;
  stockItemId: string;
  quantityUsed: number;
  notes: string | null;
  usedBy: string | null;
  usedAt: Date;
  createdAt: Date;
  stockItem: StockItem;
  user: User | null;
};

type EquipmentUsageRecord = {
  id: string;
  projectId: string;
  equipmentId: string;
  notes: string | null;
  assignedBy: string | null;
  startedAt: Date;
  endedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  equipment: Equipment;
  assigner: User | null;
};

// ------- Header portals (tab-aware) -------

function NotebooksHeaderActions({
  onNewEntry,
  onNewFolder,
}: {
  onNewEntry: () => void;
  onNewFolder: () => void;
}) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const container = document.getElementById("header-actions");
  if (!container) return null;

  return createPortal(
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" className="h-9 gap-2" onClick={onNewFolder}>
        <IconFolder className="h-4 w-4" />
        New Folder
      </Button>
      <Button size="sm" className="h-9 gap-2" onClick={onNewEntry}>
        <IconPlus className="h-4 w-4" />
        New Entry
      </Button>
    </div>,
    container,
  );
}

function SamplesHeaderActions({
  projectId,
  workflows,
  orgSlug,
  orgMembers,
}: {
  projectId: string;
  workflows: Workflow[];
  orgSlug: string;
  orgMembers: OrgMember[];
}) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const container = document.getElementById("header-actions");
  if (!container) return null;

  return createPortal(
    <div className="flex items-center gap-2">
      <SampleImportDialog projectId={projectId} workflows={workflows} orgSlug={orgSlug}>
        <Button variant="outline" size="sm" className="h-9 gap-2">
          <IconUpload className="h-4 w-4" />
          Import CSV
        </Button>
      </SampleImportDialog>
      <CreateSampleDialog
        projectId={projectId}
        workflows={workflows}
        orgSlug={orgSlug}
        orgMembers={orgMembers}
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

// ------- Stage summary cards -------

function StageSummaryCards({
  samples,
  orgSlug,
  projectId,
}: {
  samples: SampleWithRelations[];
  orgSlug: string;
  projectId: string;
}) {
  if (samples.length === 0) return null;

  const stageMap = new Map<string, { name: string; pending: number; inProgress: number; completed: number; skipped: number }>();
  for (const s of samples) {
    const stages = (s.workflow.stages as StageDefinition[]) || [];
    for (const stage of stages) {
      if (!stageMap.has(stage.key)) {
        stageMap.set(stage.key, { name: stage.name, pending: 0, inProgress: 0, completed: 0, skipped: 0 });
      }
    }
    // Count current stage status per sample
    const entry = stageMap.get(s.currentStage);
    if (entry) {
      if (s.status === "COMPLETED") entry.completed++;
      else if (s.status === "ON_HOLD") entry.pending++;
      else entry.inProgress++;
    }
  }

  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
      {Array.from(stageMap.entries()).map(([key, { name, pending, inProgress, completed }]) => {
        const total = pending + inProgress + completed;
        return (
          <Link key={key} href={`/${orgSlug}/samples?projectId=${projectId}`}>
            <Card className="shadow-none border-muted/60 hover:bg-muted/30 transition-colors cursor-pointer h-full">
              <CardContent className="p-4 flex flex-col gap-2">
                <p className="text-[10px] text-muted-foreground uppercase tracking-wider font-medium truncate">{name}</p>
                <p className="text-2xl font-bold">{total}</p>
                <div className="flex flex-wrap gap-1">
                  {inProgress > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-500/10 text-blue-500 font-medium">
                      {inProgress} active
                    </span>
                  )}
                  {completed > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-green-500/10 text-green-500 font-medium">
                      {completed} done
                    </span>
                  )}
                  {pending > 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-muted text-muted-foreground font-medium">
                      {pending} hold
                    </span>
                  )}
                </div>
              </CardContent>
            </Card>
          </Link>
        );
      })}
    </div>
  );
}

// ------- Main component -------

export function ProjectHubView({
  project,
  notebooks: initialNotebooks,
  samples: initialSamples = [],
  workflows = [],
  orgMembers = [],
  orgSlug,
  organizationId,
  githubData = null,
}: {
  project: ProjectWithCreator;
  notebooks: Notebook[];
  samples?: SampleWithRelations[];
  workflows?: Workflow[];
  orgMembers?: OrgMember[];
  orgSlug: string;
  organizationId?: string;
  githubData?: GitHubRepoData | null;
}) {
  const [notebooks, setNotebooks] = React.useState(initialNotebooks);
  const [samples, setSamples] = React.useState(initialSamples);
  const [searchTerm, setSearchTerm] = React.useState("");
  const [activeTab, setActiveTab] = React.useState("notebooks");

  // Resources tab state
  const [stockUsage, setStockUsage] = React.useState<StockUsageRecord[]>([]);
  const [equipmentUsage, setEquipmentUsage] = React.useState<EquipmentUsageRecord[]>([]);
  const [availableStock, setAvailableStock] = React.useState<StockItem[]>([]);
  const [availableEquipment, setAvailableEquipment] = React.useState<Equipment[]>([]);
  const [resourcesLoading, setResourcesLoading] = React.useState(false);
  const [resourcesLoaded, setResourcesLoaded] = React.useState(false);
  const [logStockOpen, setLogStockOpen] = React.useState(false);
  const [assignEquipmentOpen, setAssignEquipmentOpen] = React.useState(false);

  const loadResources = React.useCallback(async () => {
    if (!organizationId) return;
    setResourcesLoading(true);
    const res = await getProjectResourcesAction(project.id, organizationId);
    if (res.success && res.data) {
      setStockUsage(res.data.stock as StockUsageRecord[]);
      setEquipmentUsage(res.data.equipment as EquipmentUsageRecord[]);
      setAvailableStock(res.data.availableStock.filter((i) => i.status !== "DISCONTINUED" && i.quantity > 0));
      setAvailableEquipment(res.data.availableEquipment.filter((e) => e.status === "OPERATIONAL"));
    }
    setResourcesLoading(false);
    setResourcesLoaded(true);
  }, [project.id, organizationId]);

  React.useEffect(() => {
    if (activeTab === "resources" && !resourcesLoaded) {
      loadResources();
    }
  }, [activeTab, resourcesLoaded, loadResources]);

  const filteredItems = notebooks.filter((n) =>
    n.title.toLowerCase().includes(searchTerm.toLowerCase()),
  );

  const folders = filteredItems.filter((n) => n.type === "FOLDER");
  const entries = filteredItems.filter((n) => n.type === "ENTRY");

  const totalEntries = notebooks.filter((n) => n.type === "ENTRY").length;
  const finalizedEntries = notebooks.filter((n) => n.status === "FINALIZED").length;
  const draftEntries = notebooks.filter((n) => n.status === "DRAFT").length;

  const handleNewItem = async (type: "FOLDER" | "ENTRY") => {
    const result = await createNotebookAction({
      title: type === "FOLDER" ? "New Folder" : "Untitled Entry",
      type,
      projectId: project.id,
      orgSlug,
    });

    if (result.success && result.data) {
      setNotebooks([result.data as Notebook, ...notebooks]);
      toast.success(`${type === "FOLDER" ? "Folder" : "Entry"} created`);
    } else {
      toast.error("Failed to create item");
    }
  };

  const handleDeleteNotebook = async (id: string) => {
    const result = await deleteNotebookAction(id, orgSlug);
    if (result.success) {
      setNotebooks(notebooks.filter((n) => n.id !== id));
      toast.success("Deleted successfully");
    } else {
      toast.error("Failed to delete");
    }
  };

  const handleDeleteSample = async (sampleId: string) => {
    const result = await deleteSampleAction(sampleId, orgSlug);
    if (result.success) {
      setSamples(samples.filter((s) => s.id !== sampleId));
      toast.success("Sample deleted");
    } else {
      toast.error("Failed to delete sample");
    }
  };

  const notebookColumns: ColumnDef<Notebook>[] = [
    {
      accessorKey: "title",
      header: "Notebook Entry",
      cell: ({ row }) => (
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-md bg-muted text-muted-foreground">
            <IconFileText className="h-4 w-4" />
          </div>
          <span className="font-medium">{row.original.title}</span>
        </div>
      ),
    },
    {
      accessorKey: "status",
      header: "Status",
      cell: ({ row }) => {
        const status = row.original.status;
        return (
          <Badge variant={status === "FINALIZED" ? "secondary" : "default"}>
            {status}
          </Badge>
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
            <Link href={`/${orgSlug}/eln?projectId=${project.id}&entryId=${row.original.id}`}>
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
                <Link href={`/${orgSlug}/eln?projectId=${project.id}&entryId=${row.original.id}`}>
                  Open Editor
                </Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive"
                onClick={() => handleDeleteNotebook(row.original.id)}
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

  const getStageName = (s: SampleWithRelations) => {
    const stages = s.workflow.stages as StageDefinition[];
    return stages.find((st) => st.key === s.currentStage)?.name || s.currentStage;
  };

  const sampleColumns: ColumnDef<SampleWithRelations>[] = [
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
        <SampleStageBadge stageName={getStageName(row.original)} status={row.original.status} />
      ),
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
              <DropdownMenuSeparator />
              <DropdownMenuItem
                className="text-destructive"
                onClick={() => handleDeleteSample(row.original.id)}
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
    <div className="p-6 h-full flex flex-col gap-8 overflow-auto bg-muted/5 animate-fade-up">
      {/* Render tab-aware header actions */}
      {activeTab === "notebooks" ? (
        <NotebooksHeaderActions
          onNewEntry={() => handleNewItem("ENTRY")}
          onNewFolder={() => handleNewItem("FOLDER")}
        />
      ) : activeTab === "samples" ? (
        <SamplesHeaderActions
          projectId={project.id}
          workflows={workflows}
          orgSlug={orgSlug}
          orgMembers={orgMembers}
        />
      ) : null}

      {/* Project title */}
      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">{project.name}</h1>
        <p className="text-sm text-muted-foreground max-w-2xl">
          {project.description || "Project management and notebook organization."}
        </p>
      </div>

      {/* Stats row */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="shadow-none border-muted/60 flex flex-col">
          <CardHeader className="pb-2">
            <div className="space-y-1">
              <CardTitle className="text-sm font-medium text-foreground uppercase tracking-wider">
                Total Entries
              </CardTitle>
              <CardDescription className="text-xs">Aggregate contributions</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-end">
            <div className="flex justify-between items-end mb-2">
              <span className="text-xs text-muted-foreground">Notebooks</span>
              <span className="text-xl font-bold text-foreground">{totalEntries}</span>
            </div>
            <Progress value={100} className="h-1" />
          </CardContent>
          <CardFooter className="pt-0">
            <span className="text-[10px] text-muted-foreground uppercase tracking-tight font-medium">
              Project Capacity
            </span>
          </CardFooter>
        </Card>

        <Card className="shadow-none border-muted/60 flex flex-col">
          <CardHeader className="pb-2">
            <div className="space-y-1">
              <CardTitle className="text-sm font-medium text-foreground uppercase tracking-wider">
                Finalized
              </CardTitle>
              <CardDescription className="text-xs">Immutable records</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-end">
            <div className="flex justify-between items-end mb-2">
              <span className="text-xs text-muted-foreground">Entries</span>
              <span className="text-xl font-bold text-foreground">{finalizedEntries}</span>
            </div>
            <Progress
              value={totalEntries > 0 ? (finalizedEntries / totalEntries) * 100 : 0}
              className="h-1"
            />
          </CardContent>
          <CardFooter className="pt-0">
            <span className="text-[10px] text-muted-foreground uppercase tracking-tight font-medium">
              Completion Rate
            </span>
          </CardFooter>
        </Card>

        <Card className="shadow-none border-muted/60 flex flex-col">
          <CardHeader className="pb-2">
            <div className="space-y-1">
              <CardTitle className="text-sm font-medium text-foreground uppercase tracking-wider">
                Samples
              </CardTitle>
              <CardDescription className="text-xs">In pipeline</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-end">
            <div className="flex justify-between items-end mb-2">
              <span className="text-xs text-muted-foreground">Total</span>
              <span className="text-xl font-bold text-foreground">{samples.length}</span>
            </div>
            <Progress
              value={
                samples.length > 0
                  ? (samples.filter((s) => s.status === "COMPLETED").length / samples.length) * 100
                  : 0
              }
              className="h-1"
            />
          </CardContent>
          <CardFooter className="pt-0">
            <span className="text-[10px] text-muted-foreground uppercase tracking-tight font-medium">
              Pipeline Progress
            </span>
          </CardFooter>
        </Card>
      </div>

      {/* GitHub panel */}
      {organizationId && (
        <GitHubRepoPanel
          organizationId={organizationId}
          orgSlug={orgSlug}
          initialData={githubData}
        />
      )}

      {/* Main tabs: Notebooks | Samples | Resources */}
      <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
        <TabsList className="mb-6">
          <TabsTrigger value="notebooks">Notebooks</TabsTrigger>
          <TabsTrigger value="samples" className="gap-2">
            Samples
            {samples.length > 0 && (
              <span className={cn(
                "inline-flex items-center justify-center rounded-full text-[10px] font-bold px-1.5 min-w-[18px] h-[18px]",
                "bg-primary/15 text-primary"
              )}>
                {samples.length}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="resources">Resources</TabsTrigger>
        </TabsList>

        {/* ---- Notebooks tab ---- */}
        <TabsContent value="notebooks" className="space-y-6">
          {folders.length > 0 && (
            <section className="space-y-4">
              <h2 className="text-lg font-semibold tracking-tight">Folders</h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
                {folders.map((folder) => (
                  <Card
                    key={folder.id}
                    className="shadow-none border-muted/60 flex flex-col hover:bg-muted/30 transition-colors cursor-pointer"
                  >
                    <Link
                      href={`/${orgSlug}/eln?projectId=${project.id}&folderId=${folder.id}`}
                    >
                      <CardHeader className="p-4 flex flex-row items-center justify-between space-y-0">
                        <div className="space-y-0.5">
                          <CardTitle className="text-sm font-semibold truncate">
                            {folder.title}
                          </CardTitle>
                          <CardDescription className="text-[10px] uppercase font-bold tracking-widest opacity-70">
                            Folder Container
                          </CardDescription>
                        </div>
                        <IconFolder className="h-4 w-4 text-muted-foreground" />
                      </CardHeader>
                    </Link>
                  </Card>
                ))}
              </div>
            </section>
          )}

          <section className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">Notebook Entries</h2>
                <p className="text-xs text-muted-foreground">
                  Detailed list of research contributions
                </p>
              </div>
              <div className="relative w-full sm:w-64">
                <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                <Input
                  placeholder="Search entries..."
                  className="pl-9 h-9"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                />
              </div>
            </div>

            <Tabs defaultValue="all" className="w-full">
              <TabsList className="mb-4">
                <TabsTrigger value="all">All Items</TabsTrigger>
                <TabsTrigger value="draft">Drafts</TabsTrigger>
                <TabsTrigger value="finalized">Finalized</TabsTrigger>
              </TabsList>
              <TabsContent value="all">
                <DataTable columns={notebookColumns} data={entries} />
              </TabsContent>
              <TabsContent value="draft">
                <DataTable
                  columns={notebookColumns}
                  data={entries.filter((e) => e.status === "DRAFT")}
                />
              </TabsContent>
              <TabsContent value="finalized">
                <DataTable
                  columns={notebookColumns}
                  data={entries.filter((e) => e.status === "FINALIZED")}
                />
              </TabsContent>
            </Tabs>
          </section>
        </TabsContent>

        {/* ---- Samples tab ---- */}
        <TabsContent value="samples" className="space-y-6">
          {/* Stage summary */}
          {samples.length > 0 ? (
            <>
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-lg font-semibold tracking-tight">Pipeline Overview</h2>
                  <Button variant="outline" size="sm" asChild>
                    <Link href={`/${orgSlug}/samples?projectId=${project.id}`}>
                      View Full List
                    </Link>
                  </Button>
                </div>
                <StageSummaryCards
                  samples={samples}
                  orgSlug={orgSlug}
                  projectId={project.id}
                />
              </section>

              <section className="space-y-3">
                <h2 className="text-lg font-semibold tracking-tight">Recent Samples</h2>
                <DataTable columns={sampleColumns} data={samples.slice(0, 10)} />
                {samples.length > 10 && (
                  <div className="flex justify-center pt-2">
                    <Button variant="outline" size="sm" asChild>
                      <Link href={`/${orgSlug}/samples?projectId=${project.id}`}>
                        View all {samples.length} samples
                      </Link>
                    </Button>
                  </div>
                )}
              </section>
            </>
          ) : (
            <div className="flex flex-col items-center justify-center py-20 gap-4 text-center">
              <div className="p-4 rounded-full bg-muted">
                <IconFlask className="h-8 w-8 text-muted-foreground" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-semibold">No samples yet</h3>
                <p className="text-sm text-muted-foreground max-w-sm">
                  Register your first sample to start tracking it through the pipeline.
                </p>
              </div>
              {workflows.length > 0 ? (
                <CreateSampleDialog
                  projectId={project.id}
                  workflows={workflows}
                  orgSlug={orgSlug}
                  orgMembers={orgMembers}
                >
                  <Button className="gap-2">
                    <IconPlus className="h-4 w-4" />
                    Register First Sample
                  </Button>
                </CreateSampleDialog>
              ) : (
                <Button variant="outline" asChild>
                  <Link href={`/${orgSlug}/settings/workflows`}>
                    Set up a workflow first
                  </Link>
                </Button>
              )}
            </div>
          )}
        </TabsContent>
        {/* ---- Resources tab ---- */}
        <TabsContent value="resources" className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            {/* Stock In Use card */}
            <Card className="shadow-none border-muted/60 flex flex-col">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <CardTitle className="text-base font-semibold flex items-center gap-2">
                      <IconPackage className="h-4 w-4 text-muted-foreground" />
                      Stock In Use
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Consumables and reagents consumed by this project
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={loadResources}
                      disabled={resourcesLoading}
                    >
                      <IconRefresh className={cn("h-4 w-4", resourcesLoading && "animate-spin")} />
                    </Button>
                    <Button
                      size="sm"
                      className="h-8 gap-1.5"
                      onClick={() => setLogStockOpen(true)}
                    >
                      <IconPlus className="h-3.5 w-3.5" />
                      Log Usage
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="flex-1 p-0">
                {resourcesLoading ? (
                  <div className="px-6 py-8 text-center text-sm text-muted-foreground">
                    Loading...
                  </div>
                ) : stockUsage.length === 0 ? (
                  <div className="px-6 py-10 flex flex-col items-center gap-3 text-center">
                    <div className="p-3 rounded-full bg-muted">
                      <IconPackage className="h-6 w-6 text-muted-foreground" />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium">No stock logged yet</p>
                      <p className="text-xs text-muted-foreground">
                        Log stock items as they are consumed by this project.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {stockUsage.map((usage) => (
                      <div key={usage.id} className="flex items-center gap-3 px-6 py-3">
                        <div className="p-2 rounded-md bg-muted shrink-0">
                          <IconPackage className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{usage.stockItem.name}</p>
                          <p className="text-xs text-muted-foreground">
                            {usage.quantityUsed} {usage.stockItem.unit} used
                            {usage.notes && ` · ${usage.notes}`}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <IconClock className="h-3 w-3" />
                            <span>{format(new Date(usage.usedAt), "PP")}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>

            {/* Equipment Assigned card */}
            <Card className="shadow-none border-muted/60 flex flex-col">
              <CardHeader className="pb-3">
                <div className="flex items-center justify-between">
                  <div className="space-y-0.5">
                    <CardTitle className="text-base font-semibold flex items-center gap-2">
                      <IconTool className="h-4 w-4 text-muted-foreground" />
                      Equipment Assigned
                    </CardTitle>
                    <CardDescription className="text-xs">
                      Instruments and devices assigned to this project
                    </CardDescription>
                  </div>
                  <Button
                    size="sm"
                    className="h-8 gap-1.5"
                    onClick={() => setAssignEquipmentOpen(true)}
                  >
                    <IconPlus className="h-3.5 w-3.5" />
                    Assign Equipment
                  </Button>
                </div>
              </CardHeader>
              <CardContent className="flex-1 p-0">
                {resourcesLoading ? (
                  <div className="px-6 py-8 text-center text-sm text-muted-foreground">
                    Loading...
                  </div>
                ) : equipmentUsage.length === 0 ? (
                  <div className="px-6 py-10 flex flex-col items-center gap-3 text-center">
                    <div className="p-3 rounded-full bg-muted">
                      <IconTool className="h-6 w-6 text-muted-foreground" />
                    </div>
                    <div className="space-y-0.5">
                      <p className="text-sm font-medium">No equipment assigned</p>
                      <p className="text-xs text-muted-foreground">
                        Assign lab instruments and devices to track their usage.
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="divide-y divide-border">
                    {equipmentUsage.map((usage) => (
                      <div key={usage.id} className="flex items-center gap-3 px-6 py-3">
                        <div className="p-2 rounded-md bg-muted shrink-0">
                          <IconTool className="h-3.5 w-3.5 text-muted-foreground" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{usage.equipment.name}</p>
                          <div className="flex items-center gap-2 text-xs text-muted-foreground">
                            {usage.equipment.model && <span>{usage.equipment.model}</span>}
                            {usage.endedAt ? (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 bg-muted text-muted-foreground">
                                Ended
                              </Badge>
                            ) : (
                              <Badge variant="outline" className="text-[10px] px-1.5 py-0 h-4 bg-green-500/15 text-green-600 border-green-500/30">
                                Active
                              </Badge>
                            )}
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="flex items-center gap-1 text-xs text-muted-foreground">
                            <IconClock className="h-3 w-3" />
                            <span>{format(new Date(usage.startedAt), "PP")}</span>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </div>

          {/* Dialogs */}
          <LogStockUsageDialog
            open={logStockOpen}
            onOpenChange={setLogStockOpen}
            projectId={project.id}
            orgSlug={orgSlug}
            orgId={organizationId ?? ""}
            availableStock={availableStock}
            onSuccess={loadResources}
          />
          <AssignEquipmentDialog
            open={assignEquipmentOpen}
            onOpenChange={setAssignEquipmentOpen}
            projectId={project.id}
            orgSlug={orgSlug}
            orgId={organizationId ?? ""}
            availableEquipment={availableEquipment}
            onSuccess={loadResources}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
