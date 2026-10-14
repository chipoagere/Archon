"use client";

/**
 * The lab ID template builder.
 *
 * Validation and rendering come from `src/lib/lab/lab-id.ts`, the same pure
 * module the server runs on save — so the preview shown while typing and the
 * ID eventually issued cannot disagree. The live preview is the point of the
 * screen: an administrator should not have to register a specimen to find out
 * what their template produces.
 */

import * as React from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { IconCheck, IconPlus, IconTrash, IconWand } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/src/lib/utils";
import {
  DATE_FORMATS,
  LAB_ID_TOKENS,
  accessionCapacity,
  previewLabId,
  renderLabId,
  tokensUsed,
  validateTemplate,
  type LabIdTemplateLike,
} from "@/src/lib/lab/lab-id";
import {
  activateLabIdTemplateAction,
  createLabIdTemplateAction,
  deleteLabIdTemplateAction,
  updateLabIdTemplateAction,
} from "@/src/lib/actions/lab-id-templates";
import type { AccessionReset, LabIdTemplate } from "@/src/lib/db/schema";

const RESET_LABELS: Record<AccessionReset, string> = {
  DAILY: "Every day",
  MONTHLY: "Every month",
  YEARLY: "Every year",
  NEVER: "Never — one running sequence",
};

const EXAMPLES: { label: string; pattern: string; labShortName?: string; customText?: string }[] = [
  {
    label: "AUCL_BLD_20261014_00042",
    pattern: "{LabName}_{SampleType}_{Date}_{Accession}",
    labShortName: "AUCL",
  },
  { label: "URN-20261014-00042", pattern: "{SampleType}-{Date}-{Accession}" },
  { label: "PATH2026/00042", pattern: "{Custom}{Year}/{Accession}", customText: "PATH" },
];

type Draft = {
  id?: string;
  name: string;
  pattern: string;
  labShortName: string;
  customText: string;
  dateFormat: string;
  accessionDigits: number;
  accessionReset: AccessionReset;
};

function toDraft(template?: LabIdTemplate): Draft {
  return {
    id: template?.id,
    name: template?.name ?? "Standard lab number",
    pattern: template?.pattern ?? "{LabName}_{SampleType}_{Date}_{Accession}",
    labShortName: template?.labShortName ?? "",
    customText: template?.customText ?? "",
    dateFormat: template?.dateFormat ?? "YYYYMMDD",
    accessionDigits: template?.accessionDigits ?? 5,
    accessionReset: (template?.accessionReset as AccessionReset) ?? "YEARLY",
  };
}

export function LabIdBuilder({
  orgSlug,
  templates,
  nextAccession,
  sampleTypes,
}: {
  orgSlug: string;
  templates: LabIdTemplate[];
  nextAccession: number;
  sampleTypes: { id: string; name: string; abbreviation: string }[];
}) {
  const router = useRouter();
  const active = templates.find((t) => t.active);
  const [draft, setDraft] = React.useState<Draft>(() => toDraft(active));
  const [saving, setSaving] = React.useState(false);
  const [previewType, setPreviewType] = React.useState(
    sampleTypes[0]?.abbreviation ?? "BLD",
  );

  // Follow the server's view of the active template after a save.
  React.useEffect(() => {
    setDraft(toDraft(templates.find((t) => t.active)));
  }, [templates]);

  const asTemplate: LabIdTemplateLike = {
    pattern: draft.pattern,
    labShortName: draft.labShortName || null,
    customText: draft.customText || null,
    dateFormat: draft.dateFormat,
    accessionDigits: draft.accessionDigits,
  };

  const problems = validateTemplate(asTemplate);
  const used = tokensUsed(draft.pattern);
  const preview = problems.length
    ? "—"
    : renderLabId({
        template: asTemplate,
        sampleTypeAbbreviation: previewType,
        accession: draft.id && draft.id === active?.id ? nextAccession : 42,
      });

  const problemFor = (field: "pattern" | "labShortName" | "customText") =>
    problems.find((p) => p.field === field)?.message;

  const insertToken = (token: string) => {
    setDraft((prev) => ({ ...prev, pattern: `${prev.pattern}${token}` }));
  };

  const save = async (activate: boolean) => {
    setSaving(true);
    const payload = {
      orgSlug,
      name: draft.name,
      pattern: draft.pattern,
      labShortName: draft.labShortName || null,
      customText: draft.customText || null,
      dateFormat: draft.dateFormat,
      accessionDigits: draft.accessionDigits,
      accessionReset: draft.accessionReset,
      activate,
    };

    const result = draft.id
      ? await updateLabIdTemplateAction(draft.id, payload)
      : await createLabIdTemplateAction(payload);
    setSaving(false);

    if ("error" in result && result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(
      draft.id
        ? "Template saved. IDs already issued are unchanged."
        : `Template saved${activate ? " and in use" : ""}.`,
    );
    router.refresh();
  };

  const activateTemplate = async (templateId: string) => {
    setSaving(true);
    const result = await activateLabIdTemplateAction(templateId, orgSlug);
    setSaving(false);
    if ("error" in result && result.error) toast.error(result.error);
    else {
      toast.success("New samples will use this template. Existing IDs are untouched.");
      router.refresh();
    }
  };

  const remove = async (templateId: string) => {
    setSaving(true);
    const result = await deleteLabIdTemplateAction(templateId, orgSlug);
    setSaving(false);
    if ("error" in result && result.error) toast.error(result.error);
    else router.refresh();
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h3 className="text-base font-semibold">Lab ID format</h3>
        <p className="text-sm text-muted-foreground max-w-2xl">
          The ID every registered specimen is given. Build it from tokens; the system fills each
          one when the sample is registered. Changing the format applies to new samples only —
          IDs already issued are never rewritten.
        </p>
      </div>

      <Card className="shadow-none">
        <CardHeader>
          <CardTitle className="text-sm">Template</CardTitle>
          <CardDescription className="text-xs">
            Anything outside braces is literal text, so separators are yours to choose.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="grid gap-2">
            <Label htmlFor="templateName">Name</Label>
            <Input
              id="templateName"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              className="max-w-sm"
            />
          </div>

          <div className="grid gap-2">
            <Label htmlFor="pattern">Pattern</Label>
            <Input
              id="pattern"
              value={draft.pattern}
              onChange={(e) => setDraft({ ...draft, pattern: e.target.value })}
              className={cn("font-mono", problemFor("pattern") && "border-destructive")}
            />
            {problemFor("pattern") ? (
              <p className="text-[11px] text-destructive">{problemFor("pattern")}</p>
            ) : (
              <p className="text-[11px] text-muted-foreground">
                Click a token below to append it.
              </p>
            )}
          </div>

          <div className="flex flex-wrap gap-1.5">
            {LAB_ID_TOKENS.map((token) => (
              <button
                key={token.token}
                type="button"
                onClick={() => insertToken(token.token)}
                className={cn(
                  "text-xs rounded-md border px-2 py-1 font-mono transition-colors hover:bg-muted",
                  used.includes(token.token.slice(1, -1)) && "border-primary/50 bg-primary/5",
                )}
                title={`${token.resolves} — e.g. ${token.example}`}
              >
                {token.token}
              </button>
            ))}
          </div>

          <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                Preview
              </p>
              {sampleTypes.length > 0 && (
                <Select value={previewType} onValueChange={setPreviewType}>
                  <SelectTrigger className="h-7 w-auto text-xs gap-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {sampleTypes.map((t) => (
                      <SelectItem key={t.id} value={t.abbreviation}>
                        {t.name} ({t.abbreviation})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              )}
            </div>
            <p className="font-mono text-xl font-semibold tracking-tight break-all">{preview}</p>
            {!problems.length && (
              <p className="text-[11px] text-muted-foreground">
                {draft.id && draft.id === active?.id
                  ? `Using the live counter — the next specimen registered will be number ${nextAccession}.`
                  : "Shown with an illustrative accession of 42."}
              </p>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            {used.includes("LabName") && (
              <div className="grid gap-2">
                <Label htmlFor="labShortName">Laboratory short name</Label>
                <Input
                  id="labShortName"
                  value={draft.labShortName}
                  onChange={(e) => setDraft({ ...draft, labShortName: e.target.value })}
                  placeholder="AUCL"
                  className={cn("font-mono", problemFor("labShortName") && "border-destructive")}
                />
                {problemFor("labShortName") && (
                  <p className="text-[11px] text-destructive">{problemFor("labShortName")}</p>
                )}
              </div>
            )}

            {used.includes("Custom") && (
              <div className="grid gap-2">
                <Label htmlFor="customText">Fixed text for {"{Custom}"}</Label>
                <Input
                  id="customText"
                  value={draft.customText}
                  onChange={(e) => setDraft({ ...draft, customText: e.target.value })}
                  placeholder="PATH"
                  className={cn("font-mono", problemFor("customText") && "border-destructive")}
                />
                {problemFor("customText") && (
                  <p className="text-[11px] text-destructive">{problemFor("customText")}</p>
                )}
              </div>
            )}

            {used.includes("Date") && (
              <div className="grid gap-2">
                <Label htmlFor="dateFormat">Date format</Label>
                <Select
                  value={draft.dateFormat}
                  onValueChange={(v) => setDraft({ ...draft, dateFormat: v })}
                >
                  <SelectTrigger id="dateFormat">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {DATE_FORMATS.map((f) => (
                      <SelectItem key={f} value={f}>
                        {f}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="grid gap-2">
              <Label htmlFor="digits">Accession digits</Label>
              <Input
                id="digits"
                type="number"
                min={1}
                max={12}
                value={draft.accessionDigits}
                onChange={(e) =>
                  setDraft({ ...draft, accessionDigits: Number(e.target.value) || 1 })
                }
              />
              <p className="text-[11px] text-muted-foreground">
                Up to {accessionCapacity(draft.accessionDigits).toLocaleString()} per period.
              </p>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="reset">Counter resets</Label>
              <Select
                value={draft.accessionReset}
                onValueChange={(v) => setDraft({ ...draft, accessionReset: v as AccessionReset })}
              >
                <SelectTrigger id="reset">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {(Object.keys(RESET_LABELS) as AccessionReset[]).map((key) => (
                    <SelectItem key={key} value={key}>
                      {RESET_LABELS[key]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap pt-1">
            <Button onClick={() => save(true)} disabled={saving || problems.length > 0}>
              {saving ? "Saving…" : draft.id ? "Save template" : "Save and use"}
            </Button>
            {draft.id && (
              <Button
                variant="outline"
                onClick={() => setDraft(toDraft())}
                disabled={saving}
                className="gap-1.5"
              >
                <IconPlus className="h-4 w-4" />
                New template
              </Button>
            )}
          </div>

          <div className="space-y-2 pt-2 border-t">
            <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
              Start from an example
            </p>
            <div className="flex flex-wrap gap-1.5">
              {EXAMPLES.map((example) => (
                <button
                  key={example.pattern}
                  type="button"
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      pattern: example.pattern,
                      labShortName: example.labShortName ?? prev.labShortName,
                      customText: example.customText ?? prev.customText,
                    }))
                  }
                  className="text-xs rounded-md border px-2 py-1 font-mono hover:bg-muted inline-flex items-center gap-1.5"
                >
                  <IconWand className="h-3 w-3 text-muted-foreground" />
                  {example.label}
                </button>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      {templates.length > 0 && (
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-sm">Saved templates</CardTitle>
            <CardDescription className="text-xs">
              One is in use at a time. Earlier ones are kept because the IDs they issued still
              have to make sense.
            </CardDescription>
          </CardHeader>
          <CardContent className="divide-y">
            {templates.map((template) => (
              <div key={template.id} className="flex items-center gap-3 py-2.5">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-sm font-medium">{template.name}</span>
                    {template.active && (
                      <Badge className="text-[10px] gap-1">
                        <IconCheck className="h-3 w-3" />
                        In use
                      </Badge>
                    )}
                  </div>
                  <p className="text-[11px] text-muted-foreground font-mono truncate">
                    {template.pattern} → {previewLabId(template, previewType)}
                  </p>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="h-7 text-xs"
                    onClick={() => setDraft(toDraft(template))}
                  >
                    Edit
                  </Button>
                  {!template.active && (
                    <>
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-7 text-xs"
                        onClick={() => activateTemplate(template.id)}
                        disabled={saving}
                      >
                        Use this
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-7 w-7 text-muted-foreground hover:text-destructive"
                        onClick={() => remove(template.id)}
                        disabled={saving}
                      >
                        <IconTrash className="h-3.5 w-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
