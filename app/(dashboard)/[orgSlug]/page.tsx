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
  IconPaperclip,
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

// --- Mock Data & Config for Interactive Bar Chart ---

const barChartData = Array.from({ length: 30 }, (_, i) => {
  const date = format(subDays(new Date(), 29 - i), "yyyy-MM-dd");
  return {
    date,
    notebooks: Math.floor(Math.random() * 50) + 10,
    attachments: Math.floor(Math.random() * 30) + 5,
  };
});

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

// --- Mock Data for Table ---

type DashboardNotebook = {
  id: string;
  title: string;
  projectName: string;
  status: "DRAFT" | "FINALIZED";
  updatedAt: string;
  version: number;
};

const recentNotebooks: DashboardNotebook[] = [
  {
    id: "nb-1",
    title: "Synthesis of Compound-X",
    projectName: "Project Alpha",
    status: "DRAFT",
    updatedAt: "2025-12-29T10:23:00Z",
    version: 4,
  },
  {
    id: "nb-2",
    title: "Reaction Rate Monitoring",
    projectName: "Bio-Synthesis",
    status: "DRAFT",
    updatedAt: "2025-12-28T16:45:00Z",
    version: 2,
  },
  {
    id: "nb-3",
    title: "Equipment Calibration Log",
    projectName: "General Lab",
    status: "FINALIZED",
    updatedAt: "2025-12-27T09:00:00Z",
    version: 1,
  },
];

const columns: ColumnDef<DashboardNotebook>[] = [
  {
    accessorKey: "title",
    header: "Notebook Entry",
    cell: ({ row }) => (
      <div className="flex items-center gap-3">
        <span className="font-medium">{row.getValue("title")}</span>
      </div>
    ),
  },
  {
    accessorKey: "projectName",
    header: "Project",
    cell: ({ row }) => (
      <Badge variant="outline">{row.getValue("projectName")}</Badge>
    ),
  },
  {
    accessorKey: "status",
    header: "Status",
    cell: ({ row }) => {
      const status = row.getValue("status") as string;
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
        {format(new Date(row.getValue("updatedAt")), "PPp")}
      </span>
    ),
  },
  {
    id: "actions",
    cell: () => (
      <Button variant="ghost" size="icon" className="h-8 w-8">
        <IconDots className="h-4 w-4" />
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

export default function DashboardPage() {
  const [activeChart, setActiveChart] = React.useState<keyof typeof barChartConfig>("notebooks");

  const total = React.useMemo(
    () => ({
      notebooks: barChartData.reduce((acc, curr) => acc + curr.notebooks, 0),
      attachments: barChartData.reduce((acc, curr) => acc + curr.attachments, 0),
    }),
    []
  );

  return (
    <div className="p-6 h-full flex flex-col gap-8 overflow-auto">
      <HeaderActions />
      
      {/* Row 1: Projects */}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold tracking-tight">Active Projects</h2>
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          <Card className="shadow-none border-muted/60 flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div className="space-y-1">
                <CardTitle className="text-sm font-medium text-foreground">Project Alpha</CardTitle>
                <CardDescription className="text-xs">Novel synthesis pathways</CardDescription>
              </div>
              <IconFolder className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="flex-1 flex flex-col justify-end">
              <div className="flex justify-between items-end mb-2">
                <span className="text-xs text-muted-foreground">Notebooks</span>
                <span className="text-xl font-bold text-foreground">12</span>
              </div>
              <Progress value={75} className="h-1" />
            </CardContent>
            <CardFooter className="pt-0">
              <span className="text-[10px] text-muted-foreground">Updated 2h ago</span>
            </CardFooter>
          </Card>

          <Card className="shadow-none border-muted/60 flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div className="space-y-1">
                <CardTitle className="text-sm font-medium text-foreground">Bio-Synthesis</CardTitle>
                <CardDescription className="text-xs">Phase I data collection</CardDescription>
              </div>
              <IconFolder className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="flex-1 flex flex-col justify-end">
              <div className="flex justify-between items-end mb-2">
                <span className="text-xs text-muted-foreground">Notebooks</span>
                <span className="text-xl font-bold text-foreground">8</span>
              </div>
              <Progress value={40} className="h-1" />
            </CardContent>
            <CardFooter className="pt-0">
              <span className="text-[10px] text-muted-foreground">Updated 5h ago</span>
            </CardFooter>
          </Card>

          <Card className="shadow-none border-muted/60 flex flex-col">
            <CardHeader className="flex flex-row items-center justify-between pb-2">
              <div className="space-y-1">
                <CardTitle className="text-sm font-medium text-foreground">Equipment Logs</CardTitle>
                <CardDescription className="text-xs">Calibration and maintenance</CardDescription>
              </div>
              <IconHistory className="h-4 w-4 text-muted-foreground" />
            </CardHeader>
            <CardContent className="flex-1 flex flex-col justify-end">
              <div className="flex justify-between items-end mb-2">
                <span className="text-xs text-muted-foreground">Entries</span>
                <span className="text-xl font-bold text-foreground">42</span>
              </div>
              <Progress value={90} className="h-1" />
            </CardContent>
            <CardFooter className="pt-0">
              <span className="text-[10px] text-muted-foreground">Updated 1d ago</span>
            </CardFooter>
          </Card>
        </div>
      </section>

      {/* Row 2: Recent Notebook Entries (Moved up and added tabs) */}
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

      {/* Row 3: Full Width Interactive Bar Chart (Moved down) */}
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
    </div>
  );
}