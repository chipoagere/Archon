"use client";

import * as React from "react";
import {
  IconFilePlus,
  IconTemplate,
  IconFileText,
  IconLock,
  IconSearch,
  IconLoader2,
} from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/src/lib/utils";
import { format } from "date-fns";
import { searchTemplates, type LibraryTemplate } from "@/src/lib/templates";
import type { Notebook } from "@/src/types";

/**
 * The landing state of the notebook — what you see when no document is open.
 *
 * Modelled on a document editor's start page: a row of ways to begin, then the
 * documents you already have. The featured strip is deliberately short; the
 * full catalog lives behind "Template library" so this screen stays scannable.
 */

/** Templates worth surfacing before the user searches for anything. */
const FEATURED_TEMPLATE_IDS = [
  "daily-lab-notebook-entry",
  "protocol-generic",
  "sop-master",
  "experiment-summary-report",
  "deviation-report",
  "capa-record",
];

export function DocumentStartScreen({
  documents,
  onNewBlank,
  onOpenGallery,
  onUseTemplate,
  onOpenDocument,
  isCreating,
  projectName,
}: {
  documents: Notebook[];
  onNewBlank: () => void;
  onOpenGallery: () => void;
  onUseTemplate: (template: LibraryTemplate) => void;
  onOpenDocument: (id: string) => void;
  isCreating?: boolean;
  projectName?: string;
}) {
  const [search, setSearch] = React.useState("");

  const featured = React.useMemo(() => {
    const all = searchTemplates("");
    return FEATURED_TEMPLATE_IDS.map((id) => all.find((t) => t.id === id)).filter(
      (t): t is LibraryTemplate => Boolean(t),
    );
  }, []);

  const entries = React.useMemo(
    () =>
      documents
        .filter((d) => d.type === "ENTRY")
        .sort(
          (a, b) =>
            new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime(),
        ),
    [documents],
  );

  const visible = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return entries;
    return entries.filter((d) => d.title.toLowerCase().includes(q));
  }, [entries, search]);

  return (
    <ScrollArea className="h-full">
      <div className="mx-auto max-w-5xl px-8 py-10 space-y-10">
        <header className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Start a new document</h1>
          <p className="text-sm text-muted-foreground">
            {projectName ? `In ${projectName}. ` : ""}Begin from a blank page or from a
            standardized form.
          </p>
        </header>

        <section className="space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4">
            <StartCard
              onClick={onNewBlank}
              disabled={isCreating}
              label="Blank"
              caption="Empty document"
              accent
            >
              <IconFilePlus className="h-7 w-7" />
            </StartCard>

            <StartCard
              onClick={onOpenGallery}
              disabled={isCreating}
              label="Template library"
              caption="Browse and search"
            >
              <IconTemplate className="h-7 w-7" />
            </StartCard>

            {featured.slice(0, 6).map((t) => (
              <StartCard
                key={t.id}
                onClick={() => onUseTemplate(t)}
                disabled={isCreating}
                label={t.title}
                caption={t.framework ?? t.category}
                preview={t}
              >
                <IconFileText className="h-7 w-7" />
              </StartCard>
            ))}
          </div>

          <div className="flex justify-end">
            <Button variant="ghost" size="sm" className="text-xs" onClick={onOpenGallery}>
              Browse all templates
            </Button>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex items-center justify-between gap-4">
            <h2 className="text-sm font-semibold">Documents</h2>
            <div className="relative w-64">
              <IconSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search documents"
                className="pl-8 h-8 text-xs"
              />
            </div>
          </div>

          {visible.length === 0 ? (
            <div className="rounded-lg border border-dashed py-16 text-center">
              <p className="text-sm text-muted-foreground">
                {entries.length === 0
                  ? "No documents in this project yet."
                  : "No documents match that search."}
              </p>
            </div>
          ) : (
            <div className="rounded-lg border divide-y">
              {visible.map((d) => {
                const finalized = d.status === "FINALIZED";
                return (
                  <button
                    key={d.id}
                    type="button"
                    onClick={() => onOpenDocument(d.id)}
                    className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-muted/50 transition-colors"
                  >
                    <div
                      className={cn(
                        "h-8 w-8 rounded flex items-center justify-center shrink-0",
                        finalized
                          ? "bg-muted text-muted-foreground"
                          : "bg-primary/10 text-primary",
                      )}
                    >
                      {finalized ? (
                        <IconLock className="h-4 w-4" />
                      ) : (
                        <IconFileText className="h-4 w-4" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="text-sm font-medium truncate">{d.title}</div>
                      <div className="text-xs text-muted-foreground">
                        Edited {format(new Date(d.updatedAt), "MMM d, yyyy 'at' HH:mm")}
                      </div>
                    </div>
                    {finalized && (
                      <Badge variant="secondary" className="text-[10px] shrink-0">
                        Read-only
                      </Badge>
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </ScrollArea>
  );
}

function StartCard({
  children,
  label,
  caption,
  onClick,
  disabled,
  accent,
  preview,
}: {
  children: React.ReactNode;
  label: string;
  caption: string;
  onClick: () => void;
  disabled?: boolean;
  accent?: boolean;
  preview?: LibraryTemplate;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={preview ? preview.description : undefined}
      className={cn(
        "group flex flex-col rounded-lg border overflow-hidden text-left transition-all",
        "hover:border-primary hover:shadow-sm disabled:opacity-60 disabled:pointer-events-none",
      )}
    >
      <div
        className={cn(
          "aspect-[4/3] flex items-center justify-center border-b",
          accent
            ? "bg-primary/5 text-primary"
            : "bg-muted/40 text-muted-foreground group-hover:text-foreground",
        )}
      >
        {disabled ? <IconLoader2 className="h-6 w-6 animate-spin" /> : children}
      </div>
      <div className="px-3 py-2.5 min-w-0">
        <div className="text-xs font-medium truncate">{label}</div>
        <div className="text-[11px] text-muted-foreground truncate">{caption}</div>
      </div>
    </button>
  );
}
