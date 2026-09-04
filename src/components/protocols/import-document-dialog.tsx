"use client";

import * as React from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import {
  IconUpload,
  IconFile,
  IconLoader2,
  IconCheck,
  IconSparkles,
  IconChevronDown,
  IconChevronUp,
} from "@tabler/icons-react";
import { toast } from "sonner";
import { createProtocolTemplateAction } from "@/src/lib/actions/protocol-templates";
import { getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import type { ProtocolStep } from "@/src/types";

interface ParsedProtocol {
  name: string;
  description: string;
  category: string;
  steps: ProtocolStep[];
}

interface ImportDocumentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  organizationId: string;
  orgSlug: string;
  onCreated?: () => void;
}

export function ImportDocumentDialog({
  open,
  onOpenChange,
  organizationId,
  orgSlug,
  onCreated,
}: ImportDocumentDialogProps) {
  const [stage, setStage] = React.useState<"upload" | "parsing" | "review" | "saving">("upload");
  const [selectedFile, setSelectedFile] = React.useState<File | null>(null);
  const [parsed, setParsed] = React.useState<ParsedProtocol | null>(null);
  const [expandedStep, setExpandedStep] = React.useState<string | null>(null);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const reset = () => {
    setStage("upload");
    setSelectedFile(null);
    setParsed(null);
    setExpandedStep(null);
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] ?? null;
    setSelectedFile(file);
  };

  const handleParse = async () => {
    if (!selectedFile) { toast.error("Select a file first"); return; }
    setStage("parsing");

    const formData = new FormData();
    formData.append("file", selectedFile);

    try {
      const res = await fetch("/api/protocols/parse-document", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok || !data.success) {
        toast.error(data.error ?? "Failed to parse document");
        setStage("upload");
        return;
      }
      setParsed(data.data);
      setStage("review");
    } catch {
      toast.error("Network error");
      setStage("upload");
    }
  };

  const handleSave = async () => {
    if (!parsed) return;
    setStage("saving");

    const result = await createProtocolTemplateAction({
      name: parsed.name,
      description: parsed.description,
      category: parsed.category,
      organizationId,
      steps: parsed.steps,
      orgSlug,
    });

    if (result.success) {
      toast.success("Protocol created from document");
      onCreated?.();
      onOpenChange(false);
      reset();
    } else {
      toast.error(result.error ?? "Failed to create protocol");
      setStage("review");
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { onOpenChange(v); if (!v) reset(); }}>
      <DialogContent className="sm:max-w-2xl max-h-[85vh] overflow-hidden flex flex-col">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IconSparkles className="h-5 w-5 text-[var(--accent-purple)]" />
            Import Protocol from Document
          </DialogTitle>
          <DialogDescription>
            Upload a PDF or text document — AI will automatically extract and structure the protocol steps into a checklist.
          </DialogDescription>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto py-2 space-y-4">
          {stage === "upload" && (
            <div className="space-y-4">
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.txt,.md,.doc,.docx"
                className="hidden"
                onChange={handleFileSelect}
              />
              <div
                className="border-2 border-dashed border-muted rounded-lg p-8 text-center cursor-pointer hover:border-muted-foreground/40 transition-colors"
                onClick={() => fileInputRef.current?.click()}
              >
                {selectedFile ? (
                  <div className="flex flex-col items-center gap-2">
                    <IconFile className="h-8 w-8 text-[var(--accent-blue)]" />
                    <p className="font-medium text-sm">{selectedFile.name}</p>
                    <p className="text-xs text-muted-foreground">
                      {(selectedFile.size / 1024).toFixed(1)} KB
                    </p>
                    <Button variant="ghost" size="sm" onClick={(e) => { e.stopPropagation(); setSelectedFile(null); }}>
                      Change file
                    </Button>
                  </div>
                ) : (
                  <div className="flex flex-col items-center gap-2">
                    <IconUpload className="h-8 w-8 text-muted-foreground" />
                    <p className="text-sm font-medium">Click to select a document</p>
                    <p className="text-xs text-muted-foreground">PDF, TXT, MD, DOC, DOCX (max 10 MB)</p>
                  </div>
                )}
              </div>
            </div>
          )}

          {stage === "parsing" && (
            <div className="flex flex-col items-center gap-4 py-8">
              <IconLoader2 className="h-10 w-10 animate-spin text-[var(--accent-purple)]" />
              <div className="text-center">
                <p className="font-medium">Analyzing document...</p>
                <p className="text-sm text-muted-foreground mt-1">AI is extracting protocol steps from your document</p>
              </div>
            </div>
          )}

          {stage === "review" && parsed && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 p-3 rounded-lg bg-[var(--accent-green)]/10 border border-[var(--accent-green)]/30">
                <IconCheck className="h-4 w-4 text-[var(--accent-green)] shrink-0" />
                <p className="text-sm text-[var(--accent-green)]">
                  AI extracted {parsed.steps.length} steps from your document. Review and save.
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Protocol Name</Label>
                  <Input
                    value={parsed.name}
                    onChange={(e) => setParsed({ ...parsed, name: e.target.value })}
                    className="h-8 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">Category</Label>
                  <Input
                    value={parsed.category}
                    onChange={(e) => setParsed({ ...parsed, category: e.target.value })}
                    className="h-8 text-sm"
                  />
                </div>
              </div>

              <div className="space-y-2">
                <Label className="text-xs text-muted-foreground">Extracted Steps ({parsed.steps.length})</Label>
                <div className="space-y-2 max-h-[320px] overflow-y-auto pr-1">
                  {parsed.steps.map((step, idx) => (
                    <Card key={step.id} className="shadow-none border-muted/60">
                      <CardContent className="pt-3 pb-3">
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2 flex-1 min-w-0">
                            <span className="text-xs font-mono text-muted-foreground w-5 shrink-0 mt-0.5">
                              {step.order}.
                            </span>
                            <div className="flex-1 min-w-0">
                              <p className="text-sm font-medium truncate">{step.title}</p>
                              {step.instructions && (
                                <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{step.instructions}</p>
                              )}
                              <div className="flex items-center gap-2 mt-1">
                                {step.duration && (
                                  <Badge variant="outline" className="text-[10px] h-4">{step.duration}</Badge>
                                )}
                                {step.fields.length > 0 && (
                                  <Badge variant="secondary" className="text-[10px] h-4">
                                    {step.fields.length} field{step.fields.length > 1 ? "s" : ""}
                                  </Badge>
                                )}
                              </div>
                            </div>
                          </div>
                          {step.fields.length > 0 && (
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-6 w-6 shrink-0"
                              onClick={() => setExpandedStep(expandedStep === step.id ? null : step.id)}
                            >
                              {expandedStep === step.id
                                ? <IconChevronUp className="h-3 w-3" />
                                : <IconChevronDown className="h-3 w-3" />
                              }
                            </Button>
                          )}
                        </div>
                        {expandedStep === step.id && step.fields.length > 0 && (
                          <div className="mt-2 ml-7 space-y-1">
                            {step.fields.map((field) => (
                              <div key={field.id} className="flex items-center gap-2 text-xs text-muted-foreground">
                                <span className="font-medium">{field.name}</span>
                                <Badge variant="outline" className="text-[10px] h-4">{field.type}</Badge>
                                {field.unit && <span>{field.unit}</span>}
                                {field.required && <span className="text-[var(--accent-red)]">required</span>}
                              </div>
                            ))}
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  ))}
                </div>
              </div>
            </div>
          )}

          {stage === "saving" && (
            <div className="flex flex-col items-center gap-4 py-8">
              <IconLoader2 className="h-10 w-10 animate-spin text-[var(--accent-blue)]" />
              <p className="font-medium">Saving protocol...</p>
            </div>
          )}
        </div>

        <DialogFooter className="pt-2 border-t shrink-0">
          <Button variant="outline" onClick={() => { onOpenChange(false); reset(); }}>
            Cancel
          </Button>
          {stage === "upload" && (
            <Button onClick={handleParse} disabled={!selectedFile} className="gap-1.5">
              <IconSparkles className="h-4 w-4" />
              Analyze with AI
            </Button>
          )}
          {stage === "review" && (
            <>
              <Button variant="outline" onClick={() => setStage("upload")}>
                Upload Different File
              </Button>
              <Button onClick={handleSave} className="gap-1.5">
                <IconCheck className="h-4 w-4" />
                Save Protocol
              </Button>
            </>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
