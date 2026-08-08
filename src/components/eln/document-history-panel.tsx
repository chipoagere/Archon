"use client";

import * as React from "react";
import {
  IconHistory,
  IconX,
  IconRestore,
  IconLoader2,
  IconLock,
  IconCheck,
} from "@tabler/icons-react";
import { toast } from "sonner";
import { format, formatDistanceToNow } from "date-fns";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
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
import { cn } from "@/src/lib/utils";
import {
  listNotebookVersionsAction,
  getNotebookVersionAction,
  restoreNotebookVersionAction,
} from "@/src/lib/actions/notebook-versions";

export interface VersionSummary {
  id: string;
  versionNumber: number;
  title: string | null;
  label: string | null;
  createdAt: string | Date;
  creator?: { id: string; name: string } | null;
}

/**
 * Version history for the open document.
 *
 * Selecting a version previews it in the editor without touching the stored
 * document; only "Restore this version" writes. Restoring is itself recorded
 * as a new version, so the action is reversible and the chain stays intact.
 */
export function DocumentHistoryPanel({
  notebookId,
  orgSlug,
  isFinalized,
  currentVersion,
  onPreview,
  onExitPreview,
  onRestored,
  onClose,
}: {
  notebookId: string;
  orgSlug: string;
  isFinalized: boolean;
  currentVersion?: number;
  /** Show a stored version in the editor, read-only. */
  onPreview: (content: string, version: VersionSummary) => void;
  onExitPreview: () => void;
  onRestored: (content: string, title: string) => void;
  onClose: () => void;
}) {
  const [versions, setVersions] = React.useState<VersionSummary[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [activeId, setActiveId] = React.useState<string | null>(null);
  const [busyId, setBusyId] = React.useState<string | null>(null);
  const [confirmRestore, setConfirmRestore] = React.useState<VersionSummary | null>(null);

  const load = React.useCallback(async () => {
    setLoading(true);
    const result = await listNotebookVersionsAction(notebookId, orgSlug);
    if ("error" in result) {
      setError(result.error ?? "Could not load history");
      setVersions([]);
    } else {
      setError(null);
      setVersions(result.data as unknown as VersionSummary[]);
    }
    setLoading(false);
  }, [notebookId, orgSlug]);

  React.useEffect(() => {
    void load();
  }, [load]);

  const handleSelect = async (version: VersionSummary) => {
    if (activeId === version.id) {
      setActiveId(null);
      onExitPreview();
      return;
    }

    setBusyId(version.id);
    const result = await getNotebookVersionAction(notebookId, version.id, orgSlug);
    setBusyId(null);

    if ("error" in result) {
      toast.error(result.error ?? "Could not load that version");
      return;
    }

    setActiveId(version.id);
    onPreview(result.data.content, version);
  };

  const handleRestore = async (version: VersionSummary) => {
    setBusyId(version.id);
    const result = await restoreNotebookVersionAction(notebookId, version.id, orgSlug);
    setBusyId(null);
    setConfirmRestore(null);

    if ("error" in result) {
      toast.error(result.error ?? "Could not restore that version");
      return;
    }

    setActiveId(null);
    onRestored(result.data.content, result.data.title);
    toast.success(`Restored version ${version.versionNumber}`, {
      description: "The previous text was saved as its own version first.",
    });
    void load();
  };

  return (
    <div className="flex flex-col h-full bg-background border-l">
      <div className="px-4 py-3 border-b flex items-center justify-between shrink-0">
        <div className="flex items-center gap-2">
          <IconHistory className="h-4 w-4 text-muted-foreground" />
          <span className="text-sm font-semibold">Version history</span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          onClick={() => {
            onExitPreview();
            onClose();
          }}
        >
          <IconX className="h-4 w-4" />
        </Button>
      </div>

      {activeId && (
        <div className="px-4 py-2 bg-amber-500/10 border-b text-xs flex items-center justify-between gap-2 shrink-0">
          <span className="text-amber-700 dark:text-amber-400">
            Previewing an older version
          </span>
          <Button
            variant="ghost"
            size="sm"
            className="h-6 text-xs"
            onClick={() => {
              setActiveId(null);
              onExitPreview();
            }}
          >
            Back to current
          </Button>
        </div>
      )}

      <ScrollArea className="flex-1">
        <div className="p-2">
          {loading ? (
            <div className="flex items-center justify-center py-12 text-muted-foreground">
              <IconLoader2 className="h-5 w-5 animate-spin" />
            </div>
          ) : error ? (
            <p className="text-xs text-destructive px-2 py-6 text-center">{error}</p>
          ) : versions.length === 0 ? (
            <p className="text-xs text-muted-foreground px-3 py-8 text-center leading-relaxed">
              No history yet. A version is recorded each time this document is saved.
            </p>
          ) : (
            <ol className="space-y-0.5">
              {versions.map((v, index) => {
                const isCurrent = index === 0;
                const isActive = activeId === v.id;
                return (
                  <li key={v.id}>
                    <div
                      className={cn(
                        "rounded-md px-3 py-2.5 cursor-pointer transition-colors group",
                        isActive ? "bg-muted" : "hover:bg-muted/60",
                      )}
                      onClick={() => void handleSelect(v)}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium tabular-nums">
                              v{v.versionNumber}
                            </span>
                            {isCurrent && (
                              <Badge
                                variant="secondary"
                                className="h-4 text-[9px] px-1.5 font-normal"
                              >
                                Current
                              </Badge>
                            )}
                            {v.label === "Finalized" && (
                              <IconLock className="h-3 w-3 text-muted-foreground" />
                            )}
                          </div>
                          <div className="text-[11px] text-muted-foreground mt-0.5">
                            {format(new Date(v.createdAt), "MMM d, yyyy 'at' HH:mm")}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {v.creator?.name ?? "Unknown"}
                            {v.label ? ` · ${v.label}` : ""}
                          </div>
                          {v.title && (
                            <div className="text-[11px] text-muted-foreground/80 truncate mt-0.5 italic">
                              {v.title}
                            </div>
                          )}
                        </div>

                        <div className="shrink-0 flex items-center">
                          {busyId === v.id ? (
                            <IconLoader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                          ) : isActive ? (
                            <IconCheck className="h-3.5 w-3.5 text-primary" />
                          ) : null}
                        </div>
                      </div>

                      {!isCurrent && !isFinalized && (
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-6 text-[11px] mt-1.5 -ml-2 opacity-0 group-hover:opacity-100 focus-visible:opacity-100 transition-opacity"
                          onClick={(e) => {
                            e.stopPropagation();
                            setConfirmRestore(v);
                          }}
                        >
                          <IconRestore className="h-3 w-3 mr-1" />
                          Restore this version
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </ScrollArea>

      {isFinalized && (
        <div className="px-4 py-3 border-t text-[11px] text-muted-foreground leading-relaxed shrink-0">
          This entry is finalized. Its content is bound to an electronic signature, so
          earlier versions can be viewed but not restored.
        </div>
      )}

      <AlertDialog
        open={!!confirmRestore}
        onOpenChange={(open) => !open && setConfirmRestore(null)}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Restore version {confirmRestore?.versionNumber}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              The document will be replaced with the text from{" "}
              {confirmRestore
                ? formatDistanceToNow(new Date(confirmRestore.createdAt), {
                    addSuffix: true,
                  })
                : ""}
              . The current text is saved as its own version first, so this can be undone,
              and the restore is recorded in the audit trail.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => confirmRestore && void handleRestore(confirmRestore)}
            >
              Restore
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
