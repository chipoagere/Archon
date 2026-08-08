"use client";

import * as React from "react";
import {
  IconSearch,
  IconFilePlus,
  IconLoader2,
  IconX,
  IconChevronRight,
  IconBuildingBank,
} from "@tabler/icons-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/src/lib/utils";
import {
  TEMPLATE_CATEGORIES,
  searchTemplates,
  listFrameworks,
  type LibraryTemplate,
  type TemplateCategory,
} from "@/src/lib/templates";

export interface OrgTemplateSummary {
  id: string;
  title: string;
  projectName?: string | null;
  creatorName?: string | null;
}

export type GallerySelection =
  | { kind: "blank" }
  | { kind: "library"; template: LibraryTemplate }
  | { kind: "organization"; template: OrgTemplateSummary };

type Filter = TemplateCategory | "All" | "Organization";

/**
 * The full template browser.
 *
 * Search is scored rather than filtered (see `searchTemplates`) so a query like
 * "audit" surfaces the audit report before the twenty templates that merely
 * mention an auditor. Filtering happens on the client because the whole
 * library is a static import — there is no round trip to make.
 */
export function TemplateGallery({
  open,
  onOpenChange,
  orgTemplates,
  onSelect,
  isCreating,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgTemplates: OrgTemplateSummary[];
  onSelect: (selection: GallerySelection) => void;
  isCreating?: boolean;
}) {
  const [query, setQuery] = React.useState("");
  const [filter, setFilter] = React.useState<Filter>("All");
  const [framework, setFramework] = React.useState<string | null>(null);
  const [preview, setPreview] = React.useState<LibraryTemplate | null>(null);

  const frameworks = React.useMemo(() => listFrameworks(), []);

  const results = React.useMemo(() => {
    if (filter === "Organization") return [];
    return searchTemplates(query, {
      category: filter,
      framework: framework ?? undefined,
    });
  }, [query, filter, framework]);

  const orgResults = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return orgTemplates;
    return orgTemplates.filter((t) => t.title.toLowerCase().includes(q));
  }, [orgTemplates, query]);

  const showOrg = filter === "All" || filter === "Organization";

  // Reset transient state whenever the dialog is reopened, so it never appears
  // mid-search from a previous session.
  React.useEffect(() => {
    if (open) {
      setQuery("");
      setFilter("All");
      setFramework(null);
      setPreview(null);
    }
  }, [open]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* `sm:max-w-6xl`, not `max-w-6xl`: DialogContent's base classes include
          `sm:max-w-sm`, which is a separate tailwind-merge group and therefore
          wins above 640px — the dialog would collapse to 24rem. */}
      <DialogContent className="sm:max-w-6xl w-[calc(100vw-3rem)] h-[85vh] p-0 gap-0 flex flex-col overflow-hidden">
        <DialogHeader className="px-6 pt-6 pb-4 space-y-4 shrink-0">
          <div>
            <DialogTitle className="text-xl">Template library</DialogTitle>
            <DialogDescription>
              Standardized forms for compliance, protocols, procedures, validation and
              reporting. Search by name, framework, clause or keyword.
            </DialogDescription>
          </div>

          <div className="relative">
            <IconSearch className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <Input
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search templates — try “ISO 17025”, “deviation”, “PCR”, “validation”…"
              className="pl-9 pr-9 h-10"
            />
            {query && (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                aria-label="Clear search"
              >
                <IconX className="h-4 w-4" />
              </button>
            )}
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <FilterChip active={filter === "All"} onClick={() => setFilter("All")}>
              All
            </FilterChip>
            {TEMPLATE_CATEGORIES.map((c) => (
              <FilterChip key={c} active={filter === c} onClick={() => setFilter(c)}>
                {c}
              </FilterChip>
            ))}
            <FilterChip
              active={filter === "Organization"}
              onClick={() => setFilter("Organization")}
            >
              My organization ({orgTemplates.length})
            </FilterChip>
          </div>

          {filter !== "Organization" && frameworks.length > 0 && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] uppercase tracking-wider text-muted-foreground mr-1">
                Framework
              </span>
              <FilterChip active={!framework} onClick={() => setFramework(null)} subtle>
                Any
              </FilterChip>
              {frameworks.map((f) => (
                <FilterChip
                  key={f}
                  active={framework === f}
                  onClick={() => setFramework(framework === f ? null : f)}
                  subtle
                >
                  {f}
                </FilterChip>
              ))}
            </div>
          )}
        </DialogHeader>

        <Separator />

        <div className="flex-1 flex min-h-0">
          <ScrollArea className="flex-1">
            <div className="p-6 space-y-6">
              <button
                type="button"
                disabled={isCreating}
                onClick={() => onSelect({ kind: "blank" })}
                className="w-full flex items-center gap-4 rounded-lg border border-dashed p-4 text-left hover:border-primary hover:bg-muted/40 transition-colors disabled:opacity-60"
              >
                <div className="h-10 w-10 rounded-md bg-primary/10 text-primary flex items-center justify-center shrink-0">
                  <IconFilePlus className="h-5 w-5" />
                </div>
                <div className="min-w-0">
                  <div className="font-medium text-sm">Blank document</div>
                  <div className="text-xs text-muted-foreground">
                    Start from an empty page.
                  </div>
                </div>
              </button>

              {showOrg && orgResults.length > 0 && (
                <section className="space-y-3">
                  <SectionHeading
                    icon={<IconBuildingBank className="h-3.5 w-3.5" />}
                    title="Your organization's templates"
                    count={orgResults.length}
                  />
                  <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                    {orgResults.map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        disabled={isCreating}
                        onClick={() => onSelect({ kind: "organization", template: t })}
                        className="text-left rounded-lg border p-4 hover:border-primary hover:bg-muted/40 transition-colors disabled:opacity-60"
                      >
                        <div className="font-medium text-sm line-clamp-2">{t.title}</div>
                        <div className="text-xs text-muted-foreground mt-1.5">
                          {t.projectName ?? "—"}
                          {t.creatorName ? ` · ${t.creatorName}` : ""}
                        </div>
                      </button>
                    ))}
                  </div>
                </section>
              )}

              {filter !== "Organization" && (
                <section className="space-y-3">
                  <SectionHeading
                    title={
                      query.trim()
                        ? `Results for “${query.trim()}”`
                        : filter === "All"
                          ? "All templates"
                          : filter
                    }
                    count={results.length}
                  />

                  {results.length === 0 ? (
                    <div className="text-sm text-muted-foreground py-10 text-center">
                      No templates match that search.
                      {framework && " Try clearing the framework filter."}
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
                      {results.map((t) => (
                        <TemplateCard
                          key={t.id}
                          template={t}
                          selected={preview?.id === t.id}
                          disabled={isCreating}
                          onPreview={() => setPreview(t)}
                          onUse={() => onSelect({ kind: "library", template: t })}
                        />
                      ))}
                    </div>
                  )}
                </section>
              )}
            </div>
          </ScrollArea>

          {preview && (
            <>
              <Separator orientation="vertical" />
              <aside className="w-[340px] shrink-0 flex flex-col bg-muted/20">
                <div className="p-4 border-b flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm">{preview.title}</div>
                    {preview.framework && (
                      <div className="text-xs text-muted-foreground mt-0.5">
                        {preview.framework}
                        {preview.clause ? ` · ${preview.clause}` : ""}
                      </div>
                    )}
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 shrink-0"
                    onClick={() => setPreview(null)}
                  >
                    <IconX className="h-4 w-4" />
                  </Button>
                </div>

                <ScrollArea className="flex-1">
                  <div className="p-4 space-y-4">
                    <p className="text-xs text-muted-foreground leading-relaxed">
                      {preview.description}
                    </p>

                    <div>
                      <div className="text-[11px] uppercase tracking-wider text-muted-foreground mb-2">
                        Sections ({preview.sections.length})
                      </div>
                      <ol className="space-y-1.5">
                        {preview.sections.map((s, i) => (
                          <li key={s.heading} className="text-xs flex gap-2">
                            <span className="text-muted-foreground tabular-nums w-4 shrink-0">
                              {i + 1}.
                            </span>
                            <span>{s.heading}</span>
                          </li>
                        ))}
                      </ol>
                    </div>

                    <div className="flex flex-wrap gap-1">
                      {preview.tags.map((tag) => (
                        <Badge key={tag} variant="secondary" className="text-[10px] font-normal">
                          {tag}
                        </Badge>
                      ))}
                    </div>
                  </div>
                </ScrollArea>

                <div className="p-4 border-t">
                  <Button
                    className="w-full"
                    disabled={isCreating}
                    onClick={() => onSelect({ kind: "library", template: preview })}
                  >
                    {isCreating ? (
                      <IconLoader2 className="h-4 w-4 mr-2 animate-spin" />
                    ) : null}
                    Use this template
                  </Button>
                </div>
              </aside>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

function SectionHeading({
  title,
  count,
  icon,
}: {
  title: string;
  count: number;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex items-center gap-2">
      {icon}
      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
        {title}
      </h3>
      <span className="text-[11px] text-muted-foreground tabular-nums">{count}</span>
    </div>
  );
}

function FilterChip({
  active,
  onClick,
  children,
  subtle,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
  subtle?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "rounded-full border px-3 py-1 transition-colors",
        subtle ? "text-[11px]" : "text-xs",
        active
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-background hover:bg-muted text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/**
 * Clicking the card creates the document, which is what a template gallery is
 * for. Preview is a separate, always-visible control — an action hidden behind
 * hover reads as a card that does nothing.
 */
function TemplateCard({
  template,
  selected,
  disabled,
  onPreview,
  onUse,
}: {
  template: LibraryTemplate;
  selected: boolean;
  disabled?: boolean;
  onPreview: () => void;
  onUse: () => void;
}) {
  return (
    <div
      role="button"
      tabIndex={0}
      aria-disabled={disabled}
      onClick={() => !disabled && onUse()}
      onKeyDown={(e) => {
        if (!disabled && (e.key === "Enter" || e.key === " ")) {
          e.preventDefault();
          onUse();
        }
      }}
      className={cn(
        "rounded-lg border p-4 flex flex-col gap-2 transition-colors cursor-pointer",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
        disabled && "opacity-60 pointer-events-none",
        selected ? "border-primary bg-muted/40" : "hover:border-primary hover:bg-muted/30",
      )}
    >
      <div className="font-medium text-sm leading-snug line-clamp-2">{template.title}</div>

      {template.framework && (
        <Badge variant="outline" className="text-[10px] font-normal w-fit">
          {template.framework}
        </Badge>
      )}

      <p className="text-xs text-muted-foreground line-clamp-3 flex-1">
        {template.description}
      </p>

      <div className="flex items-center justify-between pt-1">
        <span className="text-[10px] text-muted-foreground">
          {template.sections.length} sections
        </span>
        <div className="flex items-center gap-1">
          <Button
            size="sm"
            variant="ghost"
            className="h-7 text-xs text-muted-foreground"
            onClick={(e) => {
              e.stopPropagation();
              onPreview();
            }}
          >
            Preview
          </Button>
          <Button
            size="sm"
            variant="secondary"
            className="h-7 text-xs"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              onUse();
            }}
          >
            Use
            <IconChevronRight className="h-3 w-3 ml-0.5" />
          </Button>
        </div>
      </div>
    </div>
  );
}
