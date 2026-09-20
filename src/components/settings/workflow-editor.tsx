"use client";

import * as React from "react";
import {
  IconPlus,
  IconTrash,
  IconGripVertical,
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
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Switch } from "@/components/ui/switch";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import {
  createWorkflowAction,
  updateWorkflowAction,
  deleteWorkflowAction,
  seedMalariaWorkflowAction,
  seedClinicalWorkflowAction,
} from "@/src/lib/actions/workflows";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import type { Workflow, StageDefinition, StageFieldDefinition, ProtocolTemplate, Sop } from "@/src/types";

interface WorkflowEditorProps {
  workflows: Workflow[];
  organizationId: string;
  orgSlug: string;
  availableProtocols?: ProtocolTemplate[];
  availableSops?: Sop[];
}

export function WorkflowEditor({
  workflows: initialWorkflows,
  organizationId,
  orgSlug,
  availableProtocols = [],
  availableSops = [],
}: WorkflowEditorProps) {
  const [workflows, setWorkflows] = React.useState(initialWorkflows);
  const [editingWorkflow, setEditingWorkflow] = React.useState<Workflow | null>(
    null,
  );
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [stages, setStages] = React.useState<StageDefinition[]>([]);
  const [isSaving, setIsSaving] = React.useState(false);

  const startCreate = () => {
    setEditingWorkflow(null);
    setName("");
    setDescription("");
    setStages([
      {
        key: "stage_1",
        name: "Stage 1",
        order: 1,
        fields: [],
      },
    ]);
  };

  const startEdit = (workflow: Workflow) => {
    setEditingWorkflow(workflow);
    setName(workflow.name);
    setDescription(workflow.description || "");
    // Stages created before `fields` was required (older seed data) may not
    // carry it at all — backfill so the rest of the editor can assume it exists.
    setStages(
      ((workflow.stages as StageDefinition[]) || []).map((s) => ({ ...s, fields: s.fields ?? [] })),
    );
  };

  const handleSave = async () => {
    if (!name.trim() || stages.length === 0) {
      toast.error("Name and at least one stage are required");
      return;
    }

    setIsSaving(true);

    if (editingWorkflow) {
      const result = await updateWorkflowAction(editingWorkflow.id, {
        name,
        description,
        stages,
        orgSlug,
      });
      if (result.success) {
        toast.success("Workflow updated");
        setWorkflows((prev) =>
          prev.map((w) =>
            w.id === editingWorkflow.id
              ? { ...w, name, description, stages }
              : w,
          ),
        );
        setEditingWorkflow(null);
      } else {
        toast.error(result.error || "Failed to update");
      }
    } else {
      const result = await createWorkflowAction({
        name,
        description,
        organizationId,
        stages,
        orgSlug,
      });
      if (result.success && result.data) {
        toast.success("Workflow created");
        setWorkflows((prev) => [result.data!, ...prev]);
      } else {
        toast.error(result.error || "Failed to create");
      }
    }

    setIsSaving(false);
    setName("");
    setDescription("");
    setStages([]);
  };

  const handleDelete = async (id: string) => {
    const result = await deleteWorkflowAction(id, orgSlug);
    if (result.success) {
      setWorkflows((prev) => prev.filter((w) => w.id !== id));
      toast.success("Workflow deleted");
    } else {
      toast.error(result.error || "Failed to delete");
    }
  };

  const handleSeedMalaria = async () => {
    const result = await seedMalariaWorkflowAction(organizationId, orgSlug);
    if (result.success) {
      toast.success("Malaria workflow seeded");
      window.location.reload();
    } else {
      toast.error(("error" in result ? result.error : null) || "Failed to seed");
    }
  };

  const handleSeedClinical = async () => {
    const result = await seedClinicalWorkflowAction(organizationId, orgSlug);
    if (result.success) {
      toast.success("Clinical Sample Workflow seeded — see Protocols for the Urinalysis Panel");
      window.location.reload();
    } else {
      toast.error(("error" in result ? result.error : null) || "Failed to seed");
    }
  };

  const addStage = () => {
    const nextOrder = stages.length + 1;
    setStages([
      ...stages,
      {
        key: `stage_${nextOrder}`,
        name: `Stage ${nextOrder}`,
        order: nextOrder,
        fields: [],
      },
    ]);
  };

  const removeStage = (index: number) => {
    setStages(
      stages
        .filter((_, i) => i !== index)
        .map((s, i) => ({ ...s, order: i + 1 })),
    );
  };

  const moveStage = (index: number, direction: "up" | "down") => {
    const newStages = [...stages];
    const swapIndex = direction === "up" ? index - 1 : index + 1;
    if (swapIndex < 0 || swapIndex >= newStages.length) return;

    [newStages[index], newStages[swapIndex]] = [
      newStages[swapIndex],
      newStages[index],
    ];
    setStages(newStages.map((s, i) => ({ ...s, order: i + 1 })));
  };

  const updateStage = (index: number, updates: Partial<StageDefinition>) => {
    setStages(
      stages.map((s, i) => (i === index ? { ...s, ...updates } : s)),
    );
  };

  const addField = (stageIndex: number) => {
    const stage = stages[stageIndex];
    const fieldId = `field_${stage.fields.length + 1}`;
    updateStage(stageIndex, {
      fields: [
        ...stage.fields,
        { id: fieldId, name: "New Field", type: "text" },
      ],
    });
  };

  const updateField = (
    stageIndex: number,
    fieldIndex: number,
    updates: Partial<StageFieldDefinition>,
  ) => {
    const stage = stages[stageIndex];
    const newFields = stage.fields.map((f, i) =>
      i === fieldIndex ? { ...f, ...updates } : f,
    );
    updateStage(stageIndex, { fields: newFields });
  };

  const removeField = (stageIndex: number, fieldIndex: number) => {
    const stage = stages[stageIndex];
    updateStage(stageIndex, {
      fields: stage.fields.filter((_, i) => i !== fieldIndex),
    });
  };

  const isEditing = name || stages.length > 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium">Workflows</h3>
          <p className="text-sm text-muted-foreground">
            Define sample pipelines for your organization.
          </p>
        </div>
        <div className="flex gap-2">
          {workflows.length === 0 && (
            <Button variant="outline" onClick={handleSeedMalaria}>
              Seed Malaria Pipeline
            </Button>
          )}
          {!workflows.some((w) => w.name === "Clinical Sample Workflow") && (
            <Button variant="outline" onClick={handleSeedClinical}>
              Seed Clinical Workflow (Urinalysis example)
            </Button>
          )}
          <Button onClick={startCreate}>
            <IconPlus className="h-4 w-4 mr-1" />
            New Workflow
          </Button>
        </div>
      </div>

      {/* Existing workflows */}
      {workflows.map((wf) => (
        <Card key={wf.id} className="shadow-none border-muted/60">
          <CardHeader>
            <div className="flex items-center justify-between">
              <div>
                <CardTitle className="text-base">{wf.name}</CardTitle>
                <CardDescription>{wf.description}</CardDescription>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={() => startEdit(wf)}>
                  Edit
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  className="text-destructive"
                  onClick={() => handleDelete(wf.id)}
                >
                  <IconTrash className="h-4 w-4" />
                </Button>
              </div>
            </div>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {((wf.stages as StageDefinition[]) || [])
                .sort((a, b) => a.order - b.order)
                .map((stage, i) => (
                  <React.Fragment key={stage.key}>
                    {i > 0 && (
                      <span className="text-muted-foreground">&rarr;</span>
                    )}
                    <span className="text-sm px-2 py-1 rounded bg-muted">
                      {stage.name}
                      <span className="text-xs text-muted-foreground ml-1">
                        ({(stage.fields ?? []).length} fields)
                      </span>
                    </span>
                  </React.Fragment>
                ))}
            </div>
          </CardContent>
        </Card>
      ))}

      {/* Create/Edit form */}
      {isEditing && (
        <Card className="shadow-none border-primary/30">
          <CardHeader>
            <CardTitle>
              {editingWorkflow ? "Edit Workflow" : "New Workflow"}
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-6">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-2">
                <Label>Workflow Name</Label>
                <Input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="e.g. Malaria Sample Pipeline"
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
                <Label className="text-base">Stages</Label>
                <Button variant="outline" size="sm" onClick={addStage}>
                  <IconPlus className="h-4 w-4 mr-1" />
                  Add Stage
                </Button>
              </div>

              {stages.map((stage, stageIdx) => (
                <Collapsible key={stageIdx} defaultOpen>
                  <Card className="shadow-none">
                    <CardHeader className="py-3">
                      <div className="flex items-center gap-2">
                        <IconGripVertical className="h-4 w-4 text-muted-foreground" />
                        <span className="text-xs font-mono text-muted-foreground w-6">
                          {stage.order}
                        </span>
                        <Input
                          value={stage.name}
                          onChange={(e) =>
                            updateStage(stageIdx, { name: e.target.value })
                          }
                          className="h-8 flex-1"
                          placeholder="Stage name"
                        />
                        <Input
                          value={stage.key}
                          onChange={(e) =>
                            updateStage(stageIdx, {
                              key: e.target.value
                                .toLowerCase()
                                .replace(/\s+/g, "_"),
                            })
                          }
                          className="h-8 w-32 font-mono text-xs"
                          placeholder="key"
                        />
                        <div className="flex items-center gap-1">
                          <Label className="text-xs mr-1">Skippable</Label>
                          <Switch
                            checked={stage.skippable || false}
                            onCheckedChange={(checked) =>
                              updateStage(stageIdx, { skippable: checked })
                            }
                          />
                        </div>
                        <div className="flex items-center gap-1">
                          <Label className="text-xs mr-1">Quality gate</Label>
                          <Switch
                            checked={stage.allowReject || false}
                            onCheckedChange={(checked) =>
                              updateStage(stageIdx, { allowReject: checked })
                            }
                          />
                        </div>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => moveStage(stageIdx, "up")}
                          disabled={stageIdx === 0}
                        >
                          <IconChevronUp className="h-4 w-4" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8"
                          onClick={() => moveStage(stageIdx, "down")}
                          disabled={stageIdx === stages.length - 1}
                        >
                          <IconChevronDown className="h-4 w-4" />
                        </Button>
                        <CollapsibleTrigger asChild>
                          <Button variant="ghost" size="icon" className="h-8 w-8">
                            <IconChevronDown className="h-4 w-4" />
                          </Button>
                        </CollapsibleTrigger>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-8 w-8 text-destructive"
                          onClick={() => removeStage(stageIdx)}
                        >
                          <IconTrash className="h-4 w-4" />
                        </Button>
                      </div>
                    </CardHeader>
                    <CollapsibleContent>
                      <CardContent className="pt-0 space-y-3">
                        {stage.fields.map((field, fieldIdx) => (
                          <div
                            key={fieldIdx}
                            className="flex items-center gap-2 p-2 rounded bg-muted/50"
                          >
                            <Input
                              value={field.name}
                              onChange={(e) =>
                                updateField(stageIdx, fieldIdx, {
                                  name: e.target.value,
                                })
                              }
                              className="h-7 flex-1"
                              placeholder="Field name"
                            />
                            <Input
                              value={field.id}
                              onChange={(e) =>
                                updateField(stageIdx, fieldIdx, {
                                  id: e.target.value.replace(/\s+/g, ""),
                                })
                              }
                              className="h-7 w-28 font-mono text-xs"
                              placeholder="fieldId"
                            />
                            <Select
                              value={field.type}
                              onValueChange={(val) =>
                                updateField(stageIdx, fieldIdx, {
                                  type: val as StageFieldDefinition["type"],
                                })
                              }
                            >
                              <SelectTrigger className="h-7 w-28">
                                <SelectValue />
                              </SelectTrigger>
                              <SelectContent>
                                <SelectItem value="text">Text</SelectItem>
                                <SelectItem value="number">Number</SelectItem>
                                <SelectItem value="select">Select</SelectItem>
                                <SelectItem value="date">Date</SelectItem>
                                <SelectItem value="image">Image</SelectItem>
                                <SelectItem value="file">File</SelectItem>
                                <SelectItem value="document">Document</SelectItem>
                              </SelectContent>
                            </Select>
                            <div className="flex items-center gap-1">
                              <Switch
                                checked={field.required || false}
                                onCheckedChange={(checked) =>
                                  updateField(stageIdx, fieldIdx, {
                                    required: checked,
                                  })
                                }
                              />
                              <Label className="text-[10px]">Req</Label>
                            </div>
                            <Button
                              variant="ghost"
                              size="icon"
                              className="h-7 w-7 text-destructive"
                              onClick={() => removeField(stageIdx, fieldIdx)}
                            >
                              <IconTrash className="h-3 w-3" />
                            </Button>
                          </div>
                        ))}
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => addField(stageIdx)}
                          className="w-full"
                        >
                          <IconPlus className="h-3 w-3 mr-1" />
                          Add Field
                        </Button>

                        {/* Protocol links */}
                        {availableProtocols.length > 0 && (
                          <div className="space-y-1.5 pt-2">
                            <Label className="text-xs text-muted-foreground">Auto-assign Protocols</Label>
                            <div className="flex flex-wrap gap-1.5">
                              {availableProtocols.map((p) => {
                                const linked = (stage.protocolIds ?? []).includes(p.id);
                                return (
                                  <Badge
                                    key={p.id}
                                    variant={linked ? "default" : "outline"}
                                    className="cursor-pointer text-xs"
                                    onClick={() => {
                                      const ids = stage.protocolIds ?? [];
                                      updateStage(stageIdx, {
                                        protocolIds: linked ? ids.filter((id) => id !== p.id) : [...ids, p.id],
                                      });
                                    }}
                                  >
                                    {p.name}
                                  </Badge>
                                );
                              })}
                            </div>
                          </div>
                        )}

                        {/* SOP links */}
                        {availableSops.length > 0 && (
                          <div className="space-y-1.5 pt-1">
                            <Label className="text-xs text-muted-foreground">Auto-assign SOPs</Label>
                            <div className="flex flex-wrap gap-1.5">
                              {availableSops.map((s) => {
                                const linked = (stage.sopIds ?? []).includes(s.id);
                                return (
                                  <Badge
                                    key={s.id}
                                    variant={linked ? "default" : "outline"}
                                    className="cursor-pointer text-xs"
                                    onClick={() => {
                                      const ids = stage.sopIds ?? [];
                                      updateStage(stageIdx, {
                                        sopIds: linked ? ids.filter((id) => id !== s.id) : [...ids, s.id],
                                      });
                                    }}
                                  >
                                    {s.title}
                                  </Badge>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </CardContent>
                    </CollapsibleContent>
                  </Card>
                </Collapsible>
              ))}
            </div>

            <div className="flex gap-2 justify-end">
              <Button
                variant="outline"
                onClick={() => {
                  setName("");
                  setDescription("");
                  setStages([]);
                  setEditingWorkflow(null);
                }}
              >
                Cancel
              </Button>
              <Button onClick={handleSave} disabled={isSaving}>
                {isSaving
                  ? "Saving..."
                  : editingWorkflow
                    ? "Update Workflow"
                    : "Create Workflow"}
              </Button>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
