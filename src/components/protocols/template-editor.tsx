"use client";

import * as React from "react";
import {
  IconPlus,
  IconTrash,
  IconChevronDown,
  IconChevronUp,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardHeader,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import {
  createProtocolTemplateAction,
  updateProtocolTemplateAction,
} from "@/src/lib/actions/protocol-templates";
import { toast } from "sonner";
import { useRouter } from "next/navigation";
import type { ProtocolTemplate, ProtocolStep, ProtocolStepField } from "@/src/types";

interface TemplateEditorProps {
  template?: ProtocolTemplate;
  organizationId: string;
  orgSlug: string;
}

export function TemplateEditor({
  template,
  organizationId,
  orgSlug,
}: TemplateEditorProps) {
  const router = useRouter();
  const [name, setName] = React.useState(template?.name || "");
  const [description, setDescription] = React.useState(
    template?.description || "",
  );
  const [category, setCategory] = React.useState(template?.category || "");
  const [steps, setSteps] = React.useState<ProtocolStep[]>(
    (template?.steps as ProtocolStep[]) || [
      {
        id: "step_1",
        order: 1,
        title: "Step 1",
        instructions: "",
        fields: [],
      },
    ],
  );
  const [isSaving, setIsSaving] = React.useState(false);

  const handleSave = async () => {
    if (!name.trim() || steps.length === 0) {
      toast.error("Name and at least one step are required");
      return;
    }

    setIsSaving(true);

    if (template) {
      const result = await updateProtocolTemplateAction(template.id, {
        name,
        description,
        category,
        steps,
        orgSlug,
      });
      if (result.success) {
        toast.success("Template updated");
        router.push(`/${orgSlug}/protocols`);
      } else {
        toast.error(result.error || "Failed to update");
      }
    } else {
      const result = await createProtocolTemplateAction({
        name,
        description,
        category,
        organizationId,
        steps,
        orgSlug,
      });
      if (result.success) {
        toast.success("Template created");
        router.push(`/${orgSlug}/protocols`);
      } else {
        toast.error(result.error || "Failed to create");
      }
    }

    setIsSaving(false);
  };

  const addStep = () => {
    const nextOrder = steps.length + 1;
    setSteps([
      ...steps,
      {
        id: `step_${nextOrder}`,
        order: nextOrder,
        title: `Step ${nextOrder}`,
        instructions: "",
        fields: [],
      },
    ]);
  };

  const removeStep = (index: number) => {
    setSteps(
      steps
        .filter((_, i) => i !== index)
        .map((s, i) => ({ ...s, order: i + 1 })),
    );
  };

  const moveStep = (index: number, direction: "up" | "down") => {
    const newSteps = [...steps];
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= newSteps.length) return;
    [newSteps[index], newSteps[swapIndex]] = [newSteps[swapIndex], newSteps[index]];
    setSteps(newSteps.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const updateStep = (index: number, updates: Partial<ProtocolStep>) => {
    setSteps(steps.map((s, i) => (i === index ? { ...s, ...updates } : s)));
  };

  const addField = (stepIndex: number) => {
    const step = steps[stepIndex];
    const fieldId = `field_${step.fields.length + 1}`;
    updateStep(stepIndex, {
      fields: [...step.fields, { id: fieldId, name: "New Field", type: "text" }],
    });
  };

  const updateField = (
    stepIndex: number,
    fieldIndex: number,
    updates: Partial<ProtocolStepField>,
  ) => {
    const step = steps[stepIndex];
    const newFields = step.fields.map((f, i) =>
      i === fieldIndex ? { ...f, ...updates } : f,
    );
    updateStep(stepIndex, { fields: newFields });
  };

  const removeField = (stepIndex: number, fieldIndex: number) => {
    const step = steps[stepIndex];
    updateStep(stepIndex, {
      fields: step.fields.filter((_, i) => i !== fieldIndex),
    });
  };

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <div className="space-y-1">
        <h1 className="text-3xl font-bold tracking-tight">
          {template ? "Edit Template" : "New Protocol Template"}
        </h1>
        <p className="text-sm text-muted-foreground">
          Define protocol steps and data fields.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <div className="grid gap-2">
          <Label>Name</Label>
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. PCR Setup & Run"
          />
        </div>
        <div className="grid gap-2">
          <Label>Category</Label>
          <Input
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="e.g. PCR"
          />
        </div>
        <div className="grid gap-2">
          <Label>Description</Label>
          <Input
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Brief description..."
          />
        </div>
      </div>

      <Separator />

      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <Label className="text-base">Steps</Label>
          <Button variant="outline" size="sm" onClick={addStep}>
            <IconPlus className="h-4 w-4 mr-1" />
            Add Step
          </Button>
        </div>

        {steps.map((step, stepIdx) => (
          <Card key={stepIdx} className="shadow-none border-muted/60">
            <CardHeader className="py-3">
              <div className="flex items-center gap-2">
                <span className="text-xs font-mono text-muted-foreground w-6">
                  {step.order}
                </span>
                <Input
                  value={step.title}
                  onChange={(e) =>
                    updateStep(stepIdx, { title: e.target.value })
                  }
                  className="h-8 flex-1"
                  placeholder="Step title"
                />
                <Input
                  value={step.duration || ""}
                  onChange={(e) =>
                    updateStep(stepIdx, { duration: e.target.value })
                  }
                  className="h-8 w-24"
                  placeholder="Duration"
                />
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => moveStep(stepIdx, "up")}
                  disabled={stepIdx === 0}
                >
                  <IconChevronUp className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8"
                  onClick={() => moveStep(stepIdx, "down")}
                  disabled={stepIdx === steps.length - 1}
                >
                  <IconChevronDown className="h-4 w-4" />
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  className="h-8 w-8 text-destructive"
                  onClick={() => removeStep(stepIdx)}
                >
                  <IconTrash className="h-4 w-4" />
                </Button>
              </div>
            </CardHeader>
            <CardContent className="pt-0 space-y-3">
              <Textarea
                value={step.instructions}
                onChange={(e) =>
                  updateStep(stepIdx, { instructions: e.target.value })
                }
                placeholder="Step instructions..."
                rows={2}
              />

              {step.fields.map((field, fieldIdx) => (
                <div
                  key={fieldIdx}
                  className="flex items-center gap-2 p-2 rounded bg-muted/50"
                >
                  <Input
                    value={field.name}
                    onChange={(e) =>
                      updateField(stepIdx, fieldIdx, { name: e.target.value })
                    }
                    className="h-7 flex-1"
                    placeholder="Field name"
                  />
                  <Select
                    value={field.type}
                    onValueChange={(val) =>
                      updateField(stepIdx, fieldIdx, {
                        type: val as ProtocolStepField["type"],
                      })
                    }
                  >
                    <SelectTrigger className="h-7 w-32">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="text">Text</SelectItem>
                      <SelectItem value="number">Number</SelectItem>
                      <SelectItem value="select">Select</SelectItem>
                      <SelectItem value="checkbox">Checkbox</SelectItem>
                      <SelectItem value="image">Image</SelectItem>
                      <SelectItem value="temperature">Temperature</SelectItem>
                      <SelectItem value="volume">Volume</SelectItem>
                      <SelectItem value="concentration">
                        Concentration
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <Input
                    value={field.unit || ""}
                    onChange={(e) =>
                      updateField(stepIdx, fieldIdx, { unit: e.target.value })
                    }
                    className="h-7 w-20"
                    placeholder="Unit"
                  />
                  <div className="flex items-center gap-1">
                    <Switch
                      checked={field.required || false}
                      onCheckedChange={(checked) =>
                        updateField(stepIdx, fieldIdx, { required: checked })
                      }
                    />
                    <Label className="text-[10px]">Req</Label>
                  </div>
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-7 w-7 text-destructive"
                    onClick={() => removeField(stepIdx, fieldIdx)}
                  >
                    <IconTrash className="h-3 w-3" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline"
                size="sm"
                onClick={() => addField(stepIdx)}
                className="w-full"
              >
                <IconPlus className="h-3 w-3 mr-1" />
                Add Field
              </Button>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="flex gap-2 justify-end">
        <Button variant="outline" onClick={() => router.push(`/${orgSlug}/protocols`)}>
          Cancel
        </Button>
        <Button onClick={handleSave} disabled={isSaving}>
          {isSaving ? "Saving..." : template ? "Update Template" : "Create Template"}
        </Button>
      </div>
    </div>
  );
}
