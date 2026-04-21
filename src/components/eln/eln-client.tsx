"use client";

import * as React from "react";
import Link from "next/link";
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
  IconDots,
  IconTrash,
  IconEdit,
  IconArrowsMove,
  IconHome,
  IconPencil,
} from "@tabler/icons-react";

import {
  ResizableHandle,
  ResizablePanel,
  ResizablePanelGroup,
} from "@/components/ui/resizable";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import dynamic from "next/dynamic";
const Editor = dynamic(
  () => import("@/components/blocks/editor-x/editor").then((mod) => mod.Editor),
  { ssr: false }
);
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubTrigger,
  DropdownMenuSubContent,
  DropdownMenuPortal,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Project, Notebook, User } from "@/src/types";
import { buildNotebookTree, ExtendedTreeDataItem } from "@/src/lib/utils/tree";
import { createNotebookAction, deleteNotebookAction, updateNotebookAction, moveNotebookAction } from "@/src/lib/actions/notebooks";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import { EditProjectDialog } from "@/src/components/projects/edit-project-dialog";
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
import { RenameItemDialog } from "@/src/components/eln/rename-item-dialog";
import { SerializedEditorState } from "lexical";

interface ELNClientProps {
  initialProjects: Project[];
  initialNotebooks: Notebook[];
  orgSlug: string;
  initialProjectId: string | null;
  initialEntryId?: string;
  initialFolderId?: string;
}

const truncateName = (name: string, max: number = 24) => {
    return name.length > max ? `${name.substring(0, max)}...` : name;
};

function HeaderActions({ isSaving, onSave, onFinalize }: { isSaving?: boolean; onSave: () => void; onFinalize: () => void }) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;
  const container = document.getElementById("header-actions");
  if (!container) return null;
  return createPortal(
    <div className="flex items-center gap-2">
      <Button variant="outline" size="sm" className="h-8 gap-2" onClick={onSave} disabled={isSaving}>
        {isSaving ? "Saving..." : "Save Draft"}
      </Button>
      <Button size="sm" className="h-8 gap-2 bg-primary text-primary-foreground shadow-sm" onClick={onFinalize}>
        Finalize
      </Button>
    </div>,
    container,
  );
}

export function ELNClient({ initialProjects, initialNotebooks, orgSlug, initialProjectId, initialEntryId, initialFolderId }: ELNClientProps) {
  const router = useRouter();
  const [projects] = React.useState(initialProjects);
  const [notebooks, setNotebooks] = React.useState(initialNotebooks);
  const [selectedProjectId] = React.useState(initialProjectId || "");
  const [activeEntry, setActiveEntry] = React.useState<Notebook | null>(null);
  const [editorContent, setEditorContent] = React.useState<SerializedEditorState | null>(null);
  const [showFinalizeConfirm, setShowFinalizeConfirm] = React.useState(false);
  
  const [date, setDate] = React.useState<Date | undefined>(new Date());
  const [title, setTitle] = React.useState("Welcome to Archon");
  const [isFinalized, setIsFinalized] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);

  // Rename Dialog State
  const [renameDialogOpen, setRenameDialogOpen] = React.useState(false);
  const [itemToRename, setItemToRename] = React.useState<{ id: string; title: string; type: "FOLDER" | "ENTRY" } | null>(null);

  // Auto-load entry from URL
  React.useEffect(() => {
    if (initialEntryId) {
      const entry = notebooks.find(n => n.id === initialEntryId);
      if (entry && entry.type === "ENTRY") {
        setActiveEntry(entry);
        setTitle(entry.title);
        setIsFinalized(entry.status === "FINALIZED");
        setDate(new Date(entry.createdAt));
        try {
          setEditorContent(entry.content ? JSON.parse(entry.content) : null);
        } catch (e) {
          setEditorContent(null);
        }
      }
    }
  }, [initialEntryId, notebooks]);

  const handleSelectItem = (item: TreeDataItem | undefined) => {
    if (!item) return;
    const entry = notebooks.find(n => n.id === item.id);
    if (entry && entry.type === "ENTRY") {
      setActiveEntry(entry);
      setTitle(entry.title);
      setIsFinalized(entry.status === "FINALIZED");
      setDate(new Date(entry.createdAt));
      try {
        setEditorContent(entry.content ? JSON.parse(entry.content) : null);
      } catch (e) {
        setEditorContent(null);
      }
      router.replace(`/${orgSlug}/eln?projectId=${selectedProjectId}&entryId=${item.id}`, { scroll: false });
    }
  };

  const handleNewItem = async (type: "FOLDER" | "ENTRY", parentId: string | null = null) => {
    if (!selectedProjectId) return;
    const result = await createNotebookAction({
      title: type === "FOLDER" ? "New Folder" : "Untitled Entry",
      type,
      projectId: selectedProjectId,
      parentId,
      orgSlug,
    });
    if (result.success && result.data) {
        const newItem = result.data as Notebook;
        setNotebooks([newItem, ...notebooks]);
        if (type === "ENTRY") {
          setActiveEntry(newItem);
          setTitle(newItem.title);
          setDate(new Date(newItem.createdAt));
          setEditorContent(null);
          setIsFinalized(false);
        }
        toast.success(`${type === "FOLDER" ? "Folder" : "Entry"} created`);
    }
  };

  const handleMoveNotebook = async (id: string, targetParentId: string | null) => {
    if (id === targetParentId) return;
    const result = await moveNotebookAction(id, targetParentId, orgSlug);
    if (result.success) {
        setNotebooks(notebooks.map(n => n.id === id ? { ...n, parentId: targetParentId, updatedAt: new Date() } : n));
        toast.success("Item moved");
    } else {
        toast.error(result.error || "Failed to move item");
    }
  };

  const handleDelete = async (id: string) => {
      const result = await deleteNotebookAction(id, orgSlug);
      if (result.success) {
          setNotebooks(notebooks.filter(n => n.id !== id));
          if (activeEntry?.id === id) {
              setActiveEntry(null);
              setTitle("Welcome to Archon");
          }
          toast.success("Deleted successfully");
      }
  };

  const treeData = React.useMemo(() => {
    const rawTree = buildNotebookTree(notebooks);
    
    const injectActions = (items: ExtendedTreeDataItem[]): ExtendedTreeDataItem[] => {
        return items.map(item => ({
            ...item,
            draggable: true,
            droppable: item.type === "FOLDER",
            children: item.children ? injectActions(item.children as ExtendedTreeDataItem[]) : undefined,
            actions: (
                <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                        <Button variant="ghost" size="icon" className="h-6 w-6" onClick={(e) => e.stopPropagation()}>
                            <IconDots className="h-3.5 w-3.5" />
                        </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end" className="w-40">
                        {item.type === "FOLDER" && (
                            <>
                                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleNewItem("ENTRY", item.id); }}>
                                    New Entry
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleNewItem("FOLDER", item.id); }}>
                                    New Folder
                                </DropdownMenuItem>
                                <DropdownMenuSeparator />
                            </>
                        )}
                        <DropdownMenuItem onClick={(e) => {
                            e.stopPropagation();
                            setItemToRename({ id: item.id, title: item.name, type: item.type });
                            setRenameDialogOpen(true);
                        }}>
                            Rename
                        </DropdownMenuItem>
                        <DropdownMenuSub>
                            <DropdownMenuSubTrigger>
                                Move to
                            </DropdownMenuSubTrigger>
                            <DropdownMenuPortal>
                                <DropdownMenuSubContent className="max-h-60 overflow-y-auto">
                                    <DropdownMenuItem onClick={(e) => { e.stopPropagation(); handleMoveNotebook(item.id, null); }}>
                                        Root
                                    </DropdownMenuItem>
                                    {notebooks.filter(n => n.type === "FOLDER" && n.id !== item.id).map(f => (
                                        <DropdownMenuItem key={f.id} onClick={(e) => { e.stopPropagation(); handleMoveNotebook(item.id, f.id); }}>
                                            {f.title}
                                        </DropdownMenuItem>
                                    ))}
                                </DropdownMenuSubContent>
                            </DropdownMenuPortal>
                        </DropdownMenuSub>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem className="text-destructive" onClick={(e) => { e.stopPropagation(); handleDelete(item.id); }}>
                            Delete
                        </DropdownMenuItem>
                    </DropdownMenuContent>
                </DropdownMenu>
            )
        }));
    };
    
    return injectActions(rawTree);
  }, [notebooks, orgSlug, selectedProjectId, activeEntry?.id]);

  const handleSave = async () => {
      if (!activeEntry) return;
      setIsSaving(true);
      const result = await updateNotebookAction(activeEntry.id, {
          title,
          content: editorContent ? JSON.stringify(editorContent) : "",
          orgSlug
      });
      setIsSaving(false);
      if (result.success) {
          toast.success("Changes saved");
          const updated = result.data as Notebook;
          setNotebooks(notebooks.map(n => n.id === activeEntry.id ? updated : n));
          setActiveEntry(updated);
      } else {
          toast.error((result as any).error || "Failed to save");
      }
  };

  const doFinalize = async () => {
      if (!activeEntry) return;
      const newStatus = isFinalized ? "DRAFT" : "FINALIZED";
      const result = await updateNotebookAction(activeEntry.id, {
          status: newStatus as "DRAFT" | "FINALIZED",
          orgSlug,
          content: editorContent ? JSON.stringify(editorContent) : undefined
      });
      if (result.success) {
          setIsFinalized(!isFinalized);
          const updated = result.data as Notebook;
          setNotebooks(notebooks.map(n => n.id === activeEntry.id ? updated : n));
          setActiveEntry(updated);
          toast.success(isFinalized ? "Entry unlocked" : "Entry finalized successfully");
      } else {
          toast.error((result as any).error || "Failed to update entry");
      }
  };

  const handleFinalize = () => {
      if (!activeEntry) return;
      // Unlocking doesn't need a warning — only finalizing does
      if (isFinalized) { doFinalize(); return; }
      setShowFinalizeConfirm(true);
  };

  const leftPanelRef = React.useRef<ImperativePanelHandle>(null);
  const rightPanelRef = React.useRef<ImperativePanelHandle>(null);
  const [isLeftCollapsed, setIsLeftCollapsed] = React.useState(true);
  const [isRightCollapsed, setIsRightCollapsed] = React.useState(false);

  React.useEffect(() => {
    if (leftPanelRef.current) leftPanelRef.current.collapse();
  }, []);

  return (
    <div className="h-full w-full bg-background overflow-hidden">
      <HeaderActions isSaving={isSaving} onSave={handleSave} onFinalize={handleFinalize} />

      <AlertDialog open={showFinalizeConfirm} onOpenChange={setShowFinalizeConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Finalize this notebook entry?</AlertDialogTitle>
            <AlertDialogDescription>
              Finalizing will lock this entry and generate a tamper-evident record. You will not be able to edit it afterwards. This action should only be taken when the entry is complete and verified.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { setShowFinalizeConfirm(false); doFinalize(); }}>
              Yes, Finalize Entry
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <ResizablePanelGroup direction="horizontal">
        <ResizablePanel
          ref={leftPanelRef}
          defaultSize={20}
          minSize={15}
          maxSize={30}
          collapsible={true}
          collapsedSize={4}
          onCollapse={() => setIsLeftCollapsed(true)}
          onExpand={() => setIsLeftCollapsed(false)}
          className={cn("bg-muted/10 transition-all duration-300 ease-in-out", isLeftCollapsed && "min-w-[50px]")}
        >
          {isLeftCollapsed ? (
            <div className="flex flex-col items-center py-3 gap-4 h-full bg-background">
              <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground" onClick={() => leftPanelRef.current?.expand()}>
                <IconLayoutSidebarLeftExpand className="w-4 h-4" />
              </Button>
              <Separator className="w-8" />
              <Button variant="ghost" size="icon" className="h-9 w-9" onClick={() => leftPanelRef.current?.expand()}>
                <IconBook className="w-5 h-5 text-muted-foreground" />
              </Button>
            </div>
          ) : (
            <div className="flex flex-col h-full bg-background">
              <div className="p-3 border-b flex items-center justify-between">
                <span className="font-semibold text-sm pl-2 text-foreground">
                  Notebooks
                </span>
                <div className="flex gap-1 shrink-0">
                  <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => leftPanelRef.current?.collapse()}>
                    <IconLayoutSidebarLeftCollapse className="w-4 h-4" />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="ghost" size="icon" className="h-7 w-7"><IconPlus className="w-4 h-4" /></Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onClick={() => handleNewItem("ENTRY", null)}>Entry</DropdownMenuItem>
                      <DropdownMenuItem onClick={() => handleNewItem("FOLDER", null)}>Folder</DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </div>
              </div>

              <div className="flex-1 overflow-auto py-2">
                {treeData.length > 0 ? (
                    <TreeView
                        data={treeData}
                        onSelectChange={handleSelectItem}
                        initialSelectedItemId={activeEntry?.id}
                        onDocumentDrag={(source, target) => handleMoveNotebook(source.id, target.id || null)}
                        defaultLeafIcon={IconFileText}
                        defaultNodeIcon={IconFolder}
                        className="w-full"
                        indicatorClassName=""
                        leafClassName="ml-3"
                    />
                ) : (
                    <div className="flex flex-col items-center justify-center h-32 text-muted-foreground px-4 text-center opacity-50">
                        <p className="text-[10px] uppercase tracking-widest">Empty Project</p>
                    </div>
                )}
              </div>
            </div>
          )}
        </ResizablePanel>

        <ResizableHandle withHandle />

        <ResizablePanel defaultSize={60} minSize={30}>
          <div className="flex flex-col h-full bg-background">
            <div className="flex flex-col pt-3 px-6 pb-3 space-y-3 bg-background z-10 border-b">
              <div className="flex items-center justify-between text-xs text-muted-foreground">
                <div className="flex items-center gap-1.5 overflow-hidden font-medium">
                  <Link href={`/${orgSlug}/projects/${selectedProjectId}`} className="hover:text-foreground transition-colors shrink-0">
                    {projects.find(p => p.id === selectedProjectId)?.name || "Project"}
                  </Link>
                  <IconChevronRight className="w-3 h-3 shrink-0" />
                  <span className="text-foreground truncate">{activeEntry?.title || "Welcome"}</span>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <Popover>
                    <PopoverTrigger asChild disabled={isFinalized}>
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-xs font-normal hover:text-foreground disabled:opacity-100">
                        <IconCalendar className="mr-1.5 h-3.5 w-3.5" />
                        {date ? format(date, "PPP") : "Pick a date"}
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-auto p-0" align="end">
                      <Calendar mode="single" selected={date} onSelect={setDate} initialFocus />
                    </PopoverContent>
                  </Popover>
                  {isRightCollapsed && (
                    <Button variant="ghost" size="icon" className="h-6 w-6" onClick={() => rightPanelRef.current?.expand()}>
                      <IconLayoutSidebarRightExpand className="w-4 h-4" />
                    </Button>
                  )}
                </div>
              </div>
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
                    <Badge variant={isFinalized ? "secondary" : "default"} className="uppercase text-[10px] tracking-wider px-2 py-0.5">
                      {isFinalized ? <IconLock className="w-3 h-3 mr-1" /> : <IconFileText className="w-3 h-3 mr-1" />}
                      {isFinalized ? "Finalized" : "Draft"}
                    </Badge>
                    {activeEntry && (
                      <span className="text-[10px] text-muted-foreground ml-2 whitespace-nowrap tracking-tighter">
                        Edited {format(new Date(activeEntry.updatedAt), "MMM d, HH:mm")}
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </div>
            <div className="flex-1 overflow-hidden">
              <Editor 
                readOnly={isFinalized} 
                key={activeEntry?.id || "new"} 
                editorSerializedState={editorContent || undefined}
                onSerializedChange={setEditorContent}
              />
            </div>
          </div>
        </ResizablePanel>

        <ResizableHandle withHandle className={isRightCollapsed ? "hidden" : ""} />

        <ResizablePanel
          ref={rightPanelRef}
          defaultSize={30}
          minSize={15}
          maxSize={30}
          collapsible={true}
          onCollapse={() => setIsRightCollapsed(true)}
          onExpand={() => setIsRightCollapsed(false)}
          className={cn("transition-all duration-300 ease-in-out", isRightCollapsed && "min-w-[0px]")}
        >
          <MetadataPanel isFinalized={isFinalized} onFinalizeChange={handleFinalize} onClose={() => rightPanelRef.current?.collapse()} activeEntry={activeEntry} />
        </ResizablePanel>
      </ResizablePanelGroup>

      {itemToRename && (
        <RenameItemDialog
          item={itemToRename}
          orgSlug={orgSlug}
          open={renameDialogOpen}
          onOpenChange={setRenameDialogOpen}
          onSuccess={(newName) => {
            setNotebooks(notebooks.map(n => n.id === itemToRename.id ? { ...n, title: newName } : n));
            if (activeEntry?.id === itemToRename.id) {
              setTitle(newName);
            }
          }}
        />
      )}
    </div>
  );
}
