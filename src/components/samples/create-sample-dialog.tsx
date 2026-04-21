"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { IconPlus } from "@tabler/icons-react";
import { createSampleAction } from "@/src/lib/actions/samples";
import { toast } from "sonner";
import type { Workflow, User } from "@/src/types";

type OrgMember = { user: User };

interface CreateSampleDialogProps {
  children?: React.ReactNode;
  projectId: string;
  workflows: Workflow[];
  orgSlug: string;
  orgMembers?: OrgMember[];
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function CreateSampleDialog({
  children,
  projectId,
  workflows,
  orgSlug,
  orgMembers = [],
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: CreateSampleDialogProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [externalId, setExternalId] = React.useState("");
  const [workflowId, setWorkflowId] = React.useState(workflows[0]?.id || "");
  const [assignedTo, setAssignedTo] = React.useState<string>("unassigned");
  const [isCreating, setIsCreating] = React.useState(false);

  const router = useRouter();
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = isControlled ? setControlledOpen : setInternalOpen;

  const handleCreate = async () => {
    if (!externalId.trim() || !workflowId) return;

    setIsCreating(true);
    const result = await createSampleAction({
      externalId: externalId.trim(),
      projectId,
      workflowId,
      assignedTo: assignedTo === "unassigned" ? null : assignedTo,
      orgSlug,
    });
    setIsCreating(false);

    if (result.success) {
      toast.success("Sample created successfully");
      setOpen?.(false);
      setExternalId("");
      setAssignedTo("unassigned");
      router.refresh();
    } else {
      toast.error(result.error || "Failed to create sample");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children || (
          <Button className="gap-2">
            <IconPlus className="h-4 w-4" />
            New Sample
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Register New Sample</DialogTitle>
          <DialogDescription>
            Add a new sample to track through the pipeline.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="externalId">Sample ID</Label>
            <Input
              id="externalId"
              placeholder="e.g. MSQ-2024-001"
              value={externalId}
              onChange={(e) => setExternalId(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="workflow">Workflow</Label>
            <Select value={workflowId} onValueChange={setWorkflowId}>
              <SelectTrigger>
                <SelectValue placeholder="Select workflow" />
              </SelectTrigger>
              <SelectContent>
                {workflows.map((w) => (
                  <SelectItem key={w.id} value={w.id}>
                    {w.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {orgMembers.length > 0 && (
            <div className="grid gap-2">
              <Label htmlFor="assignedTo">Assign To</Label>
              <Select value={assignedTo} onValueChange={setAssignedTo}>
                <SelectTrigger>
                  <SelectValue placeholder="Unassigned" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">Unassigned</SelectItem>
                  {orgMembers.map((m) => (
                    <SelectItem key={m.user.id} value={m.user.id}>
                      {m.user.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen?.(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={isCreating || !externalId.trim() || !workflowId}>
            {isCreating ? "Creating..." : "Create Sample"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
