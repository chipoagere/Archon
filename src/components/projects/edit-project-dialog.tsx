"use client";

import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { updateProjectAction } from "@/src/lib/actions/projects";
import { Project } from "@/src/types";
import { toast } from "sonner";
import { IconPencil } from "@tabler/icons-react";

interface EditProjectDialogProps {
  project: Project;
  orgSlug: string;
  trigger?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function EditProjectDialog({ project, orgSlug, trigger, open: controlledOpen, onOpenChange: setControlledOpen }: EditProjectDialogProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [name, setName] = React.useState(project.name);
  const [description, setDescription] = React.useState(project.description || "");
  const [isSaving, setIsSaving] = React.useState(false);

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = isControlled ? setControlledOpen : setInternalOpen;

  // Reset form when project changes
  React.useEffect(() => {
    setName(project.name);
    setDescription(project.description || "");
  }, [project]);

  const handleUpdate = async () => {
    if (!name.trim()) return;

    setIsSaving(true);
    const result = await updateProjectAction(project.id, {
      name,
      description,
      orgSlug
    });
    setIsSaving(false);

    if (result.success) {
      toast.success("Research updated successfully");
      setOpen?.(false);
    } else {
      toast.error("Failed to update research");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button variant="ghost" size="icon" className="h-6 w-6">
            <IconPencil className="h-3.5 w-3.5 text-muted-foreground" />
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Edit Research</DialogTitle>
          <DialogDescription>
            Update research details.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="edit-name">Research Name</Label>
            <Input
              id="edit-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Research Name"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="edit-description">Description</Label>
            <Input
              id="edit-description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Description"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen?.(false)} disabled={isSaving}>
            Cancel
          </Button>
          <Button onClick={handleUpdate} disabled={isSaving}>
            {isSaving ? "Saving..." : "Save Changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
