"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  IconPlus,
  IconDots,
  IconFileText,
  IconFolder,
  IconHistory,
  IconChevronRight,
} from "@tabler/icons-react";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import { ColumnDef } from "@tanstack/react-table";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import { DataTable } from "@/components/ui/data-table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { format, subDays } from "date-fns";
import { Project, Notebook } from "@/src/types";
import Link from "next/link";

// --- Chart Config ---

const barChartConfig = {
  activity: {
    label: "Activity",
  },
  notebooks: {
    label: "Notebook Updates",
    color: "var(--primary)",
  },
  attachments: {
    label: "File Uploads",
    color: "var(--chart-2)",
  },
} satisfies ChartConfig;

type NotebookWithProject = Notebook & { project: Project };

const columns: ColumnDef<NotebookWithProject>[] = [
  {
    accessorKey: "title",
    header: "Notebook Entry",
    cell: ({ row }) => (
      <div className="flex items-center gap-3">
        <span className="font-medium">{row.original.title}</span>
      </div>
    ),
  },
  {
    accessorKey: "project.name",
    header: "Project",
    cell: ({ row }) => (
      <Badge variant="outline">{row.original.project.name}</Badge>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => {
      const status = row.original.status as string;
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
      <Button variant="ghost" size="icon" className="h-8 w-8" asChild>
        <Link href={`/${row.original.project.id}/eln?projectId=${row.original.projectId}&entryId=${row.original.id}`}>
            <IconDots className="h-4 w-4" />
        </Link>
      </Button>
    ),
  },
];

function HeaderActions() {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  const container = document.getElementById("header-actions");
  if (!container) return null;

  return createPortal(
    <div className="flex items-center gap-2">
      <Button size="sm" className="h-9 gap-2">
        <IconPlus className="h-4 w-4" />
        New Entry
      </Button>
    </div>,
    container
  );
}

export function DashboardView({ 
    projects, 
    recentNotebooks,
    orgSlug
}: { 
    projects: Project[], 
    recentNotebooks: NotebookWithProject[],
    orgSlug: string
}) {
  const [activeChart, setActiveChart] = React.useState<keyof typeof barChartConfig>("notebooks");

  const barChartData = React.useMemo(() => Array.from({ length: 30 }, (_, i) => {
    const date = format(subDays(new Date(), 29 - i), "yyyy-MM-dd");
    return {
      date,
      notebooks: Math.floor(Math.random() * 50) + 10,
      attachments: Math.floor(Math.random() * 30) + 5,
    };
  }), []);

  const total = React.useMemo(
    () => ({
      notebooks: barChartData.reduce((acc, curr) => acc + curr.notebooks, 0),
      attachments: barChartData.reduce((acc, curr) => acc + curr.attachments, 0),
    }),
    [barChartData]
  );

  return (
    <div className="p-6 h-full flex flex-col gap-8 overflow-auto">
      <HeaderActions />
      
      {/* Row 1: Projects */}
      <section className="space-y-4">
        <div className="flex items-center justify-between">
            <h2 className="text-xl font-semibold tracking-tight">Active Projects</h2>
            <Button variant="link" size="sm" asChild className="text-muted-foreground">
                <Link href={`/${orgSlug}/projects`}>View all projects</Link>
            </Button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {projects.slice(0, 3).map((project) => (
            <Link key={project.id} href={`/${orgSlug}/projects/${project.id}`}>
                <Card className="shadow-none border-muted/60 flex flex-col h-full hover:bg-muted/30 transition-colors cursor-pointer">
                <CardHeader className="flex flex-row items-center justify-between pb-2">
                    <div className="space-y-1">
                    <CardTitle className="text-sm font-medium text-foreground">{project.name}</CardTitle>
                    <CardDescription className="text-xs line-clamp-1">{project.description || "Research project"}</CardDescription>
                    </div>
                    <IconFolder className="h-4 w-4 text-muted-foreground" />
                </CardHeader>
                <CardContent className="flex-1 flex flex-col justify-end">
                    <div className="flex justify-between items-end mb-2">
                    <span className="text-xs text-muted-foreground">Status</span>
                    <span className="text-sm font-bold text-foreground lowercase first-letter:uppercase">{project.status}</span>
                    </div>
                    <Progress value={project.status === "Completed" ? 100 : 40} className="h-1" />
                </CardContent>
                <CardFooter className="pt-0">
                    <span className="text-[10px] text-muted-foreground">Updated {format(new Date(project.updatedAt), "MMM d")}</span>
                </CardFooter>
                </Card>
            </Link>
          ))}
          {projects.length === 0 && (
              <Card className="shadow-none border-dashed border-muted/60 flex items-center justify-center p-12 col-span-full">
                  <div className="text-center space-y-2">
                      <IconFolder className="h-8 w-8 text-muted-foreground/40 mx-auto" />
                      <p className="text-sm text-muted-foreground">No active projects found.</p>
                  </div>
              </Card>
          )}
        </div>
      </section>

      {/* Row 2: Full Width Interactive Bar Chart */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Laboratory Activity</h2>
          <p className="text-xs text-muted-foreground">Detailed activity logs for the last 30 days</p>
        </div>
        <Card className="py-0 shadow-none border-muted/60 overflow-hidden">
          <CardHeader className="flex flex-col items-stretch border-b p-0 sm:flex-row">
            <div className="flex flex-1 flex-col justify-center gap-1 px-6 py-4 sm:py-0">
              <CardTitle className="text-sm font-medium">Activity Trends</CardTitle>
              <CardDescription className="text-[10px]">
                Visualizing daily contributions across the organization
              </CardDescription>
            </div>
            <div className="flex border-t sm:border-t-0 sm:border-l">
              {["notebooks", "attachments"].map((key) => {
                const chart = key as keyof typeof barChartConfig;
                const isActive = activeChart === chart;
                return (
                  <button
                    key={chart}
                    data-active={isActive}
                    className="relative z-30 flex flex-1 flex-col justify-center gap-1 px-6 py-4 text-left transition-colors hover:bg-muted/30 data-[active=true]:bg-muted/50 sm:px-8 sm:py-5 border-l first:border-l-0"
                    onClick={() => setActiveChart(chart)}
                  >
                    <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">
                      {barChartConfig[chart].label}
                    </span>
                    <span className="text-xl font-bold leading-none">
                      {total[key as keyof typeof total].toLocaleString()}
                    </span>
                  </button>
                );
              })}
            </div>
          </CardHeader>
          <CardContent className="px-2 pt-4 sm:p-6">
            <ChartContainer
              config={barChartConfig}
              className="aspect-auto h-[300px] w-full"
            >
              <BarChart
                accessibilityLayer
                data={barChartData}
                margin={{
                  left: 12,
                  right: 12,
                }}
              >
                <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-muted" />
                <XAxis
                  dataKey="date"
                  tickLine={false}
                  axisLine={false}
                  tickMargin={8}
                  minTickGap={32}
                  tickFormatter={(value) => {
                    const date = new Date(value);
                    return date.toLocaleDateString("en-US", {
                      month: "short",
                      day: "numeric",
                    });
                  }}
                  tick={{ fill: "hsl(var(--muted-foreground))", fontSize: 11 }}
                />
                <ChartTooltip
                  content={
                    <ChartTooltipContent
                      className="w-[150px]"
                      nameKey="activity"
                      labelFormatter={(value) => {
                        return new Date(value).toLocaleDateString("en-US", {
                          month: "short",
                          day: "numeric",
                          year: "numeric",
                        });
                      }}
                    />
                  }
                />
                <Bar 
                  dataKey={activeChart} 
                  fill={`var(--color-${activeChart})`} 
                  radius={[2, 2, 0, 0]}
                />
              </BarChart>
            </ChartContainer>
          </CardContent>
        </Card>
      </section>

      {/* Row 3: Recent Notebook Entries */}
      <section className="space-y-4">
        <div>
          <h2 className="text-xl font-semibold tracking-tight">Recent Notebook Entries</h2>
          <p className="text-xs text-muted-foreground">Latest contributions to laboratory notebooks</p>
        </div>
        
        <Tabs defaultValue="all" className="w-full">
          <TabsList className="mb-4">
            <TabsTrigger value="all">All Entries</TabsTrigger>
            <TabsTrigger value="draft">Drafts</TabsTrigger>
            <TabsTrigger value="finalized">Finalized</TabsTrigger>
          </TabsList>
          <TabsContent value="all">
            <DataTable columns={columns} data={recentNotebooks} />
          </TabsContent>
          <TabsContent value="draft">
            <DataTable 
              columns={columns} 
              data={recentNotebooks.filter(n => n.status === "DRAFT")} 
            />
          </TabsContent>
          <TabsContent value="finalized">
            <DataTable 
              columns={columns} 
              data={recentNotebooks.filter(n => n.status === "FINALIZED")} 
            />
          </TabsContent>
        </Tabs>
      </section>
    </div>
  );
}