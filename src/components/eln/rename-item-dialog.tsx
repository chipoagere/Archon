"use client";

import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateNotebookAction } from "@/src/lib/actions/notebooks";
import { toast } from "sonner";

interface RenameItemDialogProps {
  item: { id: string; title: string; type: "FOLDER" | "ENTRY" };
  orgSlug: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSuccess: (newName: string) => void;
}

export function RenameItemDialog({ item, orgSlug, open, onOpenChange, onSuccess }: RenameItemDialogProps) {
  const [name, setName] = React.useState(item.title);
  const [isSaving, setIsSaving] = React.useState(false);

  React.useEffect(() => {
    setName(item.title);
  }, [item.title, open]);

  const handleUpdate = async () => {
    if (!name.trim()) return;

    setIsSaving(true);
    const result = await updateNotebookAction(item.id, {
      title: name,
      orgSlug
    });
    setIsSaving(false);

    if (result.success) {
      toast.success("Renamed successfully");
      onSuccess(name);
      onOpenChange(false);
    } else {
      toast.error("Failed to rename");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Rename {item.type === "FOLDER" ? "Folder" : "Entry"}</DialogTitle>
          <DialogDescription>
            Enter a new name for this item.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="rename-input">Name</Label>
            <Input
              id="rename-input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              autoFocus
              onKeyDown={(e) => {
                if (e.key === "Enter") handleUpdate();
              }}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={handleUpdate} disabled={isSaving}>
            {isSaving ? "Saving..." : "Rename"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
