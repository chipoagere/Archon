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
import { Switch } from "@/components/ui/switch";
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
  /** The research's sample folders — "Blood", "Tissue". */
  folders?: { id: string; name: string; color: string }[];
  /**
   * Pre-selected folder, normally whichever one the person is looking at.
   * Registering a sample while viewing "Blood" should file it in Blood without
   * asking them to say so a second time.
   */
  defaultFolderId?: string | null;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}

export function CreateSampleDialog({
  children,
  projectId,
  workflows,
  orgSlug,
  orgMembers = [],
  folders = [],
  defaultFolderId = null,
  open: controlledOpen,
  onOpenChange: setControlledOpen,
}: CreateSampleDialogProps) {
  const [internalOpen, setInternalOpen] = React.useState(false);
  const [autoGenerateId, setAutoGenerateId] = React.useState(true);
  const [externalId, setExternalId] = React.useState("");
  const [workflowId, setWorkflowId] = React.useState(workflows[0]?.id || "");
  const [assignedTo, setAssignedTo] = React.useState<string>("unassigned");
  const [folderId, setFolderId] = React.useState<string>(defaultFolderId ?? "unfiled");
  const [isCreating, setIsCreating] = React.useState(false);

  // Follow the folder being viewed. Without this, opening the dialog from
  // "Tissue" after having last used it from "Blood" would silently keep Blood.
  React.useEffect(() => {
    setFolderId(defaultFolderId ?? "unfiled");
  }, [defaultFolderId]);

  const router = useRouter();
  const isControlled = controlledOpen !== undefined;
  const open = isControlled ? controlledOpen : internalOpen;
  const setOpen = isControlled ? setControlledOpen : setInternalOpen;

  const handleCreate = async () => {
    if ((!autoGenerateId && !externalId.trim()) || !workflowId) return;

    setIsCreating(true);
    const result = await createSampleAction({
      externalId: autoGenerateId ? undefined : externalId.trim(),
      projectId,
      workflowId,
      folderId: folderId === "unfiled" ? null : folderId,
      assignedTo: assignedTo === "unassigned" ? null : assignedTo,
      orgSlug,
    });
    setIsCreating(false);

    if (result.success) {
      toast.success(
        autoGenerateId && result.data
          ? `Sample ${result.data.externalId} created`
          : "Sample created successfully",
      );
      setOpen?.(false);
      setExternalId("");
      setAssignedTo("unassigned");
      setFolderId(defaultFolderId ?? "unfiled");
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
            <div className="flex items-center justify-between">
              <Label htmlFor="externalId">Sample ID</Label>
              <div className="flex items-center gap-1.5">
                <Switch
                  id="autoGenerateId"
                  checked={autoGenerateId}
                  onCheckedChange={setAutoGenerateId}
                />
                <Label htmlFor="autoGenerateId" className="text-xs font-normal text-muted-foreground">
                  Auto-generate
                </Label>
              </div>
            </div>
            {autoGenerateId ? (
              <p className="text-sm text-muted-foreground rounded-md border border-dashed px-3 py-2">
                Archon will assign the next ID on save (e.g. S-{new Date().toISOString().slice(0, 10).replace(/-/g, "")}-0001).
              </p>
            ) : (
              <Input
                id="externalId"
                placeholder="e.g. MSQ-2024-001"
                value={externalId}
                onChange={(e) => setExternalId(e.target.value)}
              />
            )}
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
          {folders.length > 0 && (
            <div className="grid gap-2">
              <Label htmlFor="folder">Folder</Label>
              <Select value={folderId} onValueChange={setFolderId}>
                <SelectTrigger>
                  <SelectValue placeholder="Unfiled" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unfiled">Unfiled</SelectItem>
                  {folders.map((f) => (
                    <SelectItem key={f.id} value={f.id}>
                      <span className="flex items-center gap-2">
                        <span
                          className="h-2.5 w-2.5 rounded-full shrink-0"
                          style={{ backgroundColor: f.color }}
                        />
                        {f.name}
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                What kind of specimen this is. Folders are also how a dataset is cut, so filing it
                now is what makes &ldquo;the blood results&rdquo; exportable later.
              </p>
            </div>
          )}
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
          <Button
            onClick={handleCreate}
            disabled={isCreating || (!autoGenerateId && !externalId.trim()) || !workflowId}
          >
            {isCreating ? "Creating..." : "Create Sample"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
