"use client";

import * as React from "react";
import Link from "next/link";
import { format } from "date-fns";
import {
  IconArrowLeft,
  IconPrinter,
  IconDownload,
  IconClock,
  IconListNumbers,
  IconFileText,
  IconPencil,
  IconPlayerPlay,
  IconAsterisk,
} from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/src/lib/utils";

/**
 * A reading view for step-based laboratory documents.
 *
 * Protocols and SOPs are written to be *followed at the bench*, so this is a
 * reading surface rather than a form: wide measure, numbered steps, and the
 * fields each step expects shown as what must be recorded — not as inputs,
 * which would suggest the document itself is where results are captured.
 *
 * Both document kinds render through here so a laboratory does not have to
 * learn two layouts for the same act of reading a procedure.
 */

export interface ReaderField {
  id: string;
  name: string;
  type: string;
  unit?: string;
  options?: string[];
  required?: boolean;
}

export interface ReaderStep {
  id: string;
  order: number;
  title: string;
  instructions?: string;
  duration?: string;
  fields?: ReaderField[];
}

export interface ReaderDocument {
  kind: "protocol" | "sop";
  id: string;
  title: string;
  description?: string | null;
  category?: string | null;
  version?: string | null;
  updatedAt: Date | string;
  authorName?: string | null;
  steps: ReaderStep[];
  /** Attached source document, for file-based SOPs. */
  file?: { url: string; name: string; mimeType?: string | null } | null;
}

export function StepDocumentReader({
  doc,
  backHref,
  backLabel,
  editHref,
  runHref,
  runLabel,
  children,
}: {
  doc: ReaderDocument;
  backHref: string;
  backLabel: string;
  editHref?: string;
  runHref?: string;
  runLabel?: string;
  /** Extra content rendered below the steps — e.g. an embedded file preview. */
  children?: React.ReactNode;
}) {
  const steps = React.useMemo(
    () => [...doc.steps].sort((a, b) => a.order - b.order),
    [doc.steps],
  );

  const handleDownload = () => {
    const markdown = toMarkdown(doc, steps);
    const blob = new Blob([markdown], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${slug(doc.title)}.md`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    // Revoked on the next tick: revoking synchronously can cancel the download
    // in some browsers before it has started reading the blob.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  return (
    <div className="h-full overflow-auto bg-muted/5 print:bg-white print:overflow-visible">
      <div className="mx-auto max-w-6xl px-6 py-8 print:px-0 print:py-0">
        <div className="flex items-center justify-between gap-4 mb-6 print:hidden">
          <Button variant="ghost" size="sm" asChild className="-ml-2">
            <Link href={backHref}>
              <IconArrowLeft className="h-4 w-4 mr-1.5" />
              {backLabel}
            </Link>
          </Button>

          <div className="flex items-center gap-2">
            <Button variant="outline" size="sm" onClick={handleDownload}>
              <IconDownload className="h-4 w-4 mr-1.5" />
              Download
            </Button>
            <Button variant="outline" size="sm" onClick={() => window.print()}>
              <IconPrinter className="h-4 w-4 mr-1.5" />
              Print
            </Button>
            {editHref && (
              <Button variant="outline" size="sm" asChild>
                <Link href={editHref}>
                  <IconPencil className="h-4 w-4 mr-1.5" />
                  Edit
                </Link>
              </Button>
            )}
            {runHref && (
              <Button size="sm" asChild>
                <Link href={runHref}>
                  <IconPlayerPlay className="h-4 w-4 mr-1.5" />
                  {runLabel ?? "Run"}
                </Link>
              </Button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-[220px_minmax(0,1fr)] gap-8">
          {steps.length > 1 && (
            <nav className="hidden lg:block print:hidden">
              <div className="sticky top-6 space-y-2">
                <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                  Contents
                </p>
                <ol className="space-y-1">
                  {steps.map((step) => (
                    <li key={step.id}>
                      <a
                        href={`#step-${step.id}`}
                        className="flex gap-2 text-xs text-muted-foreground hover:text-foreground transition-colors py-0.5"
                      >
                        <span className="tabular-nums shrink-0">{step.order}.</span>
                        <span className="line-clamp-2">{step.title}</span>
                      </a>
                    </li>
                  ))}
                </ol>
              </div>
            </nav>
          )}

          <article className={cn(steps.length > 1 ? "" : "lg:col-span-2")}>
            <header className="pb-6 border-b">
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <Badge variant="secondary" className="uppercase text-[10px] tracking-wider">
                  {doc.kind === "protocol" ? "Protocol" : "SOP"}
                </Badge>
                {doc.category && (
                  <Badge variant="outline" className="text-[10px]">
                    {doc.category}
                  </Badge>
                )}
                {doc.version && (
                  <Badge variant="outline" className="text-[10px]">
                    {doc.version}
                  </Badge>
                )}
              </div>

              <h1 className="text-3xl font-bold tracking-tight">{doc.title}</h1>

              {doc.description && (
                <p className="mt-3 text-muted-foreground leading-relaxed max-w-3xl">
                  {doc.description}
                </p>
              )}

              <dl className="mt-4 flex flex-wrap gap-x-8 gap-y-1 text-xs text-muted-foreground">
                {doc.authorName && (
                  <div className="flex gap-1.5">
                    <dt>Author</dt>
                    <dd className="text-foreground">{doc.authorName}</dd>
                  </div>
                )}
                <div className="flex gap-1.5">
                  <dt>Last updated</dt>
                  <dd className="text-foreground">
                    {format(new Date(doc.updatedAt), "d MMMM yyyy")}
                  </dd>
                </div>
                {steps.length > 0 && (
                  <div className="flex gap-1.5">
                    <dt>Steps</dt>
                    <dd className="text-foreground">{steps.length}</dd>
                  </div>
                )}
              </dl>
            </header>

            {steps.length === 0 && !children && (
              <div className="py-16 text-center text-sm text-muted-foreground">
                This document has no steps recorded.
              </div>
            )}

            {steps.length > 0 && (
              <ol className="divide-y">
                {steps.map((step) => (
                  <li
                    key={step.id}
                    id={`step-${step.id}`}
                    className="py-6 scroll-mt-6 print:break-inside-avoid"
                  >
                    <div className="flex gap-4">
                      <span className="shrink-0 h-8 w-8 rounded-full bg-muted text-sm font-semibold flex items-center justify-center tabular-nums">
                        {step.order}
                      </span>

                      <div className="min-w-0 flex-1 space-y-3">
                        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                          <h2 className="text-lg font-semibold leading-tight">
                            {step.title}
                          </h2>
                          {step.duration && (
                            <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                              <IconClock className="h-3.5 w-3.5" />
                              {step.duration}
                            </span>
                          )}
                        </div>

                        {step.instructions && (
                          <div className="text-sm leading-relaxed whitespace-pre-wrap max-w-3xl">
                            {step.instructions}
                          </div>
                        )}

                        {step.fields && step.fields.length > 0 && (
                          <div className="rounded-lg border bg-background/60 overflow-hidden max-w-3xl">
                            <div className="px-3 py-2 border-b bg-muted/40 flex items-center gap-1.5">
                              <IconListNumbers className="h-3.5 w-3.5 text-muted-foreground" />
                              <span className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                                Recorded at this step
                              </span>
                            </div>
                            <ul className="divide-y">
                              {step.fields.map((field) => (
                                <li
                                  key={field.id}
                                  className="px-3 py-2 flex items-baseline justify-between gap-4 text-sm"
                                >
                                  <span className="flex items-center gap-1.5 min-w-0">
                                    <span className="truncate">{field.name}</span>
                                    {field.required && (
                                      <IconAsterisk
                                        className="h-2.5 w-2.5 text-destructive shrink-0"
                                        aria-label="required"
                                      />
                                    )}
                                  </span>
                                  <span className="text-xs text-muted-foreground shrink-0 text-right">
                                    {describeField(field)}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </div>
                    </div>
                  </li>
                ))}
              </ol>
            )}

            {children && (
              <>
                {steps.length > 0 && <Separator className="my-6" />}
                {children}
              </>
            )}
          </article>
        </div>
      </div>
    </div>
  );
}

function describeField(field: ReaderField): string {
  if (field.options?.length) {
    const shown = field.options.slice(0, 3).join(" / ");
    return field.options.length > 3 ? `${shown} …` : shown;
  }
  const label = FIELD_TYPE_LABELS[field.type] ?? field.type;
  return field.unit ? `${label} (${field.unit})` : label;
}

const FIELD_TYPE_LABELS: Record<string, string> = {
  text: "Text",
  number: "Number",
  select: "Choice",
  checkbox: "Yes / No",
  date: "Date",
  image: "Image",
  file: "File",
  document: "Document",
  temperature: "Temperature",
  volume: "Volume",
  concentration: "Concentration",
};

function slug(value: string): string {
  return (
    value
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 80) || "document"
  );
}

/**
 * Render the document as Markdown for download.
 *
 * Markdown rather than PDF: it opens anywhere, diffs cleanly in version
 * control, and does not need a rendering dependency on the server. Printing to
 * PDF remains available through the browser.
 */
function toMarkdown(doc: ReaderDocument, steps: ReaderStep[]): string {
  const lines: string[] = [];

  lines.push(`# ${doc.title}`, "");

  const meta: string[] = [];
  meta.push(`**Type:** ${doc.kind === "protocol" ? "Protocol" : "Standard Operating Procedure"}`);
  if (doc.category) meta.push(`**Category:** ${doc.category}`);
  if (doc.version) meta.push(`**Version:** ${doc.version}`);
  if (doc.authorName) meta.push(`**Author:** ${doc.authorName}`);
  meta.push(`**Last updated:** ${format(new Date(doc.updatedAt), "d MMMM yyyy")}`);
  lines.push(meta.join("  \n"), "");

  if (doc.description) lines.push(doc.description, "");

  if (steps.length > 0) {
    lines.push("---", "");
    for (const step of steps) {
      lines.push(`## ${step.order}. ${step.title}`);
      if (step.duration) lines.push(`_Duration: ${step.duration}_`);
      lines.push("");
      if (step.instructions) lines.push(step.instructions, "");
      if (step.fields?.length) {
        lines.push("**Recorded at this step**", "");
        lines.push("| Field | Type | Required |", "| --- | --- | --- |");
        for (const field of step.fields) {
          lines.push(
            `| ${field.name} | ${describeField(field)} | ${field.required ? "Yes" : "No"} |`,
          );
        }
        lines.push("");
      }
    }
  }

  if (doc.file) {
    lines.push("---", "", `Source document: ${doc.file.name}`, "");
  }

  lines.push(
    "---",
    "",
    `_Exported from Archon on ${format(new Date(), "d MMMM yyyy 'at' HH:mm")}._`,
  );

  return lines.join("\n");
}

/** Small header used above an embedded file preview in the reader. */
export function ReaderFileSection({
  fileName,
  fileUrl,
  children,
}: {
  fileName: string;
  fileUrl: string;
  children?: React.ReactNode;
}) {
  return (
    <section className="space-y-3">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <IconFileText className="h-4 w-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold">Source document</h2>
          <span className="text-xs text-muted-foreground truncate">{fileName}</span>
        </div>
        <Button variant="outline" size="sm" asChild className="print:hidden">
          <a href={fileUrl} download={fileName}>
            <IconDownload className="h-4 w-4 mr-1.5" />
            Download original
          </a>
        </Button>
      </div>
      {children}
    </section>
  );
}
