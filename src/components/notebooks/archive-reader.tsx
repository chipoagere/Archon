"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { format } from "date-fns";
import {
  IconLock,
  IconLoader2,
  IconShieldCheck,
  IconAlertTriangle,
  IconFileText,
} from "@tabler/icons-react";

import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
import { ScrollArea } from "@/components/ui/scroll-area";
import { getArchivedNotebookAction } from "@/src/lib/actions/notebook-archives";
import type { SerializedEditorState } from "lexical";

const Editor = dynamic(
  () => import("@/components/blocks/editor-x/editor").then((mod) => mod.Editor),
  { ssr: false },
);

interface ArchiveSignature {
  id: string;
  signerName: string;
  signerEmail: string;
  signerRole: string;
  meaning: string;
  statement: string;
  reason: string | null;
  contentHash: string;
  signedAt: string | Date;
  invalidatedAt: string | Date | null;
  invalidationReason: string | null;
}

interface ArchivedDocument {
  id: string;
  title: string;
  content: string;
  status: string;
  tags: string[];
  createdAt: string | Date;
  finalizedAt: string | Date | null;
  archivedAt: string | Date | null;
  currentVersion: number;
  creatorName: string | null;
  projectName: string | null;
  signatures: ArchiveSignature[];
}

/**
 * Read-only reader for an archived, finalized entry.
 *
 * The editor is mounted with `readOnly`, and there is no save path anywhere in
 * this component — an archived record is evidence, and the only supported
 * interaction with evidence is reading it. The signature block is shown
 * alongside so the reader can see who attested to the text and against which
 * content hash.
 */
export function ArchiveReader({
  notebookId,
  orgSlug,
  open,
  onOpenChange,
}: {
  notebookId: string | null;
  orgSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [doc, setDoc] = React.useState<ArchivedDocument | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open || !notebookId) return;

    let cancelled = false;
    setLoading(true);
    setError(null);
    setDoc(null);

    void getArchivedNotebookAction(notebookId, orgSlug).then((result) => {
      if (cancelled) return;
      if ("error" in result) {
        setError(result.error ?? "Could not open this record");
      } else {
        setDoc(result.data as unknown as ArchivedDocument);
      }
      setLoading(false);
    });

    return () => {
      cancelled = true;
    };
  }, [open, notebookId, orgSlug]);

  const editorState = React.useMemo<SerializedEditorState | undefined>(() => {
    if (!doc?.content) return undefined;
    try {
      return JSON.parse(doc.content) as SerializedEditorState;
    } catch {
      return undefined;
    }
  }, [doc?.content]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* `sm:max-w-6xl` — DialogContent's own `sm:max-w-sm` would otherwise win
          above 640px and squeeze the reader into a 24rem column. */}
      <DialogContent className="sm:max-w-6xl w-[calc(100vw-3rem)] h-[88vh] p-0 gap-0 flex flex-col overflow-hidden">
        <DialogHeader className="px-6 py-4 shrink-0 border-b">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <DialogTitle className="text-lg truncate">
                {doc?.title ?? "Archived record"}
              </DialogTitle>
              <p className="text-xs text-muted-foreground mt-1">
                {doc?.projectName ? `${doc.projectName} · ` : ""}
                {doc?.finalizedAt
                  ? `Finalized ${format(new Date(doc.finalizedAt), "d MMM yyyy 'at' HH:mm")}`
                  : doc?.archivedAt
                    ? `Archived ${format(new Date(doc.archivedAt), "d MMM yyyy")}`
                    : ""}
              </p>
            </div>
            <Badge variant="secondary" className="shrink-0 gap-1.5">
              <IconLock className="h-3 w-3" />
              Read-only
            </Badge>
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
        ) : doc ? (
          <div className="flex-1 flex min-h-0">
            <div className="flex-1 min-w-0 overflow-hidden">
              <Editor key={doc.id} readOnly editorSerializedState={editorState} />
            </div>

            <Separator orientation="vertical" />

            <aside className="w-[320px] shrink-0 bg-muted/20">
              <ScrollArea className="h-full">
                <div className="p-4 space-y-5">
                  <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Record
                    </h3>
                    <MetaRow label="Author" value={doc.creatorName ?? "—"} />
                    <MetaRow
                      label="Created"
                      value={format(new Date(doc.createdAt), "d MMM yyyy")}
                    />
                    <MetaRow
                      label="Finalized"
                      value={
                        doc.finalizedAt
                          ? format(new Date(doc.finalizedAt), "d MMM yyyy HH:mm")
                          : "—"
                      }
                    />
                    <MetaRow label="Version" value={`v${doc.currentVersion}`} />
                    <MetaRow label="Status" value={doc.status} />
                  </section>

                  {doc.tags.length > 0 && (
                    <section className="space-y-2">
                      <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                        Tags
                      </h3>
                      <div className="flex flex-wrap gap-1">
                        {doc.tags.map((t) => (
                          <Badge key={t} variant="secondary" className="text-[10px]">
                            {t}
                          </Badge>
                        ))}
                      </div>
                    </section>
                  )}

                  <section className="space-y-2">
                    <h3 className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      Electronic signatures
                    </h3>

                    {doc.signatures.length === 0 ? (
                      <p className="text-xs text-muted-foreground leading-relaxed">
                        No signature is recorded against this record.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {doc.signatures.map((s) => (
                          <div
                            key={s.id}
                            className="rounded-md border bg-background p-3 space-y-1.5"
                          >
                            <div className="flex items-center gap-1.5">
                              {s.invalidatedAt ? (
                                <IconAlertTriangle className="h-3.5 w-3.5 text-destructive" />
                              ) : (
                                <IconShieldCheck className="h-3.5 w-3.5 text-emerald-600" />
                              )}
                              <span className="text-xs font-medium">{s.signerName}</span>
                              <Badge variant="outline" className="text-[9px] ml-auto">
                                {s.meaning}
                              </Badge>
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {s.signerRole} · {s.signerEmail}
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {format(new Date(s.signedAt), "d MMM yyyy 'at' HH:mm")}
                            </div>
                            {s.reason && (
                              <div className="text-[11px] italic">{s.reason}</div>
                            )}
                            <div className="text-[10px] text-muted-foreground font-mono break-all pt-1 border-t">
                              {s.contentHash}
                            </div>
                            {s.invalidatedAt && (
                              <div className="text-[11px] text-destructive">
                                Invalidated: {s.invalidationReason ?? "no reason recorded"}
                              </div>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </section>

                  <p className="text-[11px] text-muted-foreground leading-relaxed pt-2 border-t">
                    This record is finalized and held in the archive. Its content is bound
                    to the signature above by the hash shown, so any alteration would be
                    detectable. It cannot be edited from this view.
                  </p>
                </div>
              </ScrollArea>
            </aside>
          </div>
        ) : (
          <div className="flex-1 flex items-center justify-center text-muted-foreground gap-2">
            <IconFileText className="h-5 w-5" />
            <span className="text-sm">Nothing to show</span>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function MetaRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs">
      <span className="text-muted-foreground shrink-0">{label}</span>
      <span className="text-right truncate">{value}</span>
    </div>
  );
}
