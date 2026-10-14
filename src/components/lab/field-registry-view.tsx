"use client";

/**
 * The admin field registry: create, edit, reorder and retire the questions the
 * laboratory's forms ask.
 *
 * Three lists, one per scope, because "patient", "visit" and "sample" are three
 * different forms and mixing them into one list would make the order controls
 * meaningless. Reordering sends the whole arrangement, matching
 * `reorderLabFieldsAction`.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  IconPlus,
  IconArrowUp,
  IconArrowDown,
  IconPencil,
  IconEyeOff,
  IconEye,
  IconTrash,
  IconSparkles,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/src/lib/utils";
import {
  AUTO_RULES,
  LAB_FIELD_TYPES,
  fieldTypeLabel,
  honoursConfig,
} from "@/src/lib/lab/field-types";
import {
  createLabFieldAction,
  deleteLabFieldAction,
  reorderLabFieldsAction,
  seedStarterFieldsAction,
  setLabFieldActiveAction,
  updateLabFieldAction,
} from "@/src/lib/actions/lab-fields";
import { DynamicFieldInput } from "./dynamic-field-form";
import type { LabFieldConfig, LabFieldDefinition, LabFieldScope, LabFieldType } from "@/src/lib/db/schema";

const SCOPES: { scope: LabFieldScope; title: string; description: string }[] = [
  {
    scope: "PATIENT",
    title: "Patient details",
    description:
      "Asked once when a patient is first registered, and carried on every later visit.",
  },
  {
    scope: "VISIT",
    title: "Visit details",
    description:
      "Asked once per attendance, however many specimens that attendance produces.",
  },
  {
    scope: "SAMPLE",
    title: "Specimen details",
    description:
      "Asked for each specimen. Narrow a field to one sample type when it only applies there.",
  },
];

type Draft = {
  id?: string;
  scope: LabFieldScope;
  sampleTypeId: string | null;
  label: string;
  fieldType: LabFieldType;
  config: LabFieldConfig;
  required: boolean;
};

function emptyDraft(scope: LabFieldScope): Draft {
  return {
    scope,
    sampleTypeId: null,
    label: "",
    fieldType: "TEXT",
    config: {},
    required: false,
  };
}

export function FieldRegistryView({
  orgSlug,
  fields,
  sampleTypes,
}: {
  orgSlug: string;
  fields: LabFieldDefinition[];
  sampleTypes: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [draft, setDraft] = React.useState<Draft | null>(null);
  const [busy, setBusy] = React.useState(false);

  const byScope = (scope: LabFieldScope) =>
    fields
      .filter((f) => f.scope === scope)
      .sort((a, b) => a.position - b.position || a.label.localeCompare(b.label));

  const move = async (scope: LabFieldScope, fieldId: string, direction: -1 | 1) => {
    const list = byScope(scope);
    const index = list.findIndex((f) => f.id === fieldId);
    const target = index + direction;
    if (index === -1 || target < 0 || target >= list.length) return;

    const reordered = [...list];
    [reordered[index], reordered[target]] = [reordered[target], reordered[index]];

    setBusy(true);
    const result = await reorderLabFieldsAction(orgSlug, scope, reordered.map((f) => f.id));
    setBusy(false);
    if ("error" in result && result.error) toast.error(result.error);
    else router.refresh();
  };

  const toggleActive = async (field: LabFieldDefinition) => {
    setBusy(true);
    const result = await setLabFieldActiveAction(field.id, !field.active, orgSlug);
    setBusy(false);
    if ("error" in result && result.error) toast.error(result.error);
    else {
      toast.success(
        field.active
          ? `"${field.label}" retired. Records that carry it keep their values.`
          : `"${field.label}" is back on the form.`,
      );
      router.refresh();
    }
  };

  const remove = async (field: LabFieldDefinition) => {
    setBusy(true);
    const result = await deleteLabFieldAction(field.id, orgSlug);
    setBusy(false);
    if ("error" in result && result.error) toast.error(result.error);
    else {
      toast.success(`"${field.label}" deleted.`);
      router.refresh();
    }
  };

  const seed = async () => {
    setBusy(true);
    const result = await seedStarterFieldsAction(orgSlug);
    setBusy(false);
    if ("error" in result && result.error) toast.error(result.error);
    else {
      toast.success(`${result.created} starter fields created. Edit or retire any of them.`);
      router.refresh();
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <h3 className="text-base font-semibold">Data-entry fields</h3>
          <p className="text-sm text-muted-foreground max-w-2xl">
            Every question your forms ask, and what counts as a valid answer. A field that has
            been answered can be retired but not deleted — the records that carry it keep their
            values, and a value with no label is data nobody can read.
          </p>
        </div>
        {fields.length === 0 && (
          <Button variant="outline" size="sm" className="gap-2 shrink-0" onClick={seed} disabled={busy}>
            <IconSparkles className="h-4 w-4" />
            Start from a typical set
          </Button>
        )}
      </div>

      {SCOPES.map(({ scope, title, description }) => {
        const list = byScope(scope);
        return (
          <Card key={scope} className="shadow-none">
            <CardHeader className="flex-row items-start justify-between gap-4 space-y-0">
              <div className="space-y-1">
                <CardTitle className="text-sm">{title}</CardTitle>
                <CardDescription className="text-xs">{description}</CardDescription>
              </div>
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5 shrink-0"
                onClick={() => setDraft(emptyDraft(scope))}
              >
                <IconPlus className="h-3.5 w-3.5" />
                Add field
              </Button>
            </CardHeader>
            <CardContent>
              {list.length === 0 ? (
                <p className="text-xs text-muted-foreground py-2">
                  No fields yet. The form shows only the built-in details until you add some.
                </p>
              ) : (
                <div className="divide-y">
                  {list.map((field, index) => (
                    <div
                      key={field.id}
                      className={cn(
                        "flex items-center gap-3 py-2.5",
                        !field.active && "opacity-55",
                      )}
                    >
                      <div className="flex flex-col">
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                          disabled={index === 0 || busy}
                          onClick={() => move(scope, field.id, -1)}
                          aria-label="Move up"
                        >
                          <IconArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          className="text-muted-foreground hover:text-foreground disabled:opacity-30"
                          disabled={index === list.length - 1 || busy}
                          onClick={() => move(scope, field.id, 1)}
                          aria-label="Move down"
                        >
                          <IconArrowDown className="h-3.5 w-3.5" />
                        </button>
                      </div>

                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-medium truncate">{field.label}</span>
                          {field.required && (
                            <Badge variant="secondary" className="text-[10px]">Required</Badge>
                          )}
                          {!field.active && (
                            <Badge variant="outline" className="text-[10px]">Retired</Badge>
                          )}
                          {field.sampleTypeId && (
                            <Badge variant="outline" className="text-[10px]">
                              {sampleTypes.find((t) => t.id === field.sampleTypeId)?.name ?? "One type"}
                            </Badge>
                          )}
                        </div>
                        <p className="text-[11px] text-muted-foreground">
                          {fieldTypeLabel(field.fieldType)}
                          {field.config.options?.length
                            ? ` · ${field.config.options.length} options`
                            : ""}
                          {field.config.precision !== undefined
                            ? ` · ${field.config.precision} d.p.`
                            : ""}
                        </p>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() =>
                            setDraft({
                              id: field.id,
                              scope: field.scope,
                              sampleTypeId: field.sampleTypeId,
                              label: field.label,
                              fieldType: field.fieldType,
                              config: field.config ?? {},
                              required: field.required,
                            })
                          }
                        >
                          <IconPencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7"
                          onClick={() => toggleActive(field)}
                          disabled={busy}
                          title={field.active ? "Retire from new forms" : "Put back on the form"}
                        >
                          {field.active ? (
                            <IconEyeOff className="h-3.5 w-3.5" />
                          ) : (
                            <IconEye className="h-3.5 w-3.5" />
                          )}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive"
                          onClick={() => remove(field)}
                          disabled={busy}
                          title="Delete — only possible while nothing has answered it"
                        >
                          <IconTrash className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>
        );
      })}

      <FieldEditorDialog
        orgSlug={orgSlug}
        draft={draft}
        sampleTypes={sampleTypes}
        onClose={() => setDraft(null)}
        onSaved={() => {
          setDraft(null);
          router.refresh();
        }}
      />
    </div>
  );
}

function FieldEditorDialog({
  orgSlug,
  draft,
  sampleTypes,
  onClose,
  onSaved,
}: {
  orgSlug: string;
  draft: Draft | null;
  sampleTypes: { id: string; name: string }[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [local, setLocal] = React.useState<Draft | null>(draft);
  const [saving, setSaving] = React.useState(false);
  const [optionsText, setOptionsText] = React.useState("");
  const [previewValue, setPreviewValue] = React.useState<unknown>(null);

  React.useEffect(() => {
    setLocal(draft);
    setOptionsText((draft?.config.options ?? []).join("\n"));
    setPreviewValue(null);
  }, [draft]);

  if (!local) return null;

  const set = <K extends keyof Draft>(key: K, value: Draft[K]) =>
    setLocal((prev) => (prev ? { ...prev, [key]: value } : prev));

  const setConfig = (patch: Partial<LabFieldConfig>) =>
    setLocal((prev) => (prev ? { ...prev, config: { ...prev.config, ...patch } } : prev));

  const options = optionsText
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean);

  const effectiveConfig: LabFieldConfig = {
    ...local.config,
    ...(honoursConfig(local.fieldType, "options") ? { options } : {}),
  };

  const save = async () => {
    setSaving(true);
    const payload = {
      orgSlug,
      scope: local.scope,
      sampleTypeId: local.scope === "SAMPLE" ? local.sampleTypeId : null,
      label: local.label,
      fieldType: local.fieldType,
      config: effectiveConfig as Record<string, unknown>,
      required: local.required,
    };
    const result = local.id
      ? await updateLabFieldAction(local.id, payload)
      : await createLabFieldAction(payload);
    setSaving(false);

    if ("error" in result && result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(local.id ? "Field updated." : `"${local.label}" added.`);
    onSaved();
  };

  const meta = LAB_FIELD_TYPES.find((t) => t.type === local.fieldType);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{local.id ? "Edit field" : "New field"}</DialogTitle>
          <DialogDescription>
            The type decides the control that renders and what counts as a valid answer.
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-2">
          <div className="grid gap-2">
            <Label htmlFor="label">Label</Label>
            <Input
              id="label"
              value={local.label}
              onChange={(e) => set("label", e.target.value)}
              placeholder="e.g. Date and time of collection"
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="fieldType">Field type</Label>
            <Select
              value={local.fieldType}
              onValueChange={(v) => {
                set("fieldType", v as LabFieldType);
                setPreviewValue(null);
              }}
            >
              <SelectTrigger id="fieldType">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {LAB_FIELD_TYPES.map((t) => (
                  <SelectItem key={t.type} value={t.type}>
                    <span className="flex flex-col items-start">
                      <span>{t.label}</span>
                      <span className="text-[11px] text-muted-foreground">{t.hint}</span>
                    </span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {meta && <p className="text-[11px] text-muted-foreground">e.g. {meta.hint}</p>}
          </div>

          {local.scope === "SAMPLE" && sampleTypes.length > 0 && (
            <div className="grid gap-2">
              <Label htmlFor="sampleType">Applies to</Label>
              <Select
                value={local.sampleTypeId ?? "__all"}
                onValueChange={(v) => set("sampleTypeId", v === "__all" ? null : v)}
              >
                <SelectTrigger id="sampleType">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__all">Every sample type</SelectItem>
                  {sampleTypes.map((t) => (
                    <SelectItem key={t.id} value={t.id}>
                      {t.name} only
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          {/* Only the config keys this type honours. Showing a precision box on
              a checkbox would imply it does something. */}
          {honoursConfig(local.fieldType, "options") && (
            <div className="grid gap-2">
              <Label htmlFor="options">Options — one per line</Label>
              <Textarea
                id="options"
                rows={5}
                value={optionsText}
                onChange={(e) => setOptionsText(e.target.value)}
                placeholder={"Male\nFemale\nUnknown"}
                className="font-mono text-xs"
              />
              <p className="text-[11px] text-muted-foreground">
                {options.length} option{options.length === 1 ? "" : "s"}. Adding one is always
                safe; removing one that has been chosen is refused.
              </p>
            </div>
          )}

          {(honoursConfig(local.fieldType, "min") || honoursConfig(local.fieldType, "max")) && (
            <div className="grid gap-4 sm:grid-cols-3">
              <div className="grid gap-2">
                <Label htmlFor="min">Minimum</Label>
                <Input
                  id="min"
                  type="number"
                  value={local.config.min ?? ""}
                  onChange={(e) =>
                    setConfig({ min: e.target.value === "" ? undefined : Number(e.target.value) })
                  }
                />
              </div>
              <div className="grid gap-2">
                <Label htmlFor="max">Maximum</Label>
                <Input
                  id="max"
                  type="number"
                  value={local.config.max ?? ""}
                  onChange={(e) =>
                    setConfig({ max: e.target.value === "" ? undefined : Number(e.target.value) })
                  }
                />
              </div>
              {honoursConfig(local.fieldType, "precision") && (
                <div className="grid gap-2">
                  <Label htmlFor="precision">Decimal places</Label>
                  <Input
                    id="precision"
                    type="number"
                    min={0}
                    max={6}
                    value={local.config.precision ?? ""}
                    onChange={(e) =>
                      setConfig({
                        precision: e.target.value === "" ? undefined : Number(e.target.value),
                      })
                    }
                  />
                </div>
              )}
            </div>
          )}

          {honoursConfig(local.fieldType, "maxLength") && (
            <div className="grid gap-2">
              <Label htmlFor="maxLength">Character limit</Label>
              <Input
                id="maxLength"
                type="number"
                min={1}
                value={local.config.maxLength ?? ""}
                onChange={(e) =>
                  setConfig({
                    maxLength: e.target.value === "" ? undefined : Number(e.target.value),
                  })
                }
                placeholder="No limit"
              />
            </div>
          )}

          {honoursConfig(local.fieldType, "dateRange") && (
            <div className="grid gap-2">
              <Label htmlFor="dateRange">Allowed dates</Label>
              <Select
                value={local.config.dateRange ?? "any"}
                onValueChange={(v) => setConfig({ dateRange: v as LabFieldConfig["dateRange"] })}
              >
                <SelectTrigger id="dateRange">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="any">Any date</SelectItem>
                  <SelectItem value="past">Today or earlier</SelectItem>
                  <SelectItem value="future">Today or later</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {honoursConfig(local.fieldType, "autoRule") && (
            <div className="grid gap-2">
              <Label htmlFor="autoRule">Filled with</Label>
              <Select
                value={local.config.autoRule ?? ""}
                onValueChange={(v) => setConfig({ autoRule: v as LabFieldConfig["autoRule"] })}
              >
                <SelectTrigger id="autoRule">
                  <SelectValue placeholder="Choose a rule" />
                </SelectTrigger>
                <SelectContent>
                  {AUTO_RULES.map((rule) => (
                    <SelectItem key={rule.value} value={rule.value}>
                      {rule.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="grid gap-2">
            <Label htmlFor="helpText">Help text (optional)</Label>
            <Input
              id="helpText"
              value={local.config.helpText ?? ""}
              onChange={(e) => setConfig({ helpText: e.target.value || undefined })}
              placeholder="Shown under the input"
            />
          </div>

          <div className="flex items-center justify-between rounded-md border px-3 py-2">
            <div>
              <Label htmlFor="required" className="text-sm">Required</Label>
              <p className="text-[11px] text-muted-foreground">
                The form refuses to save without an answer.
              </p>
            </div>
            <Switch
              id="required"
              checked={local.required}
              onCheckedChange={(v) => set("required", v)}
            />
          </div>

          {/* The actual control, live. An admin should see what they are
              making rather than imagine it from a type name. */}
          <div className="rounded-md border bg-muted/30 p-3 space-y-2">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
              Preview
            </p>
            <Label className="text-xs">
              {local.label || "Untitled field"}
              {local.required && <span className="text-destructive ml-1">*</span>}
            </Label>
            <DynamicFieldInput
              field={{
                id: "preview",
                label: local.label || "Untitled field",
                fieldType: local.fieldType,
                config: effectiveConfig,
                required: local.required,
              }}
              value={previewValue}
              onChange={setPreviewValue}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={save} disabled={saving || !local.label.trim()}>
            {saving ? "Saving…" : local.id ? "Save changes" : "Add field"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
