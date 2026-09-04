"use client";

import * as React from "react";
import {
  IconPlus,
  IconTrash,
  IconThermometer,
  IconDroplet,
  IconWind,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import { createEnvironmentAction, updateEnvironmentAction } from "@/src/lib/actions/monitoring";
import type { MonitorParameter } from "@/src/lib/db/schema";

type EnvironmentFormData = {
  name: string;
  description: string;
  location: string;
  parameters: MonitorParameter[];
};

const PRESETS: Array<{ label: string; icon: React.ElementType; param: MonitorParameter }> = [
  {
    label: "Temperature",
    icon: IconThermometer,
    param: { name: "Temperature", unit: "°C", minThreshold: -80, maxThreshold: 25, alertEnabled: true },
  },
  {
    label: "Humidity",
    icon: IconDroplet,
    param: { name: "Humidity", unit: "%", minThreshold: 30, maxThreshold: 70, alertEnabled: true },
  },
  {
    label: "CO₂",
    icon: IconWind,
    param: { name: "CO2", unit: "ppm", minThreshold: 400, maxThreshold: 5000, alertEnabled: true },
  },
];

const emptyParam = (): MonitorParameter => ({
  name: "",
  unit: "",
  minThreshold: undefined,
  maxThreshold: undefined,
  alertEnabled: true,
});

interface CreateEnvironmentDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  onSave: (env: any) => void;
  initial?: any | null;
}

export function CreateEnvironmentDialog({
  open,
  onOpenChange,
  orgSlug,
  onSave,
  initial,
}: CreateEnvironmentDialogProps) {
  const isEdit = !!initial;

  const [form, setForm] = React.useState<EnvironmentFormData>({
    name: initial?.name ?? "",
    description: initial?.description ?? "",
    location: initial?.location ?? "",
    parameters: initial?.parameters ?? [],
  });
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    if (open) {
      setForm({
        name: initial?.name ?? "",
        description: initial?.description ?? "",
        location: initial?.location ?? "",
        parameters: initial?.parameters ?? [],
      });
    }
  }, [open, initial]);

  function addPreset(preset: MonitorParameter) {
    const alreadyExists = form.parameters.some(
      (p) => p.name.toLowerCase() === preset.name.toLowerCase()
    );
    if (alreadyExists) {
      toast.info(`${preset.name} already added`);
      return;
    }
    setForm((f) => ({ ...f, parameters: [...f.parameters, { ...preset }] }));
  }

  function addBlankParam() {
    setForm((f) => ({ ...f, parameters: [...f.parameters, emptyParam()] }));
  }

  function removeParam(index: number) {
    setForm((f) => ({ ...f, parameters: f.parameters.filter((_, i) => i !== index) }));
  }

  function updateParam(index: number, field: keyof MonitorParameter, value: any) {
    setForm((f) => {
      const params = [...f.parameters];
      params[index] = { ...params[index], [field]: value };
      return { ...f, parameters: params };
    });
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.name.trim()) {
      toast.error("Name is required");
      return;
    }
    if (form.parameters.some((p) => !p.name.trim() || !p.unit.trim())) {
      toast.error("All parameters need a name and unit");
      return;
    }

    setSaving(true);
    try {
      let result;
      if (isEdit) {
        result = await updateEnvironmentAction(initial.id, orgSlug, {
          name: form.name,
          description: form.description || undefined,
          location: form.location || undefined,
          parameters: form.parameters,
        });
      } else {
        result = await createEnvironmentAction(orgSlug, {
          name: form.name,
          description: form.description || undefined,
          location: form.location || undefined,
          parameters: form.parameters,
        });
      }

      if (result.error) {
        toast.error(result.error);
      } else {
        toast.success(isEdit ? "Environment updated" : "Environment created");
        onSave(result.data);
        onOpenChange(false);
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit Environment" : "Create Monitor Environment"}</DialogTitle>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-5">
          {/* Basic Info */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <Label htmlFor="env-name">Name *</Label>
              <Input
                id="env-name"
                placeholder="e.g. Cell Culture Room"
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="env-location">Location</Label>
              <Input
                id="env-location"
                placeholder="e.g. Lab B, Floor 2"
                value={form.location}
                onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="env-description">Description</Label>
            <Textarea
              id="env-description"
              placeholder="Describe this monitoring environment..."
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              rows={2}
            />
          </div>

          {/* Presets */}
          <div className="space-y-2">
            <Label>Quick Add Presets</Label>
            <div className="flex gap-2 flex-wrap">
              {PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  onClick={() => addPreset(preset.param)}
                  className="flex items-center gap-1.5 text-sm px-3 py-1.5 rounded-lg border border-dashed border-border hover:border-primary hover:bg-primary/5 transition-colors text-muted-foreground hover:text-foreground"
                >
                  <preset.icon className="size-3.5" />
                  {preset.label}
                </button>
              ))}
            </div>
          </div>

          {/* Parameters Builder */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Parameters</Label>
              <Button type="button" variant="ghost" size="sm" onClick={addBlankParam}>
                <IconPlus className="size-3.5 mr-1" />
                Add Custom
              </Button>
            </div>

            {form.parameters.length === 0 ? (
              <div className="text-sm text-muted-foreground text-center py-4 border border-dashed rounded-lg">
                No parameters yet. Use presets or add custom ones.
              </div>
            ) : (
              <div className="space-y-3">
                {form.parameters.map((param, i) => (
                  <div
                    key={i}
                    className="p-3 rounded-lg border bg-[var(--surface-1)] space-y-3"
                  >
                    <div className="grid grid-cols-[1fr_auto_auto] gap-2 items-center">
                      <div className="grid grid-cols-2 gap-2">
                        <Input
                          placeholder="Parameter name"
                          value={param.name}
                          onChange={(e) => updateParam(i, "name", e.target.value)}
                          className="text-sm"
                        />
                        <Input
                          placeholder="Unit (°C, %, ppm)"
                          value={param.unit}
                          onChange={(e) => updateParam(i, "unit", e.target.value)}
                          className="text-sm"
                        />
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="text-xs text-muted-foreground whitespace-nowrap">Alert</span>
                        <Switch
                          checked={param.alertEnabled}
                          onCheckedChange={(v) => updateParam(i, "alertEnabled", v)}
                        />
                      </div>
                      <button
                        type="button"
                        onClick={() => removeParam(i)}
                        className="text-muted-foreground hover:text-destructive transition-colors p-1 rounded"
                      >
                        <IconTrash className="size-4" />
                      </button>
                    </div>

                    {param.alertEnabled && (
                      <div className="grid grid-cols-2 gap-2">
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Min Threshold</Label>
                          <Input
                            type="number"
                            placeholder="Min value"
                            value={param.minThreshold ?? ""}
                            onChange={(e) =>
                              updateParam(
                                i,
                                "minThreshold",
                                e.target.value === "" ? undefined : parseFloat(e.target.value)
                              )
                            }
                            className="text-sm"
                          />
                        </div>
                        <div className="space-y-1">
                          <Label className="text-xs text-muted-foreground">Max Threshold</Label>
                          <Input
                            type="number"
                            placeholder="Max value"
                            value={param.maxThreshold ?? ""}
                            onChange={(e) =>
                              updateParam(
                                i,
                                "maxThreshold",
                                e.target.value === "" ? undefined : parseFloat(e.target.value)
                              )
                            }
                            className="text-sm"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? "Saving..." : isEdit ? "Save Changes" : "Create Environment"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
