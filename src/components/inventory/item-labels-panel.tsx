"use client";

import * as React from "react";
import {
  IconQrcode,
  IconPrinter,
  IconLoader2,
  IconSearch,
  IconCheck,
} from "@tabler/icons-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { cn } from "@/src/lib/utils";
import { getItemLabelsAction, type ItemLabel } from "@/src/lib/actions/stock-takeout";

/**
 * Printable shelf labels.
 *
 * One QR per item, stuck to the shelf or bin. Somebody takes stock, scans the
 * label with their phone, and Archon records who and when — which removes the
 * step everyone forgets, which is telling the system afterwards.
 */
export function ItemLabelsPanel({
  open,
  onOpenChange,
  orgSlug,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
}) {
  const [labels, setLabels] = React.useState<ItemLabel[]>([]);
  const [loading, setLoading] = React.useState(true);
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [search, setSearch] = React.useState("");
  const [qrCodes, setQrCodes] = React.useState<Map<string, string>>(new Map());

  React.useEffect(() => {
    if (!open) return;
    setLoading(true);
    void getItemLabelsAction(orgSlug).then((result) => {
      if ("data" in result && result.data) {
        setLabels(result.data);
        setSelected(new Set(result.data.map((l) => l.itemId)));
      }
      setLoading(false);
    });
  }, [open, orgSlug]);

  // Render every QR once the labels are known; printing needs them as images.
  React.useEffect(() => {
    if (labels.length === 0) return;
    let cancelled = false;

    void import("qrcode").then(async (QR) => {
      const map = new Map<string, string>();
      for (const label of labels) {
        map.set(
          label.itemId,
          await QR.toDataURL(label.url, { errorCorrectionLevel: "M", margin: 1, width: 240 }),
        );
      }
      if (!cancelled) setQrCodes(map);
    });

    return () => {
      cancelled = true;
    };
  }, [labels]);

  const visible = React.useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return labels;
    return labels.filter(
      (l) =>
        l.name.toLowerCase().includes(q) || (l.location ?? "").toLowerCase().includes(q),
    );
  }, [labels, search]);

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const print = () => {
    const chosen = labels.filter((l) => selected.has(l.itemId));
    if (chosen.length === 0) return;

    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) return;

    const cards = chosen
      .map(
        (l) => `
        <div class="label">
          <img src="${qrCodes.get(l.itemId) ?? ""}" alt="" />
          <div class="name">${escapeHtml(l.name)}</div>
          <div class="meta">${escapeHtml(l.location ?? "")}</div>
          <div class="hint">Scan to take out</div>
        </div>`,
      )
      .join("");

    win.document.write(`
      <html><head><title>Stock labels</title>
      <style>
        @page { margin: 10mm; }
        body { font-family: system-ui, -apple-system, sans-serif; margin: 0; }
        .sheet { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6mm; }
        .label {
          border: 1px solid #111; border-radius: 6px; padding: 6mm 4mm;
          text-align: center; break-inside: avoid; page-break-inside: avoid;
        }
        .label img { width: 34mm; height: 34mm; }
        .name { font-size: 11pt; font-weight: 600; margin-top: 3mm; line-height: 1.25; }
        .meta { font-size: 8pt; color: #555; margin-top: 1mm; }
        .hint { font-size: 7pt; color: #888; margin-top: 2mm; text-transform: uppercase; letter-spacing: 0.06em; }
      </style></head>
      <body onload="window.print()">
        <div class="sheet">${cards}</div>
      </body></html>
    `);
    win.document.close();
  };

  const ready = qrCodes.size >= labels.length && labels.length > 0;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-3xl w-[calc(100vw-3rem)] max-h-[85vh] flex flex-col p-0">
        <DialogHeader className="px-6 pt-6 pb-4 shrink-0">
          <DialogTitle className="flex items-center gap-2">
            <IconQrcode className="h-5 w-5" />
            Shelf labels
          </DialogTitle>
          <DialogDescription>
            Print these and stick one on each shelf or bin. Anyone taking stock scans the
            label with their phone and it is recorded against them automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="px-6 pb-3 flex items-center gap-3 shrink-0">
          <div className="relative flex-1">
            <IconSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter items"
              className="pl-8 h-8 text-xs"
            />
          </div>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            onClick={() => setSelected(new Set(labels.map((l) => l.itemId)))}
          >
            All
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="h-8 text-xs"
            onClick={() => setSelected(new Set())}
          >
            None
          </Button>
        </div>

        <ScrollArea className="flex-1 min-h-0">
          <div className="px-6 pb-6">
            {loading ? (
              <div className="flex justify-center py-12">
                <IconLoader2 className="h-5 w-5 animate-spin text-muted-foreground" />
              </div>
            ) : labels.length === 0 ? (
              <p className="text-sm text-muted-foreground text-center py-12">
                No stock items yet. Receive something first and its label appears here.
              </p>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {visible.map((label) => {
                  const isSelected = selected.has(label.itemId);
                  return (
                    <button
                      key={label.itemId}
                      type="button"
                      onClick={() => toggle(label.itemId)}
                      className={cn(
                        "rounded-lg border p-3 text-center transition-colors relative",
                        isSelected ? "border-primary bg-primary/5" : "hover:bg-muted/40",
                      )}
                    >
                      {isSelected && (
                        <span className="absolute top-1.5 right-1.5 h-4 w-4 rounded-full bg-primary text-primary-foreground flex items-center justify-center">
                          <IconCheck className="h-2.5 w-2.5" />
                        </span>
                      )}
                      {qrCodes.has(label.itemId) ? (
                        /* eslint-disable-next-line @next/next/no-img-element */
                        <img
                          src={qrCodes.get(label.itemId)}
                          alt=""
                          className="w-full aspect-square rounded"
                        />
                      ) : (
                        <div className="w-full aspect-square rounded bg-muted flex items-center justify-center">
                          <IconLoader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                        </div>
                      )}
                      <div className="text-[11px] font-medium mt-2 line-clamp-2">
                        {label.name}
                      </div>
                      {label.location && (
                        <div className="text-[10px] text-muted-foreground truncate">
                          {label.location}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </ScrollArea>

        <DialogFooter className="px-6 py-4 border-t shrink-0 sm:justify-between">
          <span className="text-xs text-muted-foreground self-center">
            {selected.size} of {labels.length} selected
          </span>
          <Button onClick={print} disabled={!ready || selected.size === 0}>
            <IconPrinter className="h-4 w-4 mr-1.5" />
            Print {selected.size} label{selected.size === 1 ? "" : "s"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
