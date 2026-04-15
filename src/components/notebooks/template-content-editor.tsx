"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { Editor } from "@/components/blocks/editor-x/editor";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { SerializedEditorState } from "lexical";
import { updateNotebookAction } from "@/src/lib/actions/notebooks";
import type { Notebook } from "@/src/types";
import { IconArrowLeft, IconDeviceFloppy } from "@tabler/icons-react";
import Link from "next/link";

interface TemplateContentEditorProps {
  template: Notebook;
  orgSlug: string;
}

export function TemplateContentEditor({ template, orgSlug }: TemplateContentEditorProps) {
  const router = useRouter();
  const [title, setTitle] = React.useState(template.title);
  const [editorContent, setEditorContent] = React.useState<SerializedEditorState | null>(() => {
    try {
      return template.content ? JSON.parse(template.content) : null;
    } catch {
      return null;
    }
  });
  const [isSaving, setIsSaving] = React.useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    const result = await updateNotebookAction(template.id, {
      title: title.trim() || template.title,
      content: editorContent ? JSON.stringify(editorContent) : "",
      orgSlug,
    });
    setIsSaving(false);
    if (result.success) {
      toast.success("Template saved");
    } else {
      toast.error(result.error ?? "Failed to save template");
    }
  };

  return (
    <div className="h-full flex flex-col">
      {/* Topbar */}
      <div className="flex items-center justify-between px-4 py-2 border-b border-border bg-surface-1 shrink-0">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" asChild className="gap-1.5">
            <Link href={`/${orgSlug}/eln/templates`}>
              <IconArrowLeft className="h-4 w-4" />
              Templates
            </Link>
          </Button>
          <span className="text-muted-foreground">/</span>
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="h-8 w-64 text-sm font-medium border-transparent bg-transparent hover:border-border focus:border-border"
            placeholder="Template title..."
          />
        </div>
        <div className="flex items-center gap-2">
          <span className="text-xs text-muted-foreground px-2 py-1 rounded bg-muted">Template</span>
          <Button size="sm" onClick={handleSave} disabled={isSaving} className="gap-1.5">
            <IconDeviceFloppy className="h-4 w-4" />
            {isSaving ? "Saving..." : "Save Template"}
          </Button>
        </div>
      </div>

      {/* Editor */}
      <div className="flex-1 overflow-hidden">
        <Editor
          editorSerializedState={editorContent ?? undefined}
          onSerializedChange={(state) => setEditorContent(state)}
        />
      </div>
    </div>
  );
}
