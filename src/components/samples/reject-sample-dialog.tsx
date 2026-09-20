"use client";

import * as React from "react";
import { IconLoader2, IconBan } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { rejectSampleAction } from "@/src/lib/actions/samples";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  sampleId: string;
  sampleExternalId: string;
  stageName: string;
  onRejected: (reason: string) => void;
}

/** Stops the sample at a quality-gate stage — see StageDefinition.allowReject. */
export function RejectSampleDialog({
  open,
  onOpenChange,
  orgSlug,
  sampleId,
  sampleExternalId,
  stageName,
  onRejected,
}: Props) {
  const [busy, setBusy] = React.useState(false);
  const [reason, setReason] = React.useState("");

  React.useEffect(() => {
    if (!open) setReason("");
  }, [open]);

  const submit = async () => {
    if (!reason.trim()) return;
    setBusy(true);
    try {
      const result = await rejectSampleAction(sampleId, reason.trim(), orgSlug);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Sample rejected", { description: "The workflow stops here." });
      onOpenChange(false);
      onRejected(reason.trim());
    } catch {
      toast.error("The sample could not be rejected.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <IconBan className="size-5" />
            Reject sample
          </DialogTitle>
          <DialogDescription>
            {sampleExternalId} · at {stageName}
          </DialogDescription>
        </DialogHeader>

        <p className="text-sm text-muted-foreground">
          This stops the sample here — no further testing, no report. This cannot be undone from
          this screen; a new sample must be registered if one is re-received.
        </p>

        <div className="space-y-1.5">
          <Label htmlFor="reject-reason">
            Reason <span className="text-destructive">*</span>
          </Label>
          <Textarea
            id="reject-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            disabled={busy}
            placeholder="e.g. Haemolysed specimen, insufficient volume, unlabelled container..."
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={submit} disabled={busy || !reason.trim()} className="gap-2">
            {busy ? <IconLoader2 className="size-4 animate-spin" /> : <IconBan className="size-4" />}
            Reject sample
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
