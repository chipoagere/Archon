"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { IconDownload, IconExternalLink, IconLoader2 } from "@tabler/icons-react";

interface DocumentViewerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  fileUrl: string;       // /api/files/... path
  fileName: string;
  mimeType?: string;
}

function inferMime(fileUrl: string, mimeType?: string): string {
  if (mimeType) return mimeType;
  const ext = fileUrl.split(".").pop()?.toLowerCase() ?? "";
  const map: Record<string, string> = {
    pdf: "application/pdf",
    png: "image/png",
    jpg: "image/jpeg",
    jpeg: "image/jpeg",
    gif: "image/gif",
    webp: "image/webp",
    svg: "image/svg+xml",
    txt: "text/plain",
    csv: "text/csv",
    md: "text/plain",
  };
  return map[ext] ?? "application/octet-stream";
}

export function DocumentViewer({ open, onOpenChange, fileUrl, fileName, mimeType }: DocumentViewerProps) {
  const mime = inferMime(fileUrl, mimeType);
  const isPdf = mime === "application/pdf";
  const isImage = mime.startsWith("image/");
  const isText = mime.startsWith("text/");

  const [textContent, setTextContent] = React.useState<string | null>(null);
  const [loadError, setLoadError] = React.useState(false);

  React.useEffect(() => {
    if (!open) { setTextContent(null); setLoadError(false); return; }
    if (isText) {
      fetch(fileUrl)
        .then((r) => r.text())
        .then(setTextContent)
        .catch(() => setLoadError(true));
    }
  }, [open, fileUrl, isText]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-5xl w-full h-[90vh] flex flex-col p-0 gap-0">
        <DialogHeader className="px-4 py-3 border-b flex-row items-center justify-between shrink-0">
          <DialogTitle className="text-sm font-medium truncate pr-4">{fileName}</DialogTitle>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="outline" size="sm" className="h-8 gap-1.5" asChild>
              <a href={fileUrl} target="_blank" rel="noopener noreferrer">
                <IconExternalLink className="h-3.5 w-3.5" />
                Open in tab
              </a>
            </Button>
            <Button variant="outline" size="sm" className="h-8 gap-1.5" asChild>
              <a href={fileUrl} download={fileName}>
                <IconDownload className="h-3.5 w-3.5" />
                Download
              </a>
            </Button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-hidden bg-muted/20">
          {isPdf && (
            <iframe
              src={fileUrl}
              className="w-full h-full border-0"
              title={fileName}
            />
          )}

          {isImage && (
            <div className="w-full h-full flex items-center justify-center p-4 overflow-auto">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={fileUrl}
                alt={fileName}
                className="max-w-full max-h-full object-contain rounded"
              />
            </div>
          )}

          {isText && (
            <div className="w-full h-full overflow-auto p-4">
              {textContent === null && !loadError ? (
                <div className="flex items-center gap-2 text-muted-foreground text-sm">
                  <IconLoader2 className="h-4 w-4 animate-spin" />
                  Loading...
                </div>
              ) : loadError ? (
                <p className="text-destructive text-sm">Failed to load file content.</p>
              ) : (
                <pre className="text-xs font-mono whitespace-pre-wrap break-words">{textContent}</pre>
              )}
            </div>
          )}

          {!isPdf && !isImage && !isText && (
            <div className="w-full h-full flex flex-col items-center justify-center gap-4 text-muted-foreground">
              <p className="text-sm">Preview not available for this file type.</p>
              <Button variant="outline" size="sm" asChild>
                <a href={fileUrl} download={fileName}>
                  <IconDownload className="h-4 w-4 mr-2" />
                  Download {fileName}
                </a>
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
