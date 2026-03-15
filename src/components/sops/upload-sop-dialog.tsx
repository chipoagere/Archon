"use client";

import * as React from "react";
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
import { Textarea } from "@/components/ui/textarea";
import { IconPlus } from "@tabler/icons-react";
import { createSopAction } from "@/src/lib/actions/sops";
import { toast } from "sonner";

interface UploadSopDialogProps {
  children?: React.ReactNode;
  organizationId: string;
  orgSlug: string;
}

export function UploadSopDialog({
  children,
  organizationId,
  orgSlug,
}: UploadSopDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [version, setVersion] = React.useState("v1.0");
  const [fileName, setFileName] = React.useState("");
  const [isCreating, setIsCreating] = React.useState(false);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setFileName(file.name);
      if (!title) setTitle(file.name.replace(/\.[^/.]+$/, ""));
    }
  };

  const handleCreate = async () => {
    if (!title.trim()) return;

    setIsCreating(true);
    const result = await createSopAction({
      title: title.trim(),
      description: description || undefined,
      category: category || undefined,
      version: version || undefined,
      organizationId,
      fileName: fileName || undefined,
      orgSlug,
    });
    setIsCreating(false);

    if (result.success) {
      toast.success("SOP added successfully");
      setOpen(false);
      setTitle("");
      setDescription("");
      setCategory("");
      setVersion("v1.0");
      setFileName("");
    } else {
      toast.error(result.error || "Failed to add SOP");
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children || (
          <Button className="gap-2">
            <IconPlus className="h-4 w-4" />
            Add SOP
          </Button>
        )}
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add SOP Document</DialogTitle>
          <DialogDescription>
            Upload a Standard Operating Procedure to the library.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
          <div className="grid gap-2">
            <Label htmlFor="sopTitle">Title</Label>
            <Input
              id="sopTitle"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. PCR Standard Protocol"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="sopDescription">Description</Label>
            <Textarea
              id="sopDescription"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief description of this SOP..."
              rows={2}
            />
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="grid gap-2">
              <Label htmlFor="sopCategory">Category</Label>
              <Input
                id="sopCategory"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                placeholder="e.g. PCR, Electrophoresis"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="sopVersion">Version</Label>
              <Input
                id="sopVersion"
                value={version}
                onChange={(e) => setVersion(e.target.value)}
                placeholder="v1.0"
              />
            </div>
          </div>
          <div className="grid gap-2">
            <Label htmlFor="sopFile">File (Optional)</Label>
            <Input
              id="sopFile"
              type="file"
              accept=".pdf,.doc,.docx,.txt"
              onChange={handleFileChange}
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button onClick={handleCreate} disabled={isCreating || !title.trim()}>
            {isCreating ? "Adding..." : "Add SOP"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
