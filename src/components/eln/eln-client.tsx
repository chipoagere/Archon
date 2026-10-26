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
  IconHistory,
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
import { MetadataPanel } from "@/src/components/eln/metadata-panel";
import { FinalizeNotebookDialog } from "@/src/components/eln/finalize-notebook-dialog";
import { TreeView, type TreeDataItem } from "@/components/tree-view";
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
import { getDesktopBridge, shouldQueueOffline } from "@/src/lib/offline/bridge";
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
import { DocumentStartScreen } from "@/src/components/eln/document-start-screen";
import {
  TemplateGallery,
  type GallerySelection,
  type OrgTemplateSummary,
} from "@/src/components/eln/template-gallery";
import {
  DocumentHistoryPanel,
  type VersionSummary,
} from "@/src/components/eln/document-history-panel";
import { createDocumentAction, type DocumentSource } from "@/src/lib/actions/notebook-templates";
import type { LibraryTemplate } from "@/src/lib/templates";

interface ELNClientProps {
  initialProjects: Project[];
  initialNotebooks: Notebook[];
  orgSlug: string;
  initialProjectId: string | null;
  initialEntryId?: string;
  initialFolderId?: string;
  orgTemplates?: OrgTemplateSummary[];
}

const truncateName = (name: string, max: number = 24) => {
    return name.length > max ? `${name.substring(0, max)}...` : name;
};

function HeaderActions({
  isSaving,
  onSave,
  onFinalize,
  onToggleHistory,
  onNewDocument,
  hasActiveEntry,
  isPreviewing,
}: {
  isSaving?: boolean;
  onSave: () => void;
  onFinalize: () => void;
  onToggleHistory: () => void;
  onNewDocument: () => void;
  hasActiveEntry: boolean;
  isPreviewing: boolean;
}) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => { setMounted(true); }, []);
  if (!mounted) return null;
  const container = document.getElementById("header-actions");
  if (!container) return null;
  return createPortal(
    <div className="flex items-center gap-2">
      <Button variant="ghost" size="sm" className="h-8 gap-2" onClick={onNewDocument}>
        <IconPlus className="h-4 w-4" />
        New
      </Button>
      {hasActiveEntry && (
        <>
          <Button variant="ghost" size="sm" className="h-8 gap-2" onClick={onToggleHistory}>
            <IconHistory className="h-4 w-4" />
            History
          </Button>
          <Button
            variant="outline"
            size="sm"
            className="h-8 gap-2"
            onClick={onSave}
            disabled={isSaving || isPreviewing}
          >
            {isSaving ? "Saving..." : "Save Draft"}
          </Button>
          <Button
            size="sm"
            className="h-8 gap-2 bg-primary text-primary-foreground shadow-sm"
            onClick={onFinalize}
            disabled={isPreviewing}
          >
            Finalize
          </Button>
        </>
      )}
    </div>,
    container,
  );
}

export function ELNClient({ initialProjects, initialNotebooks, orgSlug, initialProjectId, initialEntryId, initialFolderId, orgTemplates = [] }: ELNClientProps) {
  const router = useRouter();
  const [projects] = React.useState(initialProjects);
  const [notebooks, setNotebooks] = React.useState(initialNotebooks);
  const [selectedProjectId] = React.useState(initialProjectId || "");
  const [activeEntry, setActiveEntry] = React.useState<Notebook | null>(null);
  const [editorContent, setEditorContent] = React.useState<SerializedEditorState | null>(null);
  const [showSignDialog, setShowSignDialog] = React.useState(false);
  
  const [date, setDate] = React.useState<Date | undefined>(new Date());
  const [title, setTitle] = React.useState("Welcome to Archon");
  const [isFinalized, setIsFinalized] = React.useState(false);
  const [isSaving, setIsSaving] = React.useState(false);

  // Rename Dialog State
  const [renameDialogOpen, setRenameDialogOpen] = React.useState(false);
  const [itemToRename, setItemToRename] = React.useState<{ id: string; title: string; type: "FOLDER" | "ENTRY" } | null>(null);

  // Template gallery and document creation
  const [galleryOpen, setGalleryOpen] = React.useState(false);
  const [isCreating, setIsCreating] = React.useState(false);

  // Version history. `previewVersion` is non-null while an older version is
  // shown in the editor — the document itself is untouched, so every write path
  // is disabled until the preview is dismissed.
  const [historyOpen, setHistoryOpen] = React.useState(false);
  const [previewVersion, setPreviewVersion] = React.useState<VersionSummary | null>(null);
  const [liveContent, setLiveContent] = React.useState<SerializedEditorState | null>(null);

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

  const openEntry = React.useCallback((entry: Notebook) => {
    setActiveEntry(entry);
    setTitle(entry.title);
    setIsFinalized(entry.status === "FINALIZED");
    setDate(new Date(entry.createdAt));
    setPreviewVersion(null);
    setHistoryOpen(false);
    try {
      setEditorContent(entry.content ? JSON.parse(entry.content) : null);
    } catch {
      setEditorContent(null);
    }
    router.replace(`/${orgSlug}/eln?projectId=${selectedProjectId}&entryId=${entry.id}`, { scroll: false });
  }, [orgSlug, router, selectedProjectId]);

  const handleSelectItem = (item: TreeDataItem | undefined) => {
    if (!item) return;
    const entry = notebooks.find(n => n.id === item.id);
    if (entry && entry.type === "ENTRY") openEntry(entry);
  };

  const handleOpenDocumentById = (id: string) => {
    const entry = notebooks.find(n => n.id === id);
    if (entry) openEntry(entry);
  };

  /**
   * Create a document from a blank page, a library template, or one of the
   * organization's own templates, then open it.
   */
  const handleCreateDocument = async (source: DocumentSource) => {
    if (!selectedProjectId) {
      toast.error("Create a project first", {
        description: "Documents live inside a project.",
      });
      return;
    }

    setIsCreating(true);
    const result = await createDocumentAction({
      projectId: selectedProjectId,
      orgSlug,
      source,
    });
    setIsCreating(false);

    if (!("success" in result) || !result.success) {
      toast.error((result as { error?: string }).error ?? "Failed to create document");
      return;
    }

    const created = result.data as unknown as Notebook;
    setNotebooks((prev) => [created, ...prev]);
    setGalleryOpen(false);
    openEntry(created);
    toast.success(source.kind === "blank" ? "Blank document created" : "Document created from template");
  };

  const handleGallerySelection = (selection: GallerySelection) => {
    if (selection.kind === "blank") return void handleCreateDocument({ kind: "blank" });
    if (selection.kind === "library")
      return void handleCreateDocument({ kind: "library", templateId: selection.template.id });
    return void handleCreateDocument({ kind: "organization", templateId: selection.template.id });
  };

  const handleUseFeaturedTemplate = (template: LibraryTemplate) =>
    void handleCreateDocument({ kind: "library", templateId: template.id });

  const handleNewItem = async (type: "FOLDER" | "ENTRY", parentId: string | null = null) => {
    if (!selectedProjectId) return;

    // Entries go through createDocumentAction so a blank page created from the
    // tree gets the same starting content and version-1 snapshot as one created
    // from the start screen.
    if (type === "ENTRY") {
      setIsCreating(true);
      const created = await createDocumentAction({
        projectId: selectedProjectId,
        orgSlug,
        source: { kind: "blank" },
        parentId,
      });
      setIsCreating(false);

      if (!("success" in created) || !created.success) {
        toast.error((created as { error?: string }).error ?? "Failed to create entry");
        return;
      }
      const entry = created.data as unknown as Notebook;
      setNotebooks((prev) => [entry, ...prev]);
      openEntry(entry);
      toast.success("Entry created");
      return;
    }

    const folderArgs = {
      title: "New Folder",
      type: "FOLDER" as const,
      projectId: selectedProjectId,
      parentId,
      orgSlug,
    };

    // Offline in the desktop app: queue it instead of letting the Server
    // Action call fail. It replays through this same action once the app is
    // back online (see OfflineSyncProvider), so it's audited normally at
    // sync time rather than right now — nothing is fabricated locally.
    if (shouldQueueOffline()) {
      await getDesktopBridge()?.outboxEnqueue("createNotebookAction", folderArgs);
      toast.info("You're offline — this folder will be created once you're back online");
      return;
    }

    const result = await createNotebookAction(folderArgs);
    if (result.success && result.data) {
        setNotebooks([result.data as Notebook, ...notebooks]);
        toast.success("Folder created");
    } else {
        toast.error((result as { error?: string }).error ?? "Failed to create folder");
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

  /** Show a stored version in the editor without touching the document. */
  const handlePreviewVersion = (content: string, version: VersionSummary) => {
      if (!previewVersion) setLiveContent(editorContent);
      try {
          setEditorContent(content ? JSON.parse(content) : null);
      } catch {
          setEditorContent(null);
      }
      setPreviewVersion(version);
  };

  const handleExitPreview = () => {
      if (!previewVersion) return;
      setEditorContent(liveContent);
      setPreviewVersion(null);
  };

  const handleVersionRestored = (content: string, restoredTitle: string) => {
      try {
          setEditorContent(content ? JSON.parse(content) : null);
      } catch {
          setEditorContent(null);
      }
      setTitle(restoredTitle);
      setPreviewVersion(null);
      setLiveContent(null);
      if (activeEntry) {
          const updated = { ...activeEntry, title: restoredTitle, content, updatedAt: new Date() } as Notebook;
          setActiveEntry(updated);
          setNotebooks((prev) => prev.map((n) => (n.id === activeEntry.id ? updated : n)));
      }
  };

  const handleSave = async () => {
      if (!activeEntry) return;
      if (previewVersion) {
          toast.error("You are previewing an older version", {
              description: "Return to the current version before saving.",
          });
          return;
      }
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

  // Reopening a finalized entry is an administrator override; it is audited as
  // such server-side. Finalizing goes through the signature dialog instead.
  const doReopen = async () => {
      if (!activeEntry) return;
      const result = await updateNotebookAction(activeEntry.id, {
          status: "DRAFT",
          orgSlug,
      });
      if (result.success) {
          setIsFinalized(false);
          const updated = result.data as Notebook;
          setNotebooks(notebooks.map(n => n.id === activeEntry.id ? updated : n));
          setActiveEntry(updated);
          toast.success("Entry reopened", {
              description: "This override has been recorded in the audit trail.",
          });
      } else {
          toast.error((result as any).error || "Failed to update entry");
      }
  };

  const handleFinalize = () => {
      if (!activeEntry) return;
      if (isFinalized) { doReopen(); return; }
      setShowSignDialog(true);
  };

  const handleSigned = () => {
      setIsFinalized(true);
      setActiveEntry(prev => prev ? { ...prev, status: "FINALIZED" } as Notebook : prev);
      setNotebooks(notebooks.map(n =>
          n.id === activeEntry?.id ? { ...n, status: "FINALIZED" } as Notebook : n
      ));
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
      <HeaderActions
        isSaving={isSaving}
        onSave={handleSave}
        onFinalize={handleFinalize}
        onToggleHistory={() => {
          setHistoryOpen((open) => {
            if (open) handleExitPreview();
            return !open;
          });
          rightPanelRef.current?.expand();
        }}
        onNewDocument={() => setGalleryOpen(true)}
        hasActiveEntry={!!activeEntry}
        isPreviewing={!!previewVersion}
      />

      <TemplateGallery
        open={galleryOpen}
        onOpenChange={setGalleryOpen}
        orgTemplates={orgTemplates}
        onSelect={handleGallerySelection}
        isCreating={isCreating}
      />

      {activeEntry && (
        <FinalizeNotebookDialog
          open={showSignDialog}
          onOpenChange={setShowSignDialog}
          orgSlug={orgSlug}
          notebookId={activeEntry.id}
          notebookTitle={title}
          content={editorContent ? JSON.stringify(editorContent) : undefined}
          onFinalized={handleSigned}
        />
      )}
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
          {!activeEntry ? (
            <DocumentStartScreen
              documents={notebooks}
              onNewBlank={() => void handleCreateDocument({ kind: "blank" })}
              onOpenGallery={() => setGalleryOpen(true)}
              onUseTemplate={handleUseFeaturedTemplate}
              onOpenDocument={handleOpenDocumentById}
              isCreating={isCreating}
              projectName={projects.find((p) => p.id === selectedProjectId)?.name}
            />
          ) : (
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
                // A version preview is a read-only view of stored text, so the
                // editor is remounted keyed on the version to load it cleanly
                // and edits are blocked while it is shown.
                readOnly={isFinalized || !!previewVersion}
                key={previewVersion ? `${activeEntry.id}:${previewVersion.id}` : activeEntry.id}
                editorSerializedState={editorContent || undefined}
                onSerializedChange={setEditorContent}
              />
            </div>
          </div>
          )}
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
          {historyOpen && activeEntry ? (
            <DocumentHistoryPanel
              notebookId={activeEntry.id}
              orgSlug={orgSlug}
              isFinalized={isFinalized}
              currentVersion={activeEntry.currentVersion}
              onPreview={handlePreviewVersion}
              onExitPreview={handleExitPreview}
              onRestored={handleVersionRestored}
              onClose={() => setHistoryOpen(false)}
            />
          ) : (
            <MetadataPanel isFinalized={isFinalized} onFinalizeChange={handleFinalize} onClose={() => rightPanelRef.current?.collapse()} activeEntry={activeEntry} />
          )}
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
