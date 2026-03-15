"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { 
  IconFolder, 
  IconFileText, 
  IconPlus, 
  IconSearch, 
  IconChevronRight, 
  IconDots, 
  IconTrash, 
  IconExternalLink
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle, CardDescription, CardFooter } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "@/components/ui/data-table";
import { Progress } from "@/components/ui/progress";
import { ColumnDef } from "@tanstack/react-table";
import { Project, Notebook, User, Sample, SampleStage, Workflow, StageDefinition } from "@/src/types";
import { IconFlask } from "@tabler/icons-react";
import { format } from "date-fns";
import Link from "next/link";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger, DropdownMenuSeparator } from "@/components/ui/dropdown-menu";
import { createNotebookAction, deleteNotebookAction } from "@/src/lib/actions/notebooks";
import { toast } from "sonner";

type ProjectWithCreator = Project & { creator: User | null };

function HeaderActions({ onNewEntry, onNewFolder }: { onNewEntry: () => void, onNewFolder: () => void }) {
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
    container
  );
}

type SampleWithRelations = Sample & {
  workflow: Workflow;
  creator: User | null;
  stages: SampleStage[];
};

export function ProjectHubView({
  project,
  notebooks: initialNotebooks,
  samples = [],
  orgSlug
}: {
  project: ProjectWithCreator;
  notebooks: Notebook[];
  samples?: SampleWithRelations[];
  orgSlug: string;
}) {
  const [notebooks, setNotebooks] = React.useState(initialNotebooks);
  const [searchTerm, setSearchTerm] = React.useState("");

  const filteredItems = notebooks.filter(n => 
    n.title.toLowerCase().includes(searchTerm.toLowerCase())
  );

  const folders = filteredItems.filter(n => n.type === "FOLDER");
  const entries = filteredItems.filter(n => n.type === "ENTRY");

  const totalEntries = notebooks.filter(n => n.type === "ENTRY").length;
  const finalizedEntries = notebooks.filter(n => n.status === "FINALIZED").length;
  const draftEntries = notebooks.filter(n => n.status === "DRAFT").length;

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

  const handleDelete = async (id: string) => {
    const result = await deleteNotebookAction(id, orgSlug);
    if (result.success) {
      setNotebooks(notebooks.filter(n => n.id !== id));
      toast.success("Deleted successfully");
    } else {
      toast.error("Failed to delete");
    }
  };

  const columns: ColumnDef<Notebook>[] = [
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
                <Link href={`/${orgSlug}/eln?projectId=${project.id}&entryId=${row.original.id}`}>Open Editor</Link>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive" onClick={() => handleDelete(row.original.id)}>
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
    <div className="p-6 h-full flex flex-col gap-8 overflow-auto bg-muted/5">
      <HeaderActions onNewEntry={() => handleNewItem("ENTRY")} onNewFolder={() => handleNewItem("FOLDER")} />
      
      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">{project.name}</h1>
        <p className="text-sm text-muted-foreground max-w-2xl">{project.description || "Project management and notebook organization."}</p>
      </div>

      {/* Stats Cards - Matching Dashboard style */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="shadow-none border-muted/60 flex flex-col">
          <CardHeader className="pb-2">
            <div className="space-y-1">
              <CardTitle className="text-sm font-medium text-foreground uppercase tracking-wider">Total Entries</CardTitle>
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
            <span className="text-[10px] text-muted-foreground uppercase tracking-tight font-medium">Project Capacity</span>
          </CardFooter>
        </Card>

        <Card className="shadow-none border-muted/60 flex flex-col">
          <CardHeader className="pb-2">
            <div className="space-y-1">
              <CardTitle className="text-sm font-medium text-foreground uppercase tracking-wider">Finalized</CardTitle>
              <CardDescription className="text-xs">Immutable records</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-end">
            <div className="flex justify-between items-end mb-2">
              <span className="text-xs text-muted-foreground">Entries</span>
              <span className="text-xl font-bold text-foreground">{finalizedEntries}</span>
            </div>
            <Progress value={totalEntries > 0 ? (finalizedEntries / totalEntries) * 100 : 0} className="h-1" />
          </CardContent>
          <CardFooter className="pt-0">
            <span className="text-[10px] text-muted-foreground uppercase tracking-tight font-medium">Completion Rate</span>
          </CardFooter>
        </Card>

        <Card className="shadow-none border-muted/60 flex flex-col">
          <CardHeader className="pb-2">
            <div className="space-y-1">
              <CardTitle className="text-sm font-medium text-foreground uppercase tracking-wider">Active Drafts</CardTitle>
              <CardDescription className="text-xs">Work in progress</CardDescription>
            </div>
          </CardHeader>
          <CardContent className="flex-1 flex flex-col justify-end">
            <div className="flex justify-between items-end mb-2">
              <span className="text-xs text-muted-foreground">Entries</span>
              <span className="text-xl font-bold text-foreground">{draftEntries}</span>
            </div>
            <Progress value={totalEntries > 0 ? (draftEntries / totalEntries) * 100 : 0} className="h-1" />
          </CardContent>
          <CardFooter className="pt-0">
            <span className="text-[10px] text-muted-foreground uppercase tracking-tight font-medium">Current Activity</span>
          </CardFooter>
        </Card>
      </div>

      {/* Samples Section */}
      {samples.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold tracking-tight">Sample Pipeline</h2>
            <Button variant="outline" size="sm" asChild>
              <Link href={`/${orgSlug}/samples?projectId=${project.id}`}>
                View All Samples ({samples.length})
              </Link>
            </Button>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3">
            {(() => {
              const stageMap = new Map<string, { name: string; count: number }>();
              for (const s of samples) {
                const stages = (s.workflow.stages as StageDefinition[]) || [];
                for (const stage of stages) {
                  if (!stageMap.has(stage.key)) {
                    stageMap.set(stage.key, { name: stage.name, count: 0 });
                  }
                }
                const entry = stageMap.get(s.currentStage);
                if (entry) entry.count++;
              }
              return Array.from(stageMap.entries()).map(([key, { name, count }]) => (
                <Card key={key} className="shadow-none border-muted/60">
                  <CardContent className="p-3 text-center">
                    <p className="text-lg font-bold">{count}</p>
                    <p className="text-[10px] text-muted-foreground uppercase tracking-wider truncate">{name}</p>
                  </CardContent>
                </Card>
              ));
            })()}
          </div>
        </section>
      )}

      {/* Folders Section */}
      {folders.length > 0 && (
        <section className="space-y-4">
          <h2 className="text-xl font-semibold tracking-tight">Folders</h2>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {folders.map(folder => (
              <Card key={folder.id} className="shadow-none border-muted/60 flex flex-col hover:bg-muted/30 transition-colors cursor-pointer">
                <Link href={`/${orgSlug}/eln?projectId=${project.id}&folderId=${folder.id}`}>
                  <CardHeader className="p-4 flex flex-row items-center justify-between space-y-0">
                    <div className="space-y-0.5">
                      <CardTitle className="text-sm font-semibold truncate group-hover:text-primary transition-colors">{folder.title}</CardTitle>
                      <CardDescription className="text-[10px] uppercase font-bold tracking-widest opacity-70">Folder Container</CardDescription>
                    </div>
                    <IconFolder className="h-4 w-4 text-muted-foreground group-hover:text-primary transition-colors" />
                  </CardHeader>
                </Link>
              </Card>
            ))}
          </div>
        </section>
      )}

      {/* Entries Section */}
      <section className="space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h2 className="text-xl font-semibold tracking-tight">Notebook Entries</h2>
            <p className="text-xs text-muted-foreground">Detailed list of research contributions</p>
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
            <DataTable columns={columns} data={entries} />
          </TabsContent>
          <TabsContent value="draft">
            <DataTable columns={columns} data={entries.filter(e => e.status === "DRAFT")} />
          </TabsContent>
          <TabsContent value="finalized">
            <DataTable columns={columns} data={entries.filter(e => e.status === "FINALIZED")} />
          </TabsContent>
        </Tabs>
      </section>
    </div>
  );
}