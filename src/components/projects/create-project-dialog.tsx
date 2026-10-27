"use client";

import * as React from "react";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { createResearchAction } from "@/src/lib/actions/research";
import { useOrg } from "@/src/components/providers/org-provider";
import { toast } from "sonner";
import { IconPlus } from "@tabler/icons-react";

interface CreateProjectDialogProps {
  children?: React.ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

/**
 * Quick-create from the sidebar switcher. Shares `createResearchAction` with
 * the full `/projects` list view rather than its own path — the two used to
 * diverge (this dialog called a legacy `createProjectAction` that skipped the
 * plan's concurrent-research limit and never added the creator as the
 * research's `researchMember` lead row, leaving a research with nobody
 * officially on it).
 */
export function CreateProjectDialog({ children, open: controlledOpen, onOpenChange: setControlledOpen }: CreateProjectDialogProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const { organization } = useOrg();
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [isCreating, setIsCreating] = React.useState(false);

  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = isControlled ? setControlledOpen : setInternalOpen;

  const handleCreate = async () => {
    if (!name.trim() || !organization) return;

    setIsCreating(true);
    const result = await createResearchAction(organization.slug, {
      name,
      description: description || undefined,
    });
    setIsCreating(false);

    if (result.success) {
      toast.success(`"${name}" opened.`);
      setOpen?.(false);
      setName("");
      setDescription("");
      window.location.reload();
    } else {
      toast.error(result.error || "Failed to create research");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children || (
          <Button className="gap-2">
            <IconPlus className="h-4 w-4" />
            New Research
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Create Research</DialogTitle>
          <DialogDescription>
            Open a new research to organize samples, protocols and datasets under.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="name">Research Name</Label>
            <Input
              id="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Phase II Trial"
              autoFocus
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="description">Description (Optional)</Label>
            <Input
              id="description"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description of the research"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen?.(false)} disabled={isCreating}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={isCreating}>
            {isCreating ? "Creating..." : "Create Research"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
