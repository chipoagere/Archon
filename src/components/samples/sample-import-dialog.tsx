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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { IconUpload } from "@tabler/icons-react";
import { bulkCreateSamplesAction } from "@/src/lib/actions/samples";
import { toast } from "sonner";
import type { Workflow } from "@/src/types";

interface SampleImportDialogProps {
  children?: React.ReactNode;
  projectId: string;
  workflows: Workflow[];
  orgSlug: string;
}

export function SampleImportDialog({
  children,
  projectId,
  workflows,
  orgSlug,
}: SampleImportDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [workflowId, setWorkflowId] = React.useState(workflows[0]?.id || "");
  const [idsText, setIdsText] = React.useState("");
  const [isImporting, setIsImporting] = React.useState(false);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (!text) return;

      // Parse CSV - take the first column of each row (skip header if it looks like one)
      const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
      const ids: string[] = [];

      for (const line of lines) {
        const firstCol = line.split(",")[0]?.trim().replace(/^["']|["']$/g, "");
        if (firstCol && firstCol.toLowerCase() !== "id" && firstCol.toLowerCase() !== "sample_id" && firstCol.toLowerCase() !== "external_id") {
          ids.push(firstCol);
        }
      }

      setIdsText(ids.join("\n"));
    };
    reader.readAsText(file);
  };

  const handleImport = async () => {
    const externalIds = idsText
      .split("\n")
      .map((id) => id.trim())
      .filter(Boolean);

    if (externalIds.length === 0 || !workflowId) return;

    setIsImporting(true);
    const result = await bulkCreateSamplesAction({
      projectId,
      workflowId,
      externalIds,
      orgSlug,
    });
    setIsImporting(false);

    if (result.success && result.data) {
      const { created, errors } = result.data;
      toast.success(`${created} samples imported`);
      if (errors.length > 0) {
        toast.warning(`${errors.length} samples failed to import`);
      }
      setOpen(false);
      setIdsText("");
    } else {
      toast.error(result.error || "Import failed");
    }
  };

  const idCount = idsText
    .split("\n")
    .map((id) => id.trim())
    .filter(Boolean).length;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {children || (
          <Button variant="outline" className="gap-2">
            <IconUpload className="h-4 w-4" />
            Import
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Import Samples</DialogTitle>
          <DialogDescription>
            Upload a CSV file or paste sample IDs (one per line) to batch-create
            samples.
          </DialogDescription>
        </DialogHeader>
        <div className="grid gap-4 py-4">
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
          <div className="grid gap-2">
            <Label htmlFor="csvFile">Upload CSV</Label>
            <Input
              id="csvFile"
              type="file"
              accept=".csv,.txt,.xlsx"
              onChange={handleFileUpload}
            />
            <p className="text-xs text-muted-foreground">
              First column will be used as sample IDs. Header row is
              auto-detected.
            </p>
          </div>
          <div className="grid gap-2">
            <Label>
              Sample IDs{" "}
              {idCount > 0 && (
                <span className="text-muted-foreground font-normal">
                  ({idCount} samples)
                </span>
              )}
            </Label>
            <Textarea
              value={idsText}
              onChange={(e) => setIdsText(e.target.value)}
              placeholder="MSQ-2024-001&#10;MSQ-2024-002&#10;MSQ-2024-003"
              rows={8}
              className="font-mono text-sm"
            />
          </div>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>
            Cancel
          </Button>
          <Button
            onClick={handleImport}
            disabled={isImporting || idCount === 0 || !workflowId}
          >
            {isImporting ? "Importing..." : `Import ${idCount} Samples`}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
