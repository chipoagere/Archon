"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "sonner";
import { storeSpecimenAction } from "@/src/lib/actions/specimen-archive";

interface StoreSpecimenDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storageUnitId: string;
  orgSlug: string;
  onSuccess: () => void;
}

export function StoreSpecimenDialog({
  open,
  onOpenChange,
  storageUnitId,
  orgSlug,
  onSuccess,
}: StoreSpecimenDialogProps) {
  const [sampleId, setSampleId] = React.useState("");
  const [position, setPosition] = React.useState("");
  const [notes, setNotes] = React.useState("");
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setSampleId("");
      setPosition("");
      setNotes("");
    }
  }, [open]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!sampleId.trim()) {
      toast.error("Sample ID is required");
      return;
    }

    setSaving(true);
    try {
      const result = await storeSpecimenAction(
        orgSlug,
        sampleId.trim(),
        storageUnitId,
        position.trim() || null,
        notes.trim() || null,
      );

      if (result.error) {
        toast.error(result.error);
      } else {
        toast.success("Specimen stored successfully");
        onSuccess();
        onOpenChange(false);
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Store Specimen</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4 py-2">
          <div className="space-y-1.5">
            <Label htmlFor="specimen-sample-id">Sample ID *</Label>
            <Input
              id="specimen-sample-id"
              placeholder="Enter sample ID"
              value={sampleId}
              onChange={(e) => setSampleId(e.target.value)}
              autoFocus
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="specimen-position">Position</Label>
            <Input
              id="specimen-position"
              placeholder="e.g. A1, Slot 3, Row 2"
              value={position}
              onChange={(e) => setPosition(e.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="specimen-notes">Notes</Label>
            <Textarea
              id="specimen-notes"
              rows={2}
              placeholder="Optional storage notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
            />
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Storing..." : "Store Specimen"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
