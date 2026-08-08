"use client";

import * as React from "react";
import { format as formatDate } from "date-fns";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  IconDownload,
  IconLoader2,
  IconSearch,
  IconSparkles,
  IconUpload,
  IconArrowsSort,
} from "@tabler/icons-react";
import { cn } from "@/src/lib/utils";
import {
  readDatasetAction,
  type DatasetContents,
} from "@/src/lib/actions/dataset-generate";

/**
 * Reads a stored dataset back inside the application.
 *
 * A dataset you can only download is a dataset nobody checks before sending it
 * on. This shows the rows, and — for generated datasets — the query that
 * produced them, so the extraction can be judged without leaving Archon.
 */
export function DatasetViewer({
  datasetId,
  orgSlug,
  open,
  onOpenChange,
}: {
  datasetId: string | null;
  orgSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [contents, setContents] = React.useState<DatasetContents | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [search, setSearch] = React.useState("");
  const [sort, setSort] = React.useState<{ index: number; dir: "asc" | "desc" } | null>(null);

  React.useEffect(() => {
    if (!open || !datasetId) return;

    let cancelled = false;
    setLoading(true);
    setError(null);
    setContents(null);
    setSearch("");
    setSort(null);

    void readDatasetAction(datasetId, orgSlug).then((result) => {
      if (cancelled) return;
      if ("error" in result) setError(result.error ?? "Could not open this dataset");
      else setContents(result.data);
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [open, datasetId, orgSlug]);

  const rows = React.useMemo(() => {
    if (!contents) return [];
    let result = contents.rows;

    const q = search.trim().toLowerCase();
    if (q) {
      result = result.filter((row) =>
        row.some((cell) => cell !== null && String(cell).toLowerCase().includes(q)),
      );
    }

    if (sort) {
      // Sorted on a copy: mutating `contents.rows` would make clearing the
      // search return rows in a different order than they were stored.
      result = [...result].sort((a, b) => {
        const x = a[sort.index];
        const y = b[sort.index];
        if (x === null && y === null) return 0;
        if (x === null) return 1;
        if (y === null) return -1;

        const nx = Number(x);
        const ny = Number(y);
        const numeric = !Number.isNaN(nx) && !Number.isNaN(ny) && x !== "" && y !== "";

        const cmp = numeric ? nx - ny : String(x).localeCompare(String(y));
        return sort.dir === "asc" ? cmp : -cmp;
      });
    }

    return result;
  }, [contents, search, sort]);

  const toggleSort = (index: number) => {
    setSort((prev) =>
      prev?.index === index
        ? { index, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { index, dir: "asc" },
    );
  };

  const meta = contents?.meta;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* `sm:max-w-*` — DialogContent's own `sm:max-w-sm` wins above 640px otherwise. */}
      <DialogContent className="sm:max-w-6xl w-[calc(100vw-3rem)] h-[88vh] p-0 gap-0 flex flex-col overflow-hidden">
        <DialogHeader className="px-6 py-4 border-b shrink-0">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <DialogTitle className="truncate">{meta?.name ?? "Dataset"}</DialogTitle>
              {meta?.description && (
                <p className="text-xs text-muted-foreground mt-1 line-clamp-2">
                  {meta.description}
                </p>
              )}
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {meta && (
                <Badge variant="secondary" className="gap-1.5">
                  {meta.origin === "generated" ? (
                    <>
                      <IconSparkles className="h-3 w-3" />
                      Generated
                    </>
                  ) : (
                    <>
                      <IconUpload className="h-3 w-3" />
                      Uploaded
                    </>
                  )}
                </Badge>
              )}
              {meta && (
                <Button variant="outline" size="sm" asChild>
                  <a href={meta.downloadUrl} download={meta.originalName}>
                    <IconDownload className="h-4 w-4 mr-1.5" />
                    Download
                  </a>
                </Button>
              )}
            </div>
          </div>
        </DialogHeader>

        {loading ? (
          <div className="flex-1 flex items-center justify-center text-muted-foreground">
            <IconLoader2 className="h-6 w-6 animate-spin" />
          </div>
        ) : error ? (
          <div className="flex-1 flex items-center justify-center px-6">
            <p className="text-sm text-destructive text-center">{error}</p>
          </div>
        ) : contents ? (
          <div className="flex-1 flex min-h-0">
            <div className="flex-1 min-w-0 flex flex-col">
              <div className="px-4 py-2.5 border-b flex items-center gap-3 shrink-0">
                <div className="relative w-64">
                  <IconSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search rows"
                    className="pl-8 h-8 text-xs"
                  />
                </div>
                <span className="text-xs text-muted-foreground">
                  {rows.length.toLocaleString()}
                  {rows.length !== contents.totalRows &&
                    ` of ${contents.totalRows.toLocaleString()}`}{" "}
                  row{rows.length === 1 ? "" : "s"}
                </span>
                {contents.truncated && (
                  <Badge variant="outline" className="text-[10px]">
                    Preview limited — download for the full file
                  </Badge>
                )}
              </div>

              <div className="flex-1 min-h-0">
                {contents.columns.length === 0 ? (
                  <div className="h-full flex items-center justify-center px-6">
                    <p className="text-sm text-muted-foreground text-center">
                      This file cannot be shown as a table. Download it to open in another
                      application.
                    </p>
                  </div>
                ) : (
                  <ScrollArea className="h-full">
                    <table className="w-full text-xs">
                      <thead className="bg-muted/60 sticky top-0 z-10">
                        <tr>
                          <th className="px-2 py-2 text-right font-medium text-muted-foreground border-b w-12">
                            #
                          </th>
                          {contents.columns.map((column, i) => (
                            <th
                              key={`${column}-${i}`}
                              className="px-3 py-2 text-left font-medium whitespace-nowrap border-b cursor-pointer select-none hover:bg-muted"
                              onClick={() => toggleSort(i)}
                            >
                              <span className="inline-flex items-center gap-1">
                                {column}
                                <IconArrowsSort
                                  className={cn(
                                    "h-3 w-3",
                                    sort?.index === i
                                      ? "text-foreground"
                                      : "text-muted-foreground/40",
                                  )}
                                />
                              </span>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {rows.map((row, i) => (
                          <tr key={i} className="border-b last:border-0 hover:bg-muted/30">
                            <td className="px-2 py-1.5 text-right text-muted-foreground tabular-nums">
                              {i + 1}
                            </td>
                            {contents.columns.map((_, j) => (
                              <td
                                key={j}
                                className="px-3 py-1.5 whitespace-nowrap max-w-[280px] truncate"
                                title={row[j] === null ? "" : String(row[j])}
                              >
                                {row[j] === null || row[j] === "" ? (
                                  <span className="text-muted-foreground">—</span>
                                ) : (
                                  String(row[j])
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    <ScrollBar orientation="horizontal" />
                  </ScrollArea>
                )}
              </div>
            </div>

            <Separator orientation="vertical" />

            <aside className="w-[280px] shrink-0 bg-muted/20">
              <ScrollArea className="h-full">
                <div className="p-4 space-y-5">
                  <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Dataset
                    </h3>
                    <MetaRow label="Rows" value={(meta?.rowCount ?? contents.totalRows).toLocaleString()} />
                    <MetaRow label="Columns" value={String(contents.columns.length)} />
                    <MetaRow label="Format" value={(contents.format ?? "—").toUpperCase()} />
                    <MetaRow label="Size" value={formatBytes(meta?.sizeBytes ?? 0)} />
                    <MetaRow label="File" value={meta?.originalName ?? "—"} />
                  </section>

                  <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Provenance
                    </h3>
                    <MetaRow
                      label={meta?.origin === "generated" ? "Generated by" : "Uploaded by"}
                      value={meta?.uploadedByName ?? "—"}
                    />
                    <MetaRow
                      label="When"
                      value={
                        meta
                          ? formatDate(
                              new Date(meta.generatedAt ?? meta.createdAt),
                              "d MMM yyyy HH:mm",
                            )
                          : "—"
                      }
                    />
                    {meta?.source && <MetaRow label="Source" value={meta.source} />}
                  </section>

                  {meta?.origin === "generated" && (
                    <section className="space-y-2">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Filters applied
                      </h3>
                      {meta.filters && Object.keys(meta.filters).length > 0 ? (
                        <dl className="space-y-1">
                          {Object.entries(meta.filters).map(([key, value]) => (
                            <div
                              key={key}
                              className="flex items-baseline justify-between gap-3 text-xs"
                            >
                              <dt className="text-muted-foreground shrink-0">{key}</dt>
                              <dd className="text-right truncate">{String(value)}</dd>
                            </div>
                          ))}
                        </dl>
                      ) : (
                        <p className="text-xs text-muted-foreground">
                          None — the full source was extracted.
                        </p>
                      )}
                    </section>
                  )}

                  <p className="text-[11px] text-muted-foreground leading-relaxed pt-2 border-t">
                    {meta?.origin === "generated"
                      ? "This dataset was extracted from Archon's own records. The source, filters and columns above are stored with it, so the same extraction can be run again and compared."
                      : "This file was uploaded to Archon. Its contents have not been produced or verified by the application."}
                  </p>
                </div>
              </ScrollArea>
            </aside>
          </div>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className="text-right truncate" title={value}>
        {value}
      </span>
    </div>
  );
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
