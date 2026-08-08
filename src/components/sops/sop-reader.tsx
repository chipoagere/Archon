"use client";

import * as React from "react";
import {
  StepDocumentReader,
  ReaderFileSection,
  type ReaderDocument,
} from "@/src/components/shared/step-document-reader";
import { Button } from "@/components/ui/button";
import { IconExternalLink, IconLoader2 } from "@tabler/icons-react";
import type { SopStep } from "@/src/lib/db/schema";

interface SopLike {
  id: string;
  title: string;
  description: string | null;
  category: string | null;
  version: string | null;
  sopType: string;
  steps: unknown;
  fileUrl: string | null;
  fileName: string | null;
  fileMimeType: string | null;
  updatedAt: Date | string;
  creator?: { name: string | null } | null;
}

/**
 * Read view for an SOP.
 *
 * Handles both kinds the schema allows: a step-by-step procedure, which renders
 * as steps, and an uploaded document, which is embedded so it can be read in
 * place rather than downloaded and opened elsewhere. An SOP that must leave the
 * application to be read is an SOP nobody consults at the bench.
 */
export function SopReader({ sop, orgSlug }: { sop: SopLike; orgSlug: string }) {
  const doc: ReaderDocument = React.useMemo(() => {
    const steps = (Array.isArray(sop.steps) ? sop.steps : []) as SopStep[];

    return {
      kind: "sop",
      id: sop.id,
      title: sop.title,
      description: sop.description,
      category: sop.category,
      version: sop.version,
      updatedAt: sop.updatedAt,
      authorName: sop.creator?.name ?? null,
      steps: steps.map((step, index) => ({
        id: step.id ?? `step-${index}`,
        order: step.order ?? index + 1,
        title: step.title || `Step ${index + 1}`,
        instructions: step.instructions,
      })),
      file: sop.fileUrl
        ? { url: sop.fileUrl, name: sop.fileName ?? sop.title, mimeType: sop.fileMimeType }
        : null,
    };
  }, [sop]);

  return (
    <StepDocumentReader doc={doc} backHref={`/${orgSlug}/sops`} backLabel="SOP Library">
      {doc.file && (
        <ReaderFileSection fileName={doc.file.name} fileUrl={doc.file.url}>
          <EmbeddedDocument
            url={doc.file.url}
            name={doc.file.name}
            mimeType={doc.file.mimeType ?? undefined}
          />
        </ReaderFileSection>
      )}
    </StepDocumentReader>
  );
}

/** Best-effort inline rendering of an uploaded document. */
function EmbeddedDocument({
  url,
  name,
  mimeType,
}: {
  url: string;
  name: string;
  mimeType?: string;
}) {
  const mime = mimeType || inferMime(name);
  const isPdf = mime === "application/pdf";
  const isImage = mime.startsWith("image/");
  const isText = mime.startsWith("text/") || mime === "application/json";

  const [text, setText] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);

  React.useEffect(() => {
    if (!isText) return;
    let cancelled = false;
    fetch(url)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((t) => !cancelled && setText(t))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [url, isText]);

  if (isPdf) {
    return (
      <div className="rounded-lg border overflow-hidden bg-muted/20 print:hidden">
        <iframe src={url} title={name} className="w-full h-[75vh] border-0" />
      </div>
    );
  }

  if (isImage) {
    return (
      <div className="rounded-lg border bg-muted/20 p-4 flex justify-center">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={url} alt={name} className="max-w-full max-h-[75vh] object-contain rounded" />
      </div>
    );
  }

  if (isText) {
    return (
      <div className="rounded-lg border bg-muted/20 max-h-[70vh] overflow-auto p-4">
        {failed ? (
          <p className="text-sm text-destructive">This document could not be loaded.</p>
        ) : text === null ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <IconLoader2 className="h-4 w-4 animate-spin" />
            Loading…
          </div>
        ) : (
          <pre className="text-xs font-mono whitespace-pre-wrap break-words">{text}</pre>
        )}
      </div>
    );
  }

  // Office formats and anything else the browser will not render inline. Saying
  // so plainly beats an empty frame that looks broken.
  return (
    <div className="rounded-lg border bg-muted/20 py-10 px-6 text-center space-y-3 print:hidden">
      <p className="text-sm text-muted-foreground">
        {describeFormat(mime)} cannot be displayed in the browser.
      </p>
      <Button variant="outline" size="sm" asChild>
        <a href={url} target="_blank" rel="noopener noreferrer">
          <IconExternalLink className="h-4 w-4 mr-1.5" />
          Open in a new tab
        </a>
      </Button>
    </div>
  );
}

function describeFormat(mime: string): string {
  if (mime.includes("wordprocessingml") || mime === "application/msword") return "Word documents";
  if (mime.includes("spreadsheetml") || mime.includes("ms-excel")) return "Excel workbooks";
  if (mime.includes("presentationml") || mime.includes("ms-powerpoint")) return "PowerPoint files";
  return "This file type";
}

function inferMime(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    txt: "text/plain",
    md: "text/markdown",
    csv: "text/csv",
    json: "application/json",
    doc: "application/msword",
    docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    xls: "application/vnd.ms-excel",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };
  return map[ext] ?? "application/octet-stream";
}
