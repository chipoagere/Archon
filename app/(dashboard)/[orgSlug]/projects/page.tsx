"use client";

import * as React from "react";
import {
  IconSearch,
  IconPlus,
  IconDots,
  IconFileText,
  IconFolder,
  IconUpload,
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
import { Progress } from "@/components/ui/progress";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataTable } from "@/components/ui/data-table";
import { ColumnDef } from "@tanstack/react-table";

// Mock Data Types based on schema
type MockUser = {
  id: string;
  name: string;
  image?: string;
};

type MockProject = {
  id: string;
  name: string;
  description?: string;
  status: "Active" | "Archived" | "Completed";
  progress: number;
  lastUpdated: string;
  editedBy: MockUser;
  isStarred?: boolean;
};

// Mock Data
const currentUser: MockUser = {
  id: "u1",
  name: "Dr. Alamsyah",
  image: "https://i.pravatar.cc/150?u=u1",
};

const mockProjects: MockProject[] = [
  {
    id: "p1",
    name: "Project Alpha: Synthesis",
    description: "Novel synthesis pathways for compound X",
    status: "Active",
    progress: 75,
    lastUpdated: "Today, 10:23 AM",
    editedBy: currentUser,
    isStarred: true,
  },
  {
    id: "p2",
    name: "Bio-Synthesis Trial",
    description: "Clinical trial phase I data collection",
    status: "Active",
    progress: 32,
    lastUpdated: "Yesterday, 4:45 PM",
    editedBy: { id: "u2", name: "John Doe", image: "https://i.pravatar.cc/150?u=u2" },
    isStarred: true,
  },
  {
    id: "p3",
    name: "Material Analysis Q1",
    description: "Spectroscopy results for batch 2024-Q1",
    status: "Completed",
    progress: 100,
    lastUpdated: "24 Mar, 12:00 PM",
    editedBy: { id: "u3", name: "Ryan Gospel", image: "https://i.pravatar.cc/150?u=u3" },
  },
  {
    id: "p4",
    name: "Safety Protocols 2024",
    description: "Updated lab safety guidelines and procedures",
    status: "Active",
    progress: 90,
    lastUpdated: "20 Mar, 07:00 AM",
    editedBy: { id: "u4", name: "Lynda Giomi", image: "https://i.pravatar.cc/150?u=u4" },
  },
  {
    id: "p5",
    name: "Equipment Maintenance",
    description: "Weekly logs for sensitive equipment",
    status: "Archived",
    progress: 100,
    lastUpdated: "15 Mar, 02:15 PM",
    editedBy: { id: "u5", name: "Jack Doherty", image: "https://i.pravatar.cc/150?u=u5" },
  },
];

export const columns: ColumnDef<MockProject>[] = [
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
          <div className="flex flex-col">
            <span className="font-medium">{project.name}</span>
            <span className="text-xs text-muted-foreground font-normal">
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
      const status = row.getValue("status") as string;
      return (
        <Badge
          variant={
            status === "Active"
              ? "default"
              : status === "Completed"
              ? "secondary"
              : "outline"
          }
        >
          {status}
        </Badge>
      );
    },
  },
  {
    accessorKey: "progress",
    header: "Activity",
    cell: ({ row }) => {
      const progress = row.getValue("progress") as number;
      return (
        <div className="flex items-center gap-2">
          <Progress value={progress} className="w-16 h-1.5" />
          <span className="text-xs text-muted-foreground">{progress}%</span>
        </div>
      );
    },
  },
  {
    accessorKey: "editedBy",
    header: "Edited by",
    cell: ({ row }) => {
      const user = row.original.editedBy;
      return (
        <div className="flex items-center gap-2">
          <Avatar className="h-6 w-6">
            <AvatarImage src={user.image} />
            <AvatarFallback>{user.name[0]}</AvatarFallback>
          </Avatar>
          <span className="text-sm text-muted-foreground">{user.name}</span>
        </div>
      );
    },
  },
  {
    accessorKey: "lastUpdated",
    header: "Last Updated",
    cell: ({ row }) => (
      <span className="text-muted-foreground">{row.getValue("lastUpdated")}</span>
    ),
  },
  {
    id: "actions",
    cell: ({ row }) => {
      return (
        <div className="flex items-center justify-end gap-2">
          <Button variant="ghost" size="icon" className="h-8 w-8">
            <IconFileText className="h-4 w-4 text-muted-foreground" />
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <IconDots className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem>Open Project</DropdownMenuItem>
              <DropdownMenuItem>View Notebooks</DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem className="text-destructive">
                Archive
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      );
    },
  },
];

export default function ProjectsPage() {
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
            />
          </div>
          <Button variant="outline" className="gap-2">
            <IconUpload className="h-4 w-4" />
            <span className="hidden sm:inline">Import</span>
          </Button>
          <Button className="gap-2">
            <IconPlus className="h-4 w-4" />
            New Project
          </Button>
        </div>
      </div>

      {/* Starred Projects */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-semibold flex items-center gap-2">
            Starred Projects
          </h2>
          <Button variant="link" className="text-sm text-muted-foreground">
            View all starred
          </Button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {mockProjects
            .filter((p) => p.isStarred)
            .map((project) => (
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
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        className="h-8 w-8 p-0 -mt-1 -mr-2 opacity-0 group-hover:opacity-100 transition-opacity"
                      >
                        <span className="sr-only">Open menu</span>
                        <IconDots className="h-4 w-4" />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem>View details</DropdownMenuItem>
                      <DropdownMenuItem>Edit project</DropdownMenuItem>
                      <DropdownMenuItem className="text-destructive">
                        Remove
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </CardHeader>
                <CardContent className="px-4 py-2">
                  <div className="flex items-center justify-between text-xs text-muted-foreground mb-1.5 font-medium">
                    <span>Progress</span>
                    <span>{project.progress}%</span>
                  </div>
                  <Progress value={project.progress} className="h-1.5" />
                </CardContent>
                <CardFooter className="px-4 pb-2.5 pt-0">
                  <div className="flex items-center justify-between w-full text-xs text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <Avatar className="h-5 w-5 border border-background">
                        <AvatarImage src={project.editedBy.image} />
                        <AvatarFallback className="text-[10px]">
                          {project.editedBy.name[0]}
                        </AvatarFallback>
                      </Avatar>
                      <span className="truncate max-w-[100px] opacity-90">{project.editedBy.name}</span>
                    </div>
                    <span className="shrink-0 opacity-70 font-medium">{project.lastUpdated.split(',')[0]}</span>
                  </div>
                </CardFooter>
              </Card>
            ))}
        </div>
      </div>

      {/* Projects List */}
      <div className="space-y-6">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">All Projects</h2>
          <p className="text-sm text-muted-foreground">
            A comprehensive list of all projects within this organization, including their current status and recent activity.
          </p>
        </div>

        <Tabs defaultValue="all" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="all">All Projects</TabsTrigger>
            <TabsTrigger value="active">Active</TabsTrigger>
            <TabsTrigger value="archived">Archived</TabsTrigger>
          </TabsList>
          <TabsContent value="all">
            <DataTable columns={columns} data={mockProjects} />
          </TabsContent>
          <TabsContent value="active">
            <DataTable
              columns={columns}
              data={mockProjects.filter((p) => p.status === "Active")}
            />
          </TabsContent>
          <TabsContent value="archived">
            <DataTable
              columns={columns}
              data={mockProjects.filter((p) => p.status === "Archived")}
            />
          </TabsContent>
        </Tabs>
      </div>
    </div>
  );
}