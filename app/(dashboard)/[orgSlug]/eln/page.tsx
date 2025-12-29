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
} from "@tabler/icons-react";

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TreeView, type TreeDataItem } from "@/components/tree-view";
import { Editor } from "@/components/blocks/editor-x/editor";
import { MetadataPanel } from "@/components/eln/metadata-panel";
import { cn } from "@/src/lib/utils";

// Mock Data for Tree View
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
        size="sm"
        className="h-8 gap-2 bg-primary text-primary-foreground shadow-sm"
      >
        Export
      </Button>
    </div>,
    container,
  );
}

export default function ELNPage() {
  const [date, setDate] = React.useState<Date | undefined>(new Date());
  const [title, setTitle] = React.useState("Initial Setup");

  const leftPanelRef = React.useRef<ImperativePanelHandle>(null);
  const rightPanelRef = React.useRef<ImperativePanelHandle>(null);
  const [isLeftCollapsed, setIsLeftCollapsed] = React.useState(false);
  const [isRightCollapsed, setIsRightCollapsed] = React.useState(false);

  return (
    <div className="h-full w-full bg-background overflow-hidden">
      <HeaderActions />
      <ResizablePanelGroup direction="horizontal">
        {/* Left Sidebar: Notebook Tree */}
        <ResizablePanel
          ref={leftPanelRef}
          defaultSize={20}
          minSize={15}
          maxSize={30}
          collapsible={true}
          onCollapse={() => setIsLeftCollapsed(true)}
          onExpand={() => setIsLeftCollapsed(false)}
          className={cn(
            "bg-muted/10 transition-all duration-300 ease-in-out",
            isLeftCollapsed && "min-w-[0px]",
          )}
        >
          <div className="flex flex-col h-full">
            <div className="p-3 border-b flex items-center justify-between bg-background">
              <span className="font-semibold text-sm pl-2">Notebooks</span>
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
                <Button variant="ghost" size="icon" className="h-7 w-7">
                  <IconPlus className="w-4 h-4 text-muted-foreground" />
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
        </ResizablePanel>

        <ResizableHandle
          withHandle
          className={isLeftCollapsed ? "hidden" : ""}
        />

        {/* Center: Editor Area */}
        <ResizablePanel defaultSize={60} minSize={30}>
          <div className="flex flex-col h-full bg-background">
            {/* Header Section */}
            <div className="flex flex-col pt-3 px-6 pb-3 space-y-2 bg-background z-10 border-b">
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
                    Motion Maker
                  </span>
                  <IconChevronRight className="w-3 h-3 opacity-50" />
                  <span className="hover:text-foreground cursor-pointer transition-colors">
                    Project Alpha
                  </span>
                  <IconChevronRight className="w-3 h-3 opacity-50" />
                  <span className="text-foreground font-medium">
                    Experiment 1
                  </span>
                </div>

                {isRightCollapsed && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-6 w-6 text-muted-foreground"
                    onClick={() => rightPanelRef.current?.expand()}
                  >
                    <IconLayoutSidebarRightExpand className="w-4 h-4" />
                  </Button>
                )}
              </div>
              {/* Title and Controls Row */}
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4 flex-1 min-w-0">
                  <Input
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="text-3xl font-bold tracking-tight border-none px-0 shadow-none focus-visible:ring-0 h-auto w-auto min-w-0 bg-transparent flex-shrink"
                  />
                  <div className="flex items-center gap-2 flex-shrink-0">
                    <div className="flex items-center gap-1.5 bg-blue-50 text-blue-700 dark:bg-blue-900/30 dark:text-blue-300 rounded-md px-2.5 py-0.5 text-xs font-medium border border-blue-200 dark:border-blue-800">
                      <IconFileText className="w-3 h-3" />
                      Drafting
                    </div>
                    <span className="text-xs text-muted-foreground ml-2 whitespace-nowrap">
                      Last edited 10m ago
                    </span>
                  </div>
                </div>
              </div>
            </div>

            {/* Editor Content Area */}
            <div className="flex-1 overflow-hidden">
              <Editor />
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
          defaultSize={20}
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
          <MetadataPanel onClose={() => rightPanelRef.current?.collapse()} />
        </ResizablePanel>
      </ResizablePanelGroup>
    </div>
  );
}