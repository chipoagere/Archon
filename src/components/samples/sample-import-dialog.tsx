"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { ScrollArea, ScrollBar } from "@/components/ui/scroll-area";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  IconUpload,
  IconLoader2,
  IconAlertTriangle,
  IconCircleCheck,
  IconFileSpreadsheet,
  IconArrowLeft,
  IconArrowRight,
  IconKey,
} from "@tabler/icons-react";
import { toast } from "sonner";
import { cn } from "@/src/lib/utils";
import {
  analyseSampleFileAction,
  importSamplesAction,
  type AnalyseResult,
  type ImportOutcome,
} from "@/src/lib/actions/sample-import";
import type { ColumnMapping, InferredType } from "@/src/lib/import/infer";
import type { Workflow } from "@/src/types";

interface SampleImportDialogProps {
  children?: React.ReactNode;
  projectId: string;
  workflows: Workflow[];
  orgSlug: string;
}

type Step = "upload" | "review" | "done";

const TYPE_LABELS: Record<InferredType, string> = {
  text: "Text",
  number: "Number",
  date: "Date",
  select: "Choice",
};

/**
 * Spreadsheet import for samples.
 *
 * Three steps: choose a file, review what Archon read from it, then import.
 * The review step is not decoration — the inference is a proposal, and a lab
 * discovering after the fact that the wrong column was treated as the sample ID
 * has 400 wrongly-named records to unpick.
 */
export function SampleImportDialog({
  children,
  projectId,
  workflows,
  orgSlug,
}: SampleImportDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [step, setStep] = React.useState<Step>("upload");

  const [file, setFile] = React.useState<File | null>(null);
  const [analysis, setAnalysis] = React.useState<AnalyseResult | null>(null);
  const [mappings, setMappings] = React.useState<ColumnMapping[]>([]);
  const [outcome, setOutcome] = React.useState<ImportOutcome | null>(null);

  const [workflowMode, setWorkflowMode] = React.useState<"create" | "existing">("create");
  const [workflowName, setWorkflowName] = React.useState("");
  const [existingWorkflowId, setExistingWorkflowId] = React.useState(workflows[0]?.id ?? "");
  const [markCompleted, setMarkCompleted] = React.useState(false);
  const [updateExisting, setUpdateExisting] = React.useState(false);

  const [isAnalysing, setIsAnalysing] = React.useState(false);
  const [isImporting, setIsImporting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const reset = React.useCallback(() => {
    setStep("upload");
    setFile(null);
    setAnalysis(null);
    setMappings([]);
    setOutcome(null);
    setWorkflowMode("create");
    setWorkflowName("");
    setMarkCompleted(false);
    setUpdateExisting(false);
    setError(null);
  }, []);

  React.useEffect(() => {
    if (!open) reset();
  }, [open, reset]);

  const handleFile = async (chosen: File | undefined) => {
    if (!chosen) return;
    setFile(chosen);
    setError(null);
    setIsAnalysing(true);

    const formData = new FormData();
    formData.append("file", chosen);
    formData.append("orgSlug", orgSlug);

    const result = await analyseSampleFileAction(formData);
    setIsAnalysing(false);

    if ("error" in result) {
      setError(result.error);
      setFile(null);
      return;
    }

    setAnalysis(result.data);
    setMappings(result.data.mappings);
    setWorkflowName(result.data.proposedWorkflowName);
    setStep("review");
  };

  const idColumnIndex = mappings.find((m) => m.target === "id")?.columnIndex ?? -1;

  const setIdColumn = (columnIndex: number) => {
    setMappings((prev) =>
      prev.map((m) => {
        if (m.columnIndex === columnIndex) return { ...m, target: "id" };
        // The previous identifier becomes an ordinary stage field rather than
        // disappearing — its values are still worth keeping.
        if (m.target === "id") {
          const column = analysis?.analysis.columns[m.columnIndex];
          return {
            ...m,
            target: "stage",
            stageName: m.stageName ?? column?.stageName ?? "Imported Data",
            type: column?.type ?? "text",
            options: column?.options,
          };
        }
        return m;
      }),
    );
  };

  const updateMapping = (columnIndex: number, patch: Partial<ColumnMapping>) => {
    setMappings((prev) =>
      prev.map((m) => (m.columnIndex === columnIndex ? { ...m, ...patch } : m)),
    );
  };

  const stageNames = React.useMemo(() => {
    const names: string[] = [];
    for (const m of mappings) {
      if (m.target !== "stage") continue;
      const name = (m.stageName ?? "").trim() || "Imported Data";
      if (!names.includes(name)) names.push(name);
    }
    return names;
  }, [mappings]);

  const mappedFieldCount = mappings.filter((m) => m.target === "stage").length;

  const handleImport = async () => {
    if (!file || !analysis) return;
    if (idColumnIndex < 0) {
      setError("Choose which column holds the sample identifier.");
      return;
    }
    if (workflowMode === "existing" && !existingWorkflowId) {
      setError("Choose a workflow to import into.");
      return;
    }

    setIsImporting(true);
    setError(null);

    const formData = new FormData();
    formData.append("file", file);
    formData.append(
      "plan",
      JSON.stringify({
        projectId,
        orgSlug,
        mappings,
        workflowMode,
        workflowName,
        existingWorkflowId: workflowMode === "existing" ? existingWorkflowId : undefined,
        markImportedStagesCompleted: markCompleted,
        updateExisting,
      }),
    );

    const result = await importSamplesAction(formData);
    setIsImporting(false);

    if ("error" in result) {
      setError(result.error);
      return;
    }

    setOutcome(result.data);
    setStep("done");

    const { created, updated, skipped } = result.data;
    if (created + updated === 0) {
      toast.warning("Nothing was imported", {
        description: `${skipped} rows were skipped.`,
      });
    } else {
      toast.success(
        `${created} sample${created === 1 ? "" : "s"} imported${updated ? `, ${updated} updated` : ""}`,
        { description: `Workflow: ${result.data.workflowName}` },
      );
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children ?? (
          <Button variant="outline" className="gap-2">
            <IconUpload className="h-4 w-4" />
            Import
          </Button>
        )}
      </DialogTrigger>

      {/* `sm:max-w-*` — DialogContent's own `sm:max-w-sm` wins above 640px otherwise. */}
      <DialogContent
        className={cn(
          "w-[calc(100vw-3rem)] p-0 gap-0 flex flex-col overflow-hidden",
          step === "review" ? "sm:max-w-5xl h-[86vh]" : "sm:max-w-lg",
        )}
      >
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle>
            {step === "upload" && "Import samples from a spreadsheet"}
            {step === "review" && "Review the import"}
            {step === "done" && "Import complete"}
          </DialogTitle>
          <DialogDescription>
            {step === "upload" &&
              "Upload a CSV or Excel file. Archon reads the columns, builds a workflow from them and records each row against a sample."}
            {step === "review" &&
              `${analysis?.analysis.rowCount ?? 0} rows · ${analysis?.analysis.headers.length ?? 0} columns${analysis?.analysis.sheetName ? ` · sheet “${analysis.analysis.sheetName}”` : ""}`}
            {step === "done" && "The file has been processed."}
          </DialogDescription>
        </DialogHeader>

        {step === "upload" && (
          <div className="px-6 pb-6 space-y-4">
            <label
              className={cn(
                "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed py-10 px-6 text-center cursor-pointer transition-colors",
                isAnalysing ? "opacity-60 pointer-events-none" : "hover:border-primary hover:bg-muted/40",
              )}
            >
              {isAnalysing ? (
                <IconLoader2 className="h-8 w-8 animate-spin text-muted-foreground" />
              ) : (
                <IconFileSpreadsheet className="h-8 w-8 text-muted-foreground" />
              )}
              <div>
                <div className="text-sm font-medium">
                  {isAnalysing ? "Reading the file…" : "Choose a file"}
                </div>
                <div className="text-xs text-muted-foreground mt-1">
                  CSV, TSV or Excel (.xlsx) · up to 10 MB · 5,000 rows
                </div>
              </div>
              <Input
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xlsm"
                className="hidden"
                onChange={(e) => void handleFile(e.target.files?.[0])}
              />
            </label>

            <div className="rounded-md bg-muted/40 p-3 text-xs text-muted-foreground leading-relaxed">
              <p className="font-medium text-foreground mb-1">Naming columns by stage</p>
              Prefix a header with a stage name — <code>Extraction: Volume</code>,{" "}
              <code>QC — Purity</code> — and Archon groups those columns into that stage of
              the generated workflow. Columns with no prefix become one “Imported Data”
              stage.
            </div>

            {error && <ErrorNote message={error} />}
          </div>
        )}

        {step === "review" && analysis && (
          <>
            <Separator />
            <ScrollArea className="flex-1 min-h-0">
              <div className="px-6 py-5 space-y-6">
                <WarningsBlock analysis={analysis} />

                <section className="space-y-3">
                  <SectionTitle
                    title="Sample identifier"
                    hint={analysis.analysis.idColumnReason}
                  />
                  <Select
                    value={idColumnIndex >= 0 ? String(idColumnIndex) : undefined}
                    onValueChange={(v) => setIdColumn(Number(v))}
                  >
                    <SelectTrigger className="w-full sm:w-96">
                      <SelectValue placeholder="Choose the identifier column" />
                    </SelectTrigger>
                    <SelectContent>
                      {analysis.analysis.columns.map((c) => (
                        <SelectItem key={c.index} value={String(c.index)}>
                          {c.header}
                          {c.isUnique ? "  ·  all values distinct" : ""}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </section>

                <section className="space-y-3">
                  <SectionTitle
                    title="Workflow"
                    hint={
                      workflowMode === "create"
                        ? `${stageNames.length} stage${stageNames.length === 1 ? "" : "s"} · ${mappedFieldCount} field${mappedFieldCount === 1 ? "" : "s"} will be created from these columns.`
                        : "Values are matched to fields that already exist on the selected workflow."
                    }
                  />

                  <div className="flex flex-wrap gap-2">
                    <ModeChip
                      active={workflowMode === "create"}
                      onClick={() => setWorkflowMode("create")}
                    >
                      Create a workflow from this file
                    </ModeChip>
                    <ModeChip
                      active={workflowMode === "existing"}
                      onClick={() => setWorkflowMode("existing")}
                      disabled={workflows.length === 0}
                    >
                      Use an existing workflow
                    </ModeChip>
                  </div>

                  {workflowMode === "create" ? (
                    <div className="space-y-3">
                      <div className="space-y-1.5">
                        <Label htmlFor="wfName">Workflow name</Label>
                        <Input
                          id="wfName"
                          value={workflowName}
                          onChange={(e) => setWorkflowName(e.target.value)}
                          className="w-full sm:w-96"
                        />
                      </div>
                      {stageNames.length > 0 && (
                        <div className="flex flex-wrap items-center gap-1.5">
                          {stageNames.map((name, i) => (
                            <React.Fragment key={name}>
                              {i > 0 && (
                                <IconArrowRight className="h-3 w-3 text-muted-foreground" />
                              )}
                              <Badge variant="secondary" className="font-normal">
                                {name}
                                <span className="ml-1.5 text-muted-foreground tabular-nums">
                                  {
                                    mappings.filter(
                                      (m) =>
                                        m.target === "stage" &&
                                        ((m.stageName ?? "").trim() || "Imported Data") === name,
                                    ).length
                                  }
                                </span>
                              </Badge>
                            </React.Fragment>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <Select value={existingWorkflowId} onValueChange={setExistingWorkflowId}>
                      <SelectTrigger className="w-full sm:w-96">
                        <SelectValue placeholder="Choose a workflow" />
                      </SelectTrigger>
                      <SelectContent>
                        {workflows.map((w) => (
                          <SelectItem key={w.id} value={w.id}>
                            {w.name}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                </section>

                <section className="space-y-3">
                  <SectionTitle
                    title="Columns"
                    hint="Each column becomes a stage field, sample metadata, or is left out."
                  />
                  <div className="rounded-lg border divide-y">
                    {analysis.analysis.columns.map((column) => {
                      const mapping = mappings.find((m) => m.columnIndex === column.index);
                      if (!mapping) return null;
                      const isId = mapping.target === "id";

                      return (
                        <div
                          key={column.index}
                          className="p-3 grid grid-cols-1 md:grid-cols-[minmax(0,1.4fr)_auto_auto_auto] gap-3 items-center"
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5">
                              {isId && <IconKey className="h-3.5 w-3.5 text-primary shrink-0" />}
                              <span className="text-sm font-medium truncate">
                                {column.header}
                              </span>
                            </div>
                            <div className="text-[11px] text-muted-foreground truncate mt-0.5">
                              {column.filledCount}/{analysis.analysis.rowCount} filled
                              {column.sampleValues.length > 0 &&
                                ` · e.g. ${column.sampleValues.slice(0, 3).join(", ")}`}
                            </div>
                          </div>

                          {isId ? (
                            <Badge className="justify-self-start md:justify-self-end">
                              Sample ID
                            </Badge>
                          ) : (
                            <>
                              <Select
                                value={mapping.target}
                                onValueChange={(v) =>
                                  updateMapping(column.index, {
                                    target: v as ColumnMapping["target"],
                                  })
                                }
                              >
                                <SelectTrigger className="h-8 w-full md:w-40 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="stage">Stage field</SelectItem>
                                  <SelectItem value="metadata">Sample metadata</SelectItem>
                                  <SelectItem value="ignore">Ignore</SelectItem>
                                </SelectContent>
                              </Select>

                              <Input
                                value={mapping.stageName ?? ""}
                                disabled={mapping.target !== "stage"}
                                onChange={(e) =>
                                  updateMapping(column.index, { stageName: e.target.value })
                                }
                                placeholder="Stage"
                                className="h-8 w-full md:w-44 text-xs"
                              />

                              <Select
                                value={mapping.type}
                                disabled={mapping.target === "ignore"}
                                onValueChange={(v) =>
                                  updateMapping(column.index, { type: v as InferredType })
                                }
                              >
                                <SelectTrigger className="h-8 w-full md:w-28 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  {(Object.keys(TYPE_LABELS) as InferredType[]).map((t) => (
                                    <SelectItem key={t} value={t}>
                                      {TYPE_LABELS[t]}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </section>

                <section className="space-y-3">
                  <SectionTitle title="Options" />
                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <Checkbox
                      checked={markCompleted}
                      onCheckedChange={(v) => setMarkCompleted(v === true)}
                      className="mt-0.5"
                    />
                    <span className="text-sm">
                      Mark stages that received data as completed
                      <span className="block text-xs text-muted-foreground mt-0.5">
                        Off by default. The spreadsheet records what was measured, not that
                        the step was performed and checked — turn this on only if the work
                        genuinely happened. The choice is written to the audit trail.
                      </span>
                    </span>
                  </label>

                  <label className="flex items-start gap-2.5 cursor-pointer">
                    <Checkbox
                      checked={updateExisting}
                      onCheckedChange={(v) => setUpdateExisting(v === true)}
                      className="mt-0.5"
                    />
                    <span className="text-sm">
                      Update samples that already exist
                      <span className="block text-xs text-muted-foreground mt-0.5">
                        Merges values into existing stage data instead of skipping the row.
                        Fields already recorded in Archon and absent from the file are kept.
                      </span>
                    </span>
                  </label>
                </section>

                <section className="space-y-2">
                  <SectionTitle title="Preview" hint="First rows as they were read." />
                  <div className="rounded-lg border overflow-hidden">
                    <ScrollArea className="w-full">
                      <table className="w-full text-xs">
                        <thead className="bg-muted/50">
                          <tr>
                            {analysis.analysis.headers.map((h, i) => (
                              <th
                                key={i}
                                className="px-3 py-2 text-left font-medium whitespace-nowrap"
                              >
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody>
                          {analysis.analysis.previewRows.map((row, i) => (
                            <tr key={i} className="border-t">
                              {row.map((cell, j) => (
                                <td
                                  key={j}
                                  className="px-3 py-1.5 whitespace-nowrap text-muted-foreground max-w-[220px] truncate"
                                >
                                  {cell || "—"}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <ScrollBar orientation="horizontal" />
                    </ScrollArea>
                  </div>
                </section>

                {error && <ErrorNote message={error} />}
              </div>
            </ScrollArea>

            <Separator />
            <DialogFooter className="px-6 py-4 shrink-0 sm:justify-between">
              <Button variant="ghost" onClick={() => setStep("upload")} disabled={isImporting}>
                <IconArrowLeft className="h-4 w-4 mr-1.5" />
                Choose another file
              </Button>
              <Button onClick={() => void handleImport()} disabled={isImporting}>
                {isImporting && <IconLoader2 className="h-4 w-4 mr-2 animate-spin" />}
                Import {analysis.analysis.rowCount} row
                {analysis.analysis.rowCount === 1 ? "" : "s"}
              </Button>
            </DialogFooter>
          </>
        )}

        {step === "done" && outcome && (
          <div className="px-6 pb-6 space-y-4">
            <div className="flex items-center gap-3">
              <IconCircleCheck className="h-8 w-8 text-emerald-600 shrink-0" />
              <div className="text-sm">
                <div className="font-medium">
                  {outcome.created} created
                  {outcome.updated > 0 && `, ${outcome.updated} updated`}
                </div>
                <div className="text-muted-foreground text-xs mt-0.5">
                  Workflow “{outcome.workflowName}” · {outcome.stageCount} stages ·{" "}
                  {outcome.fieldCount} fields
                </div>
              </div>
            </div>

            <div className="grid grid-cols-4 gap-2 text-center">
              <Stat label="Created" value={outcome.created} />
              <Stat label="Updated" value={outcome.updated} />
              <Stat label="Skipped" value={outcome.skipped} />
              <Stat label="Failed" value={outcome.failed} tone={outcome.failed ? "bad" : undefined} />
            </div>

            {outcome.issues.length > 0 && (
              <div className="space-y-1.5">
                <div className="text-xs font-medium">Notes</div>
                <ScrollArea className="h-40 rounded-md border p-3">
                  <ul className="space-y-1 text-xs text-muted-foreground">
                    {outcome.issues.map((issue, i) => (
                      <li key={i}>{issue}</li>
                    ))}
                  </ul>
                </ScrollArea>
              </div>
            )}

            <DialogFooter className="sm:justify-between">
              <Button variant="ghost" onClick={reset}>
                Import another file
              </Button>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </DialogFooter>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SectionTitle({ title, hint }: { title: string; hint?: string }) {
  return (
    <div>
      <h3 className="text-sm font-semibold">{title}</h3>
      {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  );
}

function ModeChip({
  active,
  onClick,
  disabled,
  children,
}: {
  active: boolean;
  onClick: () => void;
  disabled?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={cn(
        "rounded-full border px-3 py-1 text-xs transition-colors disabled:opacity-50",
        active
          ? "bg-primary text-primary-foreground border-primary"
          : "bg-background hover:bg-muted text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "bad";
}) {
  return (
    <div className="rounded-md border py-2">
      <div
        className={cn(
          "text-lg font-semibold tabular-nums",
          tone === "bad" && value > 0 && "text-destructive",
        )}
      >
        {value}
      </div>
      <div className="text-[10px] uppercase tracking-wider text-muted-foreground">{label}</div>
    </div>
  );
}

function ErrorNote({ message }: { message: string }) {
  return (
    <div className="flex items-start gap-2 rounded-md border border-destructive/40 bg-destructive/5 p-3">
      <IconAlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
      <p className="text-xs text-destructive">{message}</p>
    </div>
  );
}

function WarningsBlock({ analysis }: { analysis: AnalyseResult }) {
  const { duplicateIds, blankIdRows, otherSheets, stagesWereDetected } = analysis.analysis;
  const warnings: string[] = [];

  if (duplicateIds.length > 0) {
    warnings.push(
      `${duplicateIds.length} identifier${duplicateIds.length === 1 ? " is" : "s are"} repeated in the file (${duplicateIds.slice(0, 3).join(", ")}${duplicateIds.length > 3 ? "…" : ""}). Only the first occurrence of each will be imported.`,
    );
  }
  if (blankIdRows.length > 0) {
    warnings.push(
      `${blankIdRows.length} row${blankIdRows.length === 1 ? " has" : "s have"} no identifier and will be skipped.`,
    );
  }
  if (otherSheets && otherSheets.length > 0) {
    warnings.push(
      `Only the first sheet was read. Ignored: ${otherSheets.join(", ")}.`,
    );
  }
  if (!stagesWereDetected) {
    warnings.push(
      "No stage prefixes were found in the headers, so every column was put in a single stage. You can rename stages below to split them.",
    );
  }

  if (warnings.length === 0) return null;

  return (
    <div className="rounded-md border border-amber-500/40 bg-amber-500/5 p-3 space-y-1.5">
      <div className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
        <IconAlertTriangle className="h-3.5 w-3.5" />
        Before you import
      </div>
      <ul className="space-y-1 text-xs text-muted-foreground list-disc pl-4">
        {warnings.map((w, i) => (
          <li key={i}>{w}</li>
        ))}
      </ul>
    </div>
  );
}
