"use client";

import * as React from "react";
import {
  IconSearch,
  IconBook,
  IconArchive,
  IconTrash,
  IconLock,
  IconEye,
} from "@tabler/icons-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
  CardDescription,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { format } from "date-fns";
import { deleteArchivedNotebookAction } from "@/src/lib/actions/notebook-archives";
import { ArchiveReader } from "@/src/components/notebooks/archive-reader";
import type { Notebook, Project, User } from "@/src/types";

type ArchivedNotebook = Notebook & { creator: User | null; project: Project };

export function ArchivesView({
  notebooks: initialNotebooks,
  orgSlug,
  isAdmin = false,
}: {
  notebooks: ArchivedNotebook[];
  orgSlug: string;
  isAdmin?: boolean;
}) {
  const [notebooks, setNotebooks] = React.useState(initialNotebooks);
  const [search, setSearch] = React.useState("");
  const [readingId, setReadingId] = React.useState<string | null>(null);

  const grouped = React.useMemo(() => {
    const lower = search.toLowerCase();
    const filtered = search
      ? notebooks.filter(
          (n) =>
            n.title.toLowerCase().includes(lower) ||
            (n.tags as string[])?.some((t) => t.toLowerCase().includes(lower)),
        )
      : notebooks;

    return filtered.reduce<Record<string, ArchivedNotebook[]>>((acc, n) => {
      const key = n.project?.name ?? "No Project";
      if (!acc[key]) acc[key] = [];
      acc[key].push(n);
      return acc;
    }, {});
  }, [notebooks, search]);

  const handleDelete = async (id: string) => {
    const result = await deleteArchivedNotebookAction(id, orgSlug);
    if (result.success) {
      setNotebooks((prev) => prev.filter((n) => n.id !== id));
      toast.success("Notebook permanently deleted");
    } else {
      toast.error(result.error ?? "Failed to delete");
    }
  };

  const totalCount = Object.values(grouped).flat().length;

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <div className="flex items-center gap-3">
        <div className="p-2 rounded-md bg-muted text-muted-foreground">
          <IconArchive className="h-5 w-5" />
        </div>
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">Archives</h1>
          <p className="text-sm text-muted-foreground">
            Finalized entries, held read-only for long-term retention. Open a record to
            read it and the signature bound to it.
          </p>
        </div>
      </div>

      <div className="relative w-full sm:w-64">
        <IconSearch className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder="Search archives..."
          className="pl-9 h-9"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {totalCount === 0 ? (
        <div className="text-center py-12 text-muted-foreground">
          {notebooks.length === 0
            ? "No archived entries yet. Finalized notebook entries can be archived here."
            : "No archives match your search."}
        </div>
      ) : (
        <div className="space-y-8">
          {Object.entries(grouped).map(([projectName, entries]) => (
            <div key={projectName} className="space-y-3">
              <h2 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider">
                {projectName}
              </h2>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {entries.map((n) => (
                  <Card
                    key={n.id}
                    role="button"
                    tabIndex={0}
                    onClick={() => setReadingId(n.id)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") {
                        e.preventDefault();
                        setReadingId(n.id);
                      }
                    }}
                    className="shadow-none border-muted/60 hover:bg-muted/30 hover:border-primary/40 transition-colors cursor-pointer"
                  >
                    <CardHeader className="pb-3">
                      <div className="flex items-start justify-between">
                        <div className="flex items-start gap-3">
                          <div className="p-2 rounded-md bg-muted text-muted-foreground">
                            <IconBook className="h-5 w-5" />
                          </div>
                          <div className="space-y-1">
                            <CardTitle className="text-sm">{n.title}</CardTitle>
                            <CardDescription className="text-xs">
                              Archived{" "}
                              {n.archivedAt
                                ? format(new Date(n.archivedAt), "PP")
                                : "—"}
                            </CardDescription>
                          </div>
                        </div>
                        <div
                          className="flex items-center gap-1"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-8 w-8"
                            title="Open (read-only)"
                            onClick={() => setReadingId(n.id)}
                          >
                            <IconEye className="h-4 w-4" />
                          </Button>
                          {isAdmin && (
                            <AlertDialog>
                              <AlertDialogTrigger asChild>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  className="h-8 w-8 text-destructive hover:text-destructive"
                                  title="Permanently delete (retention disposal)"
                                >
                                  <IconTrash className="h-4 w-4" />
                                </Button>
                              </AlertDialogTrigger>
                              <AlertDialogContent>
                                <AlertDialogHeader>
                                  <AlertDialogTitle>Permanently delete notebook?</AlertDialogTitle>
                                  <AlertDialogDescription>
                                    This will permanently delete &quot;{n.title}&quot; and cannot be undone. The notebook and all its data will be lost forever.
                                  </AlertDialogDescription>
                                </AlertDialogHeader>
                                <AlertDialogFooter>
                                  <AlertDialogCancel>Cancel</AlertDialogCancel>
                                  <AlertDialogAction
                                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                                    onClick={() => handleDelete(n.id)}
                                  >
                                    Delete permanently
                                  </AlertDialogAction>
                                </AlertDialogFooter>
                              </AlertDialogContent>
                            </AlertDialog>
                          )}
                        </div>
                      </div>
                    </CardHeader>
                    <CardContent>
                      <div className="flex items-center justify-between">
                        <div className="flex gap-2 flex-wrap">
                          <Badge variant="outline" className="text-xs gap-1">
                            <IconLock className="h-3 w-3" />
                            READ-ONLY
                          </Badge>
                          {(n.tags as string[])?.slice(0, 2).map((tag) => (
                            <Badge
                              key={tag}
                              variant="secondary"
                              className="text-xs"
                            >
                              {tag}
                            </Badge>
                          ))}
                        </div>
                        {n.creator && (
                          <span className="text-[10px] text-muted-foreground">
                            {n.creator.name}
                          </span>
                        )}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      <ArchiveReader
        notebookId={readingId}
        orgSlug={orgSlug}
        open={!!readingId}
        onOpenChange={(open) => !open && setReadingId(null)}
      />
    </div>
  );
}
