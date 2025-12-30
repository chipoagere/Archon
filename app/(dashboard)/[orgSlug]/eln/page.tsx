"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import { type ImperativePanelHandle } from "react-resizable-panels";
import {
  IconBook,
  IconChevronRight,
  IconFileText,
  IconFlask,
  IconFolder,
  IconPlus,
  IconSearch,
  IconLayoutSidebarLeftCollapse,
  IconLayoutSidebarLeftExpand,
  IconLayoutSidebarRightExpand,
  IconCalendar,
  IconLock,
} from "@tabler/icons-react";

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { TreeView, type TreeDataItem } from "@/components/tree-view";
import { Editor } from "@/components/blocks/editor-x/editor";
import { MetadataPanel } from "@/components/eln/metadata-panel";
import { cn } from "@/src/lib/utils";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { format } from "date-fns";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// Mock Data for Tree View
// ... (keep treeData as is)
const treeData: TreeDataItem[] = [
  {
    id: "nb-1",
    name: "Project Alpha Notebook",
    icon: IconBook,
    children: [
      {
        id: "exp-1",
        name: "Experiment 1: Synthesis",
        icon: IconFlask,
        children: [
          {
            id: "entry-1",
            name: "Initial Setup",
            icon: IconFileText,
          },
          {
            id: "entry-2",
            name: "Reaction Monitoring",
            icon: IconFileText,
          },
        ],
      },
      {
        id: "exp-2",
        name: "Experiment 2: Purification",
        icon: IconFlask,
        children: [
          {
            id: "entry-3",
            name: "Column Chromatography",
            icon: IconFileText,
          },
        ],
      },
    ],
  },
  {
    id: "nb-2",
    name: "General Lab Notes",
    icon: IconFolder,
    children: [
      {
        id: "entry-4",
        name: "Safety Training",
        icon: IconFileText,
      },
      {
        id: "entry-5",
        name: "Equipment Calibration",
        icon: IconFileText,
      },
    ],
  },
];

function HeaderActions() {
  const [mounted, setMounted] = React.useState(false);

  React.useEffect(() => {
    setMounted(true);
  }, []);

  if (!mounted) return null;

  const container = document.getElementById("header-actions");
  if (!container) return null;

  return createPortal(
    <div className="flex items-center gap-2">
      <Button
        variant="outline"
        size="sm"
        className="h-8 gap-2"
      >
        Save Draft
      </Button>
      <Button
        size="sm"
        className="h-8 gap-2 bg-primary text-primary-foreground shadow-sm"
      >
        Finalize
      </Button>
    </div>,
    container,
  );
}

export default function ELNPage() {
  const [date, setDate] = React.useState<Date | undefined>(new Date());
  const [title, setTitle] = React.useState("Initial Setup");
  const [selectedProject, setSelectedProject] = React.useState("project-alpha");
  const [isFinalized, setIsFinalized] = React.useState(false);

  const handleNewEntry = () => {
    setTitle("New Notebook Entry");
    setDate(new Date());
    setSelectedProject("project-alpha");
    setIsFinalized(false);
  };

  const leftPanelRef = React.useRef<ImperativePanelHandle>(null);
  const rightPanelRef = React.useRef<ImperativePanelHandle>(null);
  const [isLeftCollapsed, setIsLeftCollapsed] = React.useState(true);
  const [isRightCollapsed, setIsRightCollapsed] = React.useState(false);

  // Collapse left panel on mount
  React.useEffect(() => {
    const panel = leftPanelRef.current;
    if (panel) {
      panel.collapse();
    }
  }, []);

  return (
    <div className="h-full w-full bg-background overflow-hidden">
      <HeaderActions />
      <ResizablePanelGroup direction="horizontal">
        {/* ... (left panel remains the same) */}
        <ResizablePanel
          ref={leftPanelRef}
          defaultSize={20}
          minSize={15}
          maxSize={30}
          collapsible={true}
          collapsedSize={4}
          onCollapse={() => setIsLeftCollapsed(true)}
          onExpand={() => setIsLeftCollapsed(false)}
          className={cn(
            "bg-muted/10 transition-all duration-300 ease-in-out",
            isLeftCollapsed && "min-w-[50px]",
          )}
        >
          {isLeftCollapsed ? (
            <div className="flex flex-col items-center py-3 gap-4 h-full bg-background border-r">
              <Button
                variant="ghost"
                size="icon"
                className="h-8 w-8 text-muted-foreground"
                onClick={() => leftPanelRef.current?.expand()}
                title="Expand Sidebar"
              >
                <IconLayoutSidebarLeftExpand className="w-4 h-4" />
              </Button>
              <Separator className="w-8" />
              <div className="flex flex-col gap-2">
                {treeData.map((item) => (
                  <Button
                    key={item.id}
                    variant="ghost"
                    size="icon"
                    className="h-9 w-9"
                    onClick={() => leftPanelRef.current?.expand()}
                  >
                    {item.icon && (
                      <item.icon className="w-5 h-5 text-muted-foreground" />
                    )}
                  </Button>
                ))}
              </div>
              <Button
                variant="ghost"
                size="icon"
                className="mt-auto mb-2 h-8 w-8 text-muted-foreground"
                onClick={handleNewEntry}
              >
                <IconPlus className="w-4 h-4" />
              </Button>
            </div>
          ) : (
            <div className="flex flex-col h-full">
              <div className="p-3 border-b flex items-center justify-between bg-background">
                <span className="font-semibold text-sm pl-2 text-foreground">
                  Notebooks
                </span>
                <div className="flex gap-1">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-muted-foreground"
                    onClick={() => leftPanelRef.current?.collapse()}
                  >
                    <IconLayoutSidebarLeftCollapse className="w-4 h-4" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7">
                    <IconSearch className="w-4 h-4 text-muted-foreground" />
                  </Button>
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={handleNewEntry}>
                    <IconPlus className="w-4 h-4" />
                  </Button>
                </div>
              </div>
              <div className="flex-1 overflow-auto py-2">
                <TreeView
                  data={treeData}
                  initialSelectedItemId="entry-1"
                  defaultLeafIcon={IconFileText}
                  defaultNodeIcon={IconFolder}
                  className="w-full"
                />
              </div>
            </div>
          )}
        </ResizablePanel>

        <ResizableHandle
          withHandle
          className={isLeftCollapsed ? "hidden" : ""}
        />

        {/* Center: Editor Area */}
        <ResizablePanel defaultSize={60} minSize={30}>
          <div className="flex flex-col h-full bg-background">
            {/* Header Section */}
            <div className="flex flex-col pt-3 px-6 pb-3 space-y-3 bg-background z-10 border-b">
              {/* Breadcrumb / Context */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                  {isLeftCollapsed && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 mr-1 -ml-2"
                      onClick={() => leftPanelRef.current?.expand()}
                    >
                      <IconLayoutSidebarLeftExpand className="w-4 h-4" />
                    </Button>
                  )}
                  <span className="hover:text-foreground cursor-pointer transition-colors">
                    Notebooks
                  </span>
                  <IconChevronRight className="w-3 h-3 opacity-50" />
                  <Select 
                    value={selectedProject} 
                    onValueChange={setSelectedProject}
                    disabled={isFinalized}
                  >
                    <SelectTrigger className="h-auto p-0 border-none shadow-none text-xs hover:text-foreground transition-colors focus:ring-0 disabled:opacity-100">
                      <SelectValue placeholder="Select Project" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="project-alpha">Project Alpha</SelectItem>
                      <SelectItem value="project-beta">Project Beta</SelectItem>
                      <SelectItem value="general">General Notes</SelectItem>
                    </SelectContent>
                  </Select>
                  <IconChevronRight className="w-3 h-3 opacity-50" />
                  <span className="text-foreground font-medium">
                    Experiment 1
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <Popover>
                    <PopoverTrigger asChild disabled={isFinalized}>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 px-2 text-xs font-normal text-muted-foreground hover:text-foreground disabled:opacity-100"
                      >
                        <IconCalendar className="mr-1.5 h-3.5 w-3.5" />
                        {date ? format(date, "PPP") : "Pick a date"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="end">
                      <Calendar
                        mode="single"
                        selected={date}
                        onSelect={setDate}
                        initialFocus
                      />
                    </PopoverContent>
                  </Popover>

                  {isRightCollapsed && (
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-6 w-6 text-muted-foreground ml-1"
                      onClick={() => rightPanelRef.current?.expand()}
                    >
                      <IconLayoutSidebarRightExpand className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </div>
              {/* Title and Controls Row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4 flex-1 min-w-0">
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="Entry Title..."
                    disabled={isFinalized}
                    className="text-3xl font-bold tracking-tight border-none px-0 shadow-none focus-visible:ring-0 h-auto w-auto min-w-0 bg-transparent flex-shrink disabled:opacity-100"
                  />
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div className={cn(
                      "flex items-center gap-1.5 rounded-md px-2.5 py-0.5 text-xs font-medium border",
                      isFinalized 
                        ? "bg-orange-50 text-orange-700 border-orange-200 dark:bg-orange-900/30 dark:text-orange-300 dark:border-orange-800"
                        : "bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-900/30 dark:text-blue-300 dark:border-blue-800"
                    )}>
                      {isFinalized ? <IconLock className="w-3 h-3" /> : <IconFileText className="w-3 h-3" />}
                      {isFinalized ? "Finalized" : "Draft"}
                    </div>
                    <span className="text-xs text-muted-foreground ml-2 whitespace-nowrap">
                      {isFinalized ? "Finalized yesterday" : "Last edited 10m ago"}
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Editor Content Area */}
            <div className="flex-1 overflow-hidden">
              <Editor readOnly={isFinalized} />
            </div>
          </div>
        </ResizablePanel>

        <ResizableHandle
          withHandle
          className={isRightCollapsed ? "hidden" : ""}
        />

        {/* Right Sidebar: Metadata */}
        <ResizablePanel
          ref={rightPanelRef}
          defaultSize={30}
          minSize={15}
          maxSize={30}
          collapsible={true}
          onCollapse={() => setIsRightCollapsed(true)}
          onExpand={() => setIsRightCollapsed(false)}
          className={cn(
            "transition-all duration-300 ease-in-out",
            isRightCollapsed && "min-w-[0px]",
          )}
        >
          <MetadataPanel 
            isFinalized={isFinalized}
            onFinalizeChange={setIsFinalized}
            onClose={() => rightPanelRef.current?.collapse()} 
          />
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}
