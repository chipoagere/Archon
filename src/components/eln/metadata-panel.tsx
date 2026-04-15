"use client";

import * as React from "react";
import {
  IconX,
  IconLock,
  IconLockOpen,
  IconPaperclip,
  IconUpload,
  IconFile,
  IconPhoto,
  IconFileText,
  IconTrash,
  IconDownload,
  IconEye,
  IconTag,
  IconPlus,
} from "@tabler/icons-react";
import { DocumentViewer } from "@/src/components/shared/document-viewer";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { Input } from "@/components/ui/input";
import { ScrollArea } from "@/components/ui/scroll-area";
import { format } from "date-fns";
import { toast } from "sonner";
import type { Notebook, Attachment } from "@/src/types";

function fileIcon(mimeType: string) {
  if (mimeType.startsWith("image/")) return <IconPhoto className="h-4 w-4 text-blue-400" />;
  return <IconFileText className="h-4 w-4 text-muted-foreground" />;
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function MetadataPanel({
  activeEntry,
  isFinalized,
  onFinalizeChange,
  onClose,
}: {
  activeEntry: Notebook | null;
  isFinalized: boolean;
  onFinalizeChange: () => void;
  onClose: () => void;
}) {
  const [attachments, setAttachments] = React.useState<Attachment[]>([]);
  const [isUploading, setIsUploading] = React.useState(false);
  const [tagInput, setTagInput] = React.useState("");
  const [tags, setTags] = React.useState<string[]>([]);
  const fileInputRef = React.useRef<HTMLInputElement>(null);
  const [viewerDoc, setViewerDoc] = React.useState<{ fileUrl: string; fileName: string; mimeType?: string } | null>(null);

  // Load attachments and tags when entry changes
  React.useEffect(() => {
    if (!activeEntry) { setAttachments([]); setTags([]); return; }
    setTags((activeEntry.tags as string[]) ?? []);
    // Fetch attachments from the server
    fetch(`/api/notebook-attachments?notebookId=${activeEntry.id}`)
      .then((r) => r.json())
      .then((d) => { if (d.attachments) setAttachments(d.attachments); })
      .catch(() => {});
  }, [activeEntry?.id]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !activeEntry) return;
    setIsUploading(true);

    const formData = new FormData();
    formData.append("file", file);
    formData.append("notebookId", activeEntry.id);

    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (data.success && data.attachment) {
        setAttachments((prev) => [...prev, data.attachment]);
        toast.success("File attached");
      } else {
        toast.error(data.error ?? "Upload failed");
      }
    } catch {
      toast.error("Upload failed");
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  };

  const handleDeleteAttachment = async (attachmentId: string) => {
    try {
      const res = await fetch(`/api/notebook-attachments/${attachmentId}`, { method: "DELETE" });
      if (res.ok) {
        setAttachments((prev) => prev.filter((a) => a.id !== attachmentId));
        toast.success("Attachment removed");
      }
    } catch {
      toast.error("Failed to remove attachment");
    }
  };

  const addTag = () => {
    const t = tagInput.trim().toLowerCase();
    if (!t || tags.includes(t)) { setTagInput(""); return; }
    setTags((prev) => [...prev, t]);
    setTagInput("");
  };

  const removeTag = (tag: string) => setTags((prev) => prev.filter((t) => t !== tag));

  if (!activeEntry) {
    return (
      <div className="h-full flex items-center justify-center bg-background border-l">
        <p className="text-xs text-muted-foreground">Select an entry</p>
      </div>
    );
  }

  const canPreview = (mimeType: string) => {
    return mimeType.startsWith("image/") || mimeType === "application/pdf" || mimeType.startsWith("text/");
  };

  return (
    <div className="h-full flex flex-col bg-background border-l">
      {viewerDoc && (
        <DocumentViewer
          open={!!viewerDoc}
          onOpenChange={(o) => { if (!o) setViewerDoc(null); }}
          fileUrl={viewerDoc.fileUrl}
          fileName={viewerDoc.fileName}
          mimeType={viewerDoc.mimeType}
        />
      )}
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b">
        <span className="text-sm font-semibold">Details</span>
        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={onClose}>
          <IconX className="h-4 w-4" />
        </Button>
      </div>

      <ScrollArea className="flex-1">
        <div className="p-4 space-y-5">
          {/* Status */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Status</p>
            <div className="flex items-center gap-2">
              <Badge variant={isFinalized ? "secondary" : "default"} className="uppercase text-[10px] tracking-wider">
                {isFinalized ? <IconLock className="w-3 h-3 mr-1" /> : <IconLockOpen className="w-3 h-3 mr-1" />}
                {isFinalized ? "Finalized" : "Draft"}
              </Badge>
            </div>
            <Button
              variant="outline"
              size="sm"
              className="w-full h-8 text-xs"
              onClick={onFinalizeChange}
            >
              {isFinalized ? (
                <><IconLockOpen className="h-3.5 w-3.5 mr-1.5" />Unlock Entry</>
              ) : (
                <><IconLock className="h-3.5 w-3.5 mr-1.5" />Finalize Entry</>
              )}
            </Button>
          </div>

          <Separator />

          {/* Meta */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider">Info</p>
            <div className="space-y-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Created</span>
                <span>{format(new Date(activeEntry.createdAt), "PP")}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Modified</span>
                <span>{format(new Date(activeEntry.updatedAt), "PP")}</span>
              </div>
              {activeEntry.finalizedAt && (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Finalized</span>
                  <span>{format(new Date(activeEntry.finalizedAt), "PP")}</span>
                </div>
              )}
            </div>
          </div>

          <Separator />

          {/* Tags */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
              <IconTag className="h-3.5 w-3.5" /> Tags
            </p>
            <div className="flex flex-wrap gap-1">
              {tags.map((tag) => (
                <Badge key={tag} variant="secondary" className="text-xs gap-1 cursor-pointer" onClick={() => !isFinalized && removeTag(tag)}>
                  {tag}
                  {!isFinalized && <IconX className="h-2.5 w-2.5" />}
                </Badge>
              ))}
            </div>
            {!isFinalized && (
              <div className="flex gap-1">
                <Input
                  value={tagInput}
                  onChange={(e) => setTagInput(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addTag(); } }}
                  placeholder="Add tag..."
                  className="h-7 text-xs"
                />
                <Button variant="ghost" size="icon" className="h-7 w-7 shrink-0" onClick={addTag}>
                  <IconPlus className="h-3.5 w-3.5" />
                </Button>
              </div>
            )}
          </div>

          <Separator />

          {/* Attachments */}
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
              <IconPaperclip className="h-3.5 w-3.5" /> Attachments ({attachments.length})
            </p>

            {attachments.length > 0 && (
              <div className="space-y-1">
                {attachments.map((att) => (
                  <div key={att.id} className="flex items-center gap-2 p-2 rounded-md bg-muted/40 group">
                    {fileIcon(att.mimeType)}
                    <div className="flex-1 min-w-0">
                      <p className="text-xs truncate font-medium">{att.originalName}</p>
                      <p className="text-[10px] text-muted-foreground">{formatBytes(att.size)}</p>
                    </div>
                    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
                      {canPreview(att.mimeType) && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6"
                          onClick={() => setViewerDoc({ fileUrl: `/api/files/${att.storagePath}`, fileName: att.originalName, mimeType: att.mimeType })}
                        >
                          <IconEye className="h-3 w-3" />
                        </Button>
                      )}
                      <Button variant="ghost" size="icon" className="h-6 w-6" asChild>
                        <a href={`/api/files/${att.storagePath}`} download={att.originalName}>
                          <IconDownload className="h-3 w-3" />
                        </a>
                      </Button>
                      {!isFinalized && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-6 w-6 text-destructive hover:text-destructive"
                          onClick={() => handleDeleteAttachment(att.id)}
                        >
                          <IconTrash className="h-3 w-3" />
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            {!isFinalized && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  onChange={handleFileSelect}
                />
                <Button
                  variant="outline"
                  size="sm"
                  className="w-full h-8 text-xs"
                  disabled={isUploading}
                  onClick={() => fileInputRef.current?.click()}
                >
                  <IconUpload className="h-3.5 w-3.5 mr-1.5" />
                  {isUploading ? "Uploading..." : "Attach File"}
                </Button>
              </>
            )}
          </div>
        </div>
      </ScrollArea>
    </div>
  );
}
