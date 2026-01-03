"use client";

import * as React from "react";
import {
  IconSearch,
  IconFolder,
  IconUpload,
  IconDots,
  IconFileText,
  IconStar,
  IconStarFilled,
  IconExternalLink,
  IconTrash,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "@/components/ui/data-table";
import { ColumnDef } from "@tanstack/react-table";
import { CreateProjectDialog } from "@/src/components/projects/create-project-dialog";
import { Project, User } from "@/src/types";
import { format } from "date-fns";
import { useOrg } from "@/src/components/providers/org-provider";
import {
  deleteProjectAction,
  toggleProjectStarAction,
} from "@/src/lib/actions/projects";
import { toast } from "sonner";
import Link from "next/link";
import { cn } from "@/src/lib/utils";

type ProjectWithCreator = Project & { creator: User | null };

export const columns: ColumnDef<ProjectWithCreator>[] = [
  {
    accessorKey: "name",
    header: "Project Name",
    cell: ({ row }) => {
      const project = row.original;
      return (
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-md bg-muted text-muted-foreground">
            <IconFolder className="h-4 w-4" />
          </div>
          <div className="flex flex-col min-w-0">
            <span className="font-medium truncate">{project.name}</span>
            <span className="text-xs text-muted-foreground font-normal truncate">
              {project.description}
            </span>
          </div>
        </div>
      );
    },
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => {
      const status = row.original.status as string;
      return (
        <Badge
          variant={
            status === "Active"
              ? "default"
              : status === "Completed"
                ? "secondary"
                : "outline"
          }
          className="text-[10px] px-1.5 py-0 h-5"
        >
          {status}
        </Badge>
      );
    },
  },
  {
    accessorKey: "createdAt",
    header: "Created",
    cell: ({ row }) => (
      <span className="text-muted-foreground text-xs">
        {format(new Date(row.original.createdAt), "MMM d, yyyy")}
      </span>
    ),
  },
  {
    accessorKey: "creator",
    header: "Created by",
    cell: ({ row }) => {
      const user = row.original.creator;
      if (!user) return <span className="text-muted-foreground">-</span>;
      return (
        <div className="flex items-center gap-2">
          <Avatar className="h-5 w-5">
            <AvatarImage src={user.image || undefined} />
            <AvatarFallback className="text-[10px]">
              {user.name?.[0] || "?"}
            </AvatarFallback>
          </Avatar>
          <span className="text-xs text-muted-foreground truncate max-w-[100px]">
            {user.name}
          </span>
        </div>
      );
    },
  },
  {
    accessorKey: "updatedAt",
    header: "Last Updated",
    cell: ({ row }) => (
      <span className="text-muted-foreground text-xs">
        {format(new Date(row.original.updatedAt), "MMM d, HH:mm")}
      </span>
    ),
  },
  {
    id: "actions",
    cell: ({ row }) => {
      const project = row.original;
      return <ProjectActions project={project} />;
    },
  },
];

function ProjectActions({ project }: { project: ProjectWithCreator }) {
  const { organization } = useOrg();

  const handleDelete = async () => {
    if (!organization) return;
    const result = await deleteProjectAction(project.id, organization.slug);
    if (result.success) {
      toast.success("Project deleted");
    } else {
      toast.error("Failed to delete project");
    }
  };

  const handleToggleStar = async () => {
    if (!organization) return;
    const result = await toggleProjectStarAction(project.id, organization.slug);
    if (result.success) {
      toast.success(
        project.isStarred ? "Removed from starred" : "Added to starred",
      );
    } else {
      toast.error("Failed to update project");
    }
  };

  return (
    <div className="flex items-center justify-end gap-1 w-full max-w-[80px] ml-auto">
      <Button
        variant="ghost"
        size="icon"
        className="h-7 w-7"
        asChild
        title="View Project Hub"
      >
        <Link href={`/${organization?.slug}/projects/${project.id}`}>
          <IconFileText className="h-3.5 w-3.5 text-muted-foreground" />
        </Link>
      </Button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" size="icon" className="h-7 w-7">
            <IconDots className="h-3.5 w-3.5" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          <DropdownMenuItem asChild>
            <Link href={`/${organization?.slug}/projects/${project.id}`}>
              <IconExternalLink className="h-3.5 w-3.5 mr-2" />
              Open Hub
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onClick={handleToggleStar}>
            {project.isStarred ? (
              <>
                <IconStar className="h-3.5 w-3.5 mr-2" />
                Unstar Project
              </>
            ) : (
              <>
                <IconStarFilled className="h-3.5 w-3.5 mr-2 text-yellow-500" />
                Star Project
              </>
            )}
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem className="text-destructive" onClick={handleDelete}>
            <IconTrash className="h-3.5 w-3.5 mr-2" />
            Delete
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function ProjectsView({ projects }: { projects: ProjectWithCreator[] }) {
  const [searchTerm, setSearchTerm] = React.useState("");

  const filteredProjects = projects.filter(
    (p) =>
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.description &&
        p.description.toLowerCase().includes(searchTerm.toLowerCase())),
  );

  const starredProjects = filteredProjects.filter((p) => p.isStarred);
  const activeProjects = filteredProjects.filter((p) => p.status === "Active");
  const archivedProjects = filteredProjects.filter(
    (p) => p.status === "Archived",
  );

  return (
    <div className="flex flex-col h-full bg-muted/5 p-6 space-y-8 overflow-y-auto">
      {/* Header */}
      <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Projects</h1>
          <p className="text-muted-foreground">
            Manage your research projects and laboratory notebooks.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="relative w-full sm:w-64">
            <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
            <Input
              type="search"
              placeholder="Search..."
              className="pl-9 bg-background"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
          <Button variant="outline" className="gap-2">
            <IconUpload className="h-4 w-4" />
            <span className="hidden sm:inline">Import</span>
          </Button>
          <CreateProjectDialog />
        </div>
      </div>

      {/* Starred Projects */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            Starred Projects
          </h2>
        </div>
        {starredProjects.length > 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {starredProjects.map((project) => (
              <Card
                key={project.id}
                className="group hover:shadow-sm transition-all border-muted/60"
              >
                <CardHeader className="flex flex-row items-start justify-between space-y-0 py-2.5 px-4 pb-0">
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="p-2 rounded-md bg-muted/50 text-muted-foreground shrink-0 mt-0.5">
                      <IconFolder className="h-5 w-5" />
                    </div>
                    <div className="min-w-0">
                      <CardTitle className="text-base font-semibold truncate leading-none">
                        {project.name}
                      </CardTitle>
                      <CardDescription className="text-xs line-clamp-1 mt-1 opacity-80">
                        {project.description}
                      </CardDescription>
                    </div>
                  </div>
                  <ProjectActions project={project} />
                </CardHeader>
                <CardContent className="px-4 py-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5 font-medium">
                    <span>Status</span>
                    <Badge
                      variant={
                        project.status === "Active" ? "default" : "outline"
                      }
                      className="scale-75 origin-right"
                    >
                      {project.status}
                    </Badge>
                  </div>
                </CardContent>
                <CardFooter className="px-4 pb-2.5 pt-0">
                  <div className="flex items-center justify-between w-full text-xs text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Avatar className="h-5 w-5 border border-background">
                        <AvatarImage
                          src={project.creator?.image || undefined}
                        />
                        <AvatarFallback className="text-[10px]">
                          {project.creator?.name?.[0] || "?"}
                        </AvatarFallback>
                      </Avatar>
                      <span className="truncate max-w-[100px] opacity-90">
                        {project.creator?.name}
                      </span>
                    </div>
                    <span className="shrink-0 opacity-70 font-medium">
                      {format(new Date(project.updatedAt), "MMM d")}
                    </span>
                  </div>
                </CardFooter>
              </Card>
            ))}
          </div>
        ) : (
          <div className="flex flex-col items-start py-8 px-6 border border-dashed rounded-[var(--radius)] bg-muted/20 text-left space-y-3 max-w-md">
            <div className="p-2 bg-background rounded-[calc(var(--radius)-2px)] shadow-sm border border-muted/20">
              <IconStar className="h-5 w-5 text-muted-foreground/40" />
            </div>
            <div>
              <p className="text-sm font-semibold tracking-tight">
                No starred projects
              </p>
              <p className="text-xs text-muted-foreground leading-relaxed">
                Star your most important projects to access them quickly from
                here.
              </p>
            </div>
          </div>
        )}
      </div>

      {/* Projects List */}
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">All Projects</h2>
          <p className="text-sm text-muted-foreground">
            A comprehensive list of all projects within this organization.
          </p>
        </div>

        <Tabs defaultValue="all" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="all">All Projects</TabsTrigger>
            <TabsTrigger value="active">Active</TabsTrigger>
            <TabsTrigger value="archived">Archived</TabsTrigger>
          </TabsList>
          <TabsContent value="all">
            <DataTable columns={columns} data={filteredProjects} />
          </TabsContent>
          <TabsContent value="active">
            <DataTable columns={columns} data={activeProjects} />
          </TabsContent>
          <TabsContent value="archived">
            <DataTable columns={columns} data={archivedProjects} />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}

