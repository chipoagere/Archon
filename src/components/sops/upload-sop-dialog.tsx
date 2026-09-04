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
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Card, CardContent } from "@/components/ui/card";
import {
  IconPlus,
  IconTrash,
  IconChevronUp,
  IconChevronDown,
  IconList,
  IconFile,
} from "@tabler/icons-react";
import { createSopAction } from "@/src/lib/actions/sops";
import { toast } from "sonner";
import type { SopStep } from "@/src/types";

interface UploadSopDialogProps {
  children?: React.ReactNode;
  organizationId: string;
  orgSlug: string;
}

function generateStepId() {
  return `step_${crypto.randomUUID().slice(0, 8)}`;
}

export function UploadSopDialog({
  children,
  organizationId,
  orgSlug,
}: UploadSopDialogProps) {
  const [open, setOpen] = React.useState(false);
  const [sopType, setSopType] = React.useState<"file" | "steps">("steps");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [category, setCategory] = React.useState("");
  const [version, setVersion] = React.useState("v1.0");
  const [isCreating, setIsCreating] = React.useState(false);

  // File mode state
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  // Steps mode state
  const [steps, setSteps] = React.useState<SopStep[]>([
    { id: generateStepId(), order: 1, title: "Step 1", instructions: "" },
  ]);

  const addStep = () => {
    const nextOrder = steps.length + 1;
    setSteps([...steps, { id: generateStepId(), order: nextOrder, title: `Step ${nextOrder}`, instructions: "" }]);
  };

  const removeStep = (idx: number) => {
    setSteps(steps.filter((_, i) => i !== idx).map((s, i) => ({ ...s, order: i + 1 })));
  };

  const moveStep = (idx: number, dir: "up" | "down") => {
    const arr = [...steps];
    const swap = dir === "up" ? idx - 1 : idx + 1;
    if (swap < 0 || swap >= arr.length) return;
    [arr[idx], arr[swap]] = [arr[swap], arr[idx]];
    setSteps(arr.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const updateStep = (idx: number, updates: Partial<SopStep>) => {
    setSteps(steps.map((s, i) => (i === idx ? { ...s, ...updates } : s)));
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
    if (file && !title) setTitle(file.name.replace(/\.[^/.]+$/, ""));
  };

  const reset = () => {
    setTitle(""); setDescription(""); setCategory(""); setVersion("v1.0");
    setSelectedFile(null); setSopType("steps");
    setSteps([{ id: generateStepId(), order: 1, title: "Step 1", instructions: "" }]);
  };

  const handleCreate = async () => {
    if (!title.trim()) { toast.error("Title is required"); return; }
    if (sopType === "steps" && steps.length === 0) { toast.error("Add at least one step"); return; }

    setIsCreating(true);

    let fileUrl: string | undefined;
    let fileName: string | undefined;
    let fileMimeType: string | undefined;

    // Upload file if in file mode
    if (sopType === "file" && selectedFile) {
      const formData = new FormData();
      formData.append("file", selectedFile);
      // Scopes the upload to this organization so the download route can
      // authorise reads of the stored file.
      formData.append("orgSlug", orgSlug);
      try {
        const res = await fetch("/api/upload", { method: "POST", body: formData });
        const data = await res.json();
        if (data.success) {
          fileUrl = data.url;
          fileName = selectedFile.name;
          fileMimeType = selectedFile.type;
        } else {
          toast.error("File upload failed");
          setIsCreating(false);
          return;
        }
      } catch {
        toast.error("File upload failed");
        setIsCreating(false);
        return;
      }
    }

    const result = await createSopAction({
      title: title.trim(),
      description: description || undefined,
      category: category || undefined,
      version: version || undefined,
      organizationId,
      sopType,
      steps: sopType === "steps" ? steps : [],
      fileUrl,
      fileName,
      fileMimeType,
      orgSlug,
    });

    setIsCreating(false);

    if (result.success) {
      toast.success("SOP created successfully");
      setOpen(false);
      reset();
    } else {
      toast.error(result.error || "Failed to create SOP");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { setOpen(v); if (!v) reset(); }}>
      <DialogTrigger asChild>
        {children || (
          <Button className="gap-2">
            <IconPlus className="h-4 w-4" />
            Add SOP
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle>Create Standard Operating Procedure</DialogTitle>
          <DialogDescription>
            Build a step-by-step checklist or upload an existing SOP document.
          </DialogDescription>
        </DialogHeader>

        <div className="overflow-y-auto flex-1 py-2 pr-1 space-y-4">
          {/* Meta fields */}
          <div className="grid gap-4">
            <div className="grid gap-2">
              <Label>Title</Label>
              <Input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. PCR Sample Preparation" />
            </div>
            <div className="grid grid-cols-2 gap-4">
              <div className="grid gap-2">
                <Label>Category</Label>
                <Input value={category} onChange={(e) => setCategory(e.target.value)} placeholder="e.g. PCR, Safety" />
              </div>
              <div className="grid gap-2">
                <Label>Version</Label>
                <Input value={version} onChange={(e) => setVersion(e.target.value)} placeholder="v1.0" />
              </div>
            </div>
            <div className="grid gap-2">
              <Label>Description</Label>
              <Textarea value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Brief overview..." rows={2} />
            </div>
          </div>

          {/* Type toggle */}
          <Tabs value={sopType} onValueChange={(v) => setSopType(v as "file" | "steps")}>
            <TabsList className="w-full">
              <TabsTrigger value="steps" className="flex-1 gap-1.5">
                <IconList className="h-4 w-4" /> Step-by-Step Checklist
              </TabsTrigger>
              <TabsTrigger value="file" className="flex-1 gap-1.5">
                <IconFile className="h-4 w-4" /> File Upload
              </TabsTrigger>
            </TabsList>

            <TabsContent value="steps" className="space-y-3 pt-3">
              {steps.map((step, idx) => (
                <Card key={step.id} className="shadow-none border-muted/60">
                  <CardContent className="pt-3 space-y-2">
                    <div className="flex items-center gap-2">
                      <span className="text-xs font-mono text-muted-foreground w-5 shrink-0">{step.order}.</span>
                      <Input
                        value={step.title}
                        onChange={(e) => updateStep(idx, { title: e.target.value })}
                        className="h-8 flex-1"
                        placeholder="Step title"
                      />
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moveStep(idx, "up")} disabled={idx === 0}>
                        <IconChevronUp className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => moveStep(idx, "down")} disabled={idx === steps.length - 1}>
                        <IconChevronDown className="h-3.5 w-3.5" />
                      </Button>
                      <Button variant="ghost" size="icon" className="h-7 w-7 text-destructive" onClick={() => removeStep(idx)}>
                        <IconTrash className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                    <Textarea
                      value={step.instructions}
                      onChange={(e) => updateStep(idx, { instructions: e.target.value })}
                      placeholder="Instructions for this step..."
                      rows={2}
                      className="text-sm"
                    />
                  </CardContent>
                </Card>
              ))}
              <Button variant="outline" size="sm" className="w-full" onClick={addStep}>
                <IconPlus className="h-3.5 w-3.5 mr-1.5" /> Add Step
              </Button>
            </TabsContent>

            <TabsContent value="file" className="pt-3">
              <div className="grid gap-2">
                <Label>SOP File</Label>
                <input
                  ref={fileInputRef}
                  type="file"
                  className="hidden"
                  accept=".pdf,.doc,.docx,.txt,.csv"
                  onChange={handleFileChange}
                />
                <div
                  className="border-2 border-dashed border-muted rounded-lg p-6 text-center cursor-pointer hover:border-muted-foreground/40 transition-colors"
                  onClick={() => fileInputRef.current?.click()}
                >
                  {selectedFile ? (
                    <p className="text-sm font-medium">{selectedFile.name}</p>
                  ) : (
                    <p className="text-sm text-muted-foreground">Click to select a file (PDF, DOC, TXT)</p>
                  )}
                </div>
              </div>
            </TabsContent>
          </Tabs>
        </div>

        <DialogFooter className="pt-2 border-t">
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button onClick={handleCreate} disabled={isCreating || !title.trim()}>
            {isCreating ? "Creating..." : "Create SOP"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
