"use client";

/**
 * The test editor — level 4 of the decision tree.
 *
 * Everything that decides how one measurement is taken, judged and printed:
 * its result type, its unit, its expected values, its stratified reference
 * ranges, whether it is routine or requested, and whether it is calculated.
 *
 * The reference-range editor is the consequential part. A range is tied to the
 * population it applies to, so an administrator adds "adult male" and "adult
 * female" as separate rows rather than one range with a note in it — which is
 * what lets the system pick the right one from the patient's own sex and age
 * instead of asking an analyst to remember.
 */

import * as React from "react";
import { toast } from "sonner";
import { IconPlus, IconTrash, IconAlertTriangle, IconFunction } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { LAB_FIELD_TYPES } from "@/src/lib/lab/field-types";
import { AGE_BANDS, describeRangePopulation, formatRange } from "@/src/lib/lab/reference-range";
import {
  FORMULA_FUNCTION_NAMES,
  PATIENT_VARIABLES,
  validateFormula,
} from "@/src/lib/lab/calculated";
import { createLabTestAction, updateLabTestAction } from "@/src/lib/actions/sample-types";
import type {
  LabFieldType,
  LabTest,
  LabTestGroup,
  TestReferenceRange,
} from "@/src/lib/db/schema";

const RESULT_TYPES = LAB_FIELD_TYPES.filter((t) => t.usableAsResult);

export type TestDraft = {
  id?: string;
  sampleTypeId: string;
  groupId: string | null;
  parentTestId: string | null;
  name: string;
  code: string;
  resultType: LabFieldType;
  unit: string;
  precision: number | null;
  options: string[];
  abnormalOptions: string[];
  referenceRanges: TestReferenceRange[];
  isRoutine: boolean;
  formula: string;
};

export function emptyTestDraft(
  sampleTypeId: string,
  groupId: string | null = null,
  parentTestId: string | null = null,
): TestDraft {
  return {
    sampleTypeId,
    groupId,
    parentTestId,
    name: "",
    code: "",
    resultType: "DECIMAL",
    unit: "",
    precision: 1,
    options: [],
    abnormalOptions: [],
    referenceRanges: [],
    isRoutine: true,
    formula: "",
  };
}

export function toTestDraft(test: LabTest): TestDraft {
  return {
    id: test.id,
    sampleTypeId: test.sampleTypeId,
    groupId: test.groupId,
    parentTestId: test.parentTestId,
    name: test.name,
    code: test.code,
    resultType: test.resultType,
    unit: test.unit ?? "",
    precision: test.precision,
    options: test.options ?? [],
    abnormalOptions: test.abnormalOptions ?? [],
    referenceRanges: test.referenceRanges ?? [],
    isRoutine: test.isRoutine,
    formula: test.formula ?? "",
  };
}

function suggestCode(name: string): string {
  const base = name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .replace(/^([0-9])/, "t$1");
  return base || "test";
}

export function TestEditorDialog({
  orgSlug,
  draft,
  groups,
  parentCandidates,
  siblingCodes,
  onClose,
  onSaved,
}: {
  orgSlug: string;
  draft: TestDraft | null;
  groups: LabTestGroup[];
  /** Tests this one may hang under — root tests of the same sample type. */
  parentCandidates: LabTest[];
  /** Codes available to a formula. */
  siblingCodes: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [local, setLocal] = React.useState<TestDraft | null>(draft);
  const [optionsText, setOptionsText] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [codeTouched, setCodeTouched] = React.useState(false);

  React.useEffect(() => {
    setLocal(draft);
    setOptionsText((draft?.options ?? []).join("\n"));
    setCodeTouched(!!draft?.id);
  }, [draft]);

  if (!local) return null;

  const set = <K extends keyof TestDraft>(key: K, value: TestDraft[K]) =>
    setLocal((prev) => (prev ? { ...prev, [key]: value } : prev));

  const options = optionsText
    .split("\n")
    .map((o) => o.trim())
    .filter(Boolean);

  const numeric = local.resultType === "INTEGER" || local.resultType === "DECIMAL";
  const qualitative =
    local.resultType === "SELECT" ||
    local.resultType === "MULTISELECT" ||
    local.resultType === "CHECKBOX";

  const effectiveCode = local.code || suggestCode(local.name);
  const formulaProblem =
    local.formula.trim() === ""
      ? null
      : validateFormula(local.formula, siblingCodes.filter((c) => c !== effectiveCode));

  const save = async () => {
    setSaving(true);
    const payload = {
      orgSlug,
      sampleTypeId: local.sampleTypeId,
      groupId: local.groupId,
      parentTestId: local.parentTestId,
      name: local.name,
      code: effectiveCode,
      resultType: local.resultType,
      unit: local.unit || null,
      precision: local.resultType === "DECIMAL" ? local.precision : null,
      options: qualitative && local.resultType !== "CHECKBOX" ? options : [],
      abnormalOptions: local.abnormalOptions.filter(
        (o) => local.resultType === "CHECKBOX" || options.includes(o),
      ),
      referenceRanges: numeric ? local.referenceRanges : [],
      isRoutine: local.isRoutine,
      formula: numeric && local.formula.trim() ? local.formula.trim() : null,
    };

    const result = local.id
      ? await updateLabTestAction(local.id, payload)
      : await createLabTestAction(payload);
    setSaving(false);

    if ("error" in result && result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(local.id ? "Test updated." : `"${local.name}" added.`);
    onSaved();
  };

  const addRange = () => {
    set("referenceRanges", [
      ...local.referenceRanges,
      { id: crypto.randomUUID(), sex: "ANY" },
    ]);
  };

  const updateRange = (id: string, patch: Partial<TestReferenceRange>) => {
    set(
      "referenceRanges",
      local.referenceRanges.map((r) => (r.id === id ? { ...r, ...patch } : r)),
    );
  };

  const removeRange = (id: string) => {
    set("referenceRanges", local.referenceRanges.filter((r) => r.id !== id));
  };

  const toggleAbnormal = (option: string) => {
    set(
      "abnormalOptions",
      local.abnormalOptions.includes(option)
        ? local.abnormalOptions.filter((o) => o !== option)
        : [...local.abnormalOptions, option],
    );
  };

  const checkboxOptions = ["Yes", "No"];

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-3xl max-h-[92vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {local.id ? "Edit test" : local.parentTestId ? "New sub-test" : "New test"}
          </DialogTitle>
          <DialogDescription>
            What is measured, in what unit, and what counts as normal for which patients.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5 py-2">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="testName">Test name</Label>
              <Input
                id="testName"
                value={local.name}
                onChange={(e) => {
                  set("name", e.target.value);
                  if (!codeTouched) set("code", suggestCode(e.target.value));
                }}
                placeholder="Haemoglobin"
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="testCode">Code</Label>
              <Input
                id="testCode"
                value={local.code}
                onChange={(e) => {
                  setCodeTouched(true);
                  set("code", e.target.value.toLowerCase());
                }}
                placeholder={suggestCode(local.name) || "haemoglobin"}
                className="font-mono"
              />
              <p className="text-[11px] text-muted-foreground">
                Used by formulas and by result lookups. Unique per sample type.
              </p>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="grid gap-2">
              <Label htmlFor="resultType">Result type</Label>
              <Select
                value={local.resultType}
                onValueChange={(v) => set("resultType", v as LabFieldType)}
                disabled={!!local.id && false}
              >
                <SelectTrigger id="resultType">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {RESULT_TYPES.map((t) => (
                    <SelectItem key={t.type} value={t.type}>
                      {t.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="unit">Unit</Label>
              <Input
                id="unit"
                value={local.unit}
                onChange={(e) => set("unit", e.target.value)}
                placeholder="g/dL"
                disabled={!numeric}
              />
              <p className="text-[11px] text-muted-foreground">
                Set here only — never at data entry.
              </p>
            </div>

            {local.resultType === "DECIMAL" && (
              <div className="grid gap-2">
                <Label htmlFor="precision">Decimal places</Label>
                <Input
                  id="precision"
                  type="number"
                  min={0}
                  max={6}
                  value={local.precision ?? ""}
                  onChange={(e) =>
                    set("precision", e.target.value === "" ? null : Number(e.target.value))
                  }
                />
              </div>
            )}
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-2">
              <Label htmlFor="group">Group or panel</Label>
              <Select
                value={local.groupId ?? "__none"}
                onValueChange={(v) => set("groupId", v === "__none" ? null : v)}
              >
                <SelectTrigger id="group">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Ungrouped</SelectItem>
                  {groups.map((g) => (
                    <SelectItem key={g.id} value={g.id}>
                      {g.name}
                      {g.isPanel ? " (panel)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div className="grid gap-2">
              <Label htmlFor="parent">Sub-test of</Label>
              <Select
                value={local.parentTestId ?? "__none"}
                onValueChange={(v) => set("parentTestId", v === "__none" ? null : v)}
              >
                <SelectTrigger id="parent">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none">Not a sub-test</SelectItem>
                  {parentCandidates
                    .filter((t) => t.id !== local.id)
                    .map((t) => (
                      <SelectItem key={t.id} value={t.id}>
                        {t.name}
                      </SelectItem>
                    ))}
                </SelectContent>
              </Select>
              <p className="text-[11px] text-muted-foreground">
                A sensitivity hangs under its culture, and is only asked for once the culture has
                a result.
              </p>
            </div>
          </div>

          <div className="flex items-center justify-between rounded-md border px-3 py-2">
            <div>
              <Label htmlFor="routine" className="text-sm">Routine</Label>
              <p className="text-[11px] text-muted-foreground">
                Routine tests appear on every worksheet for this sample type. Turn this off for a
                test that is only done when specifically requested.
              </p>
            </div>
            <Switch
              id="routine"
              checked={local.isRoutine}
              onCheckedChange={(v) => set("isRoutine", v)}
            />
          </div>

          {/* Qualitative results: the expected values, and which of them the
              laboratory calls abnormal. */}
          {qualitative && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="space-y-1">
                <h4 className="text-sm font-medium">Expected values</h4>
                <p className="text-[11px] text-muted-foreground">
                  What an analyst may choose. Flagging applies only to the ones you mark abnormal
                  — &ldquo;Escherichia coli&rdquo; is abnormal because this laboratory says so.
                </p>
              </div>

              {local.resultType !== "CHECKBOX" && (
                <Textarea
                  rows={4}
                  value={optionsText}
                  onChange={(e) => setOptionsText(e.target.value)}
                  placeholder={"No growth\nEscherichia coli\nKlebsiella pneumoniae"}
                  className="font-mono text-xs"
                />
              )}

              <div className="space-y-1.5">
                <p className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                  Mark abnormal
                </p>
                <div className="flex flex-wrap gap-1.5">
                  {(local.resultType === "CHECKBOX" ? checkboxOptions : options).map((option) => {
                    const on = local.abnormalOptions.includes(option);
                    return (
                      <button
                        key={option}
                        type="button"
                        onClick={() => toggleAbnormal(option)}
                        className={cn(
                          "text-xs rounded-full border px-2.5 py-1 transition-colors",
                          on
                            ? "border-amber-500 bg-amber-50 text-amber-900"
                            : "hover:bg-muted text-muted-foreground",
                        )}
                      >
                        {option}
                      </button>
                    );
                  })}
                  {options.length === 0 && local.resultType !== "CHECKBOX" && (
                    <span className="text-xs text-muted-foreground">
                      Add some values above first.
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* Numeric results: stratified reference ranges. */}
          {numeric && (
            <div className="space-y-3 rounded-lg border p-3">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1">
                  <h4 className="text-sm font-medium">Reference ranges</h4>
                  <p className="text-[11px] text-muted-foreground max-w-xl">
                    Add one row per population. The system picks the most specific row that fits
                    the patient&apos;s sex and age at collection; a result with no matching row is
                    recorded unflagged rather than guessed at.
                  </p>
                </div>
                <Button size="sm" variant="outline" className="gap-1.5 shrink-0" onClick={addRange}>
                  <IconPlus className="h-3.5 w-3.5" />
                  Add range
                </Button>
              </div>

              {local.referenceRanges.length === 0 ? (
                <p className="text-xs text-muted-foreground py-1">
                  No ranges. Results will be recorded without a normal/abnormal flag.
                </p>
              ) : (
                <div className="space-y-3">
                  {local.referenceRanges.map((range) => (
                    <RangeRow
                      key={range.id}
                      range={range}
                      unit={local.unit}
                      onChange={(patch) => updateRange(range.id, patch)}
                      onRemove={() => removeRange(range.id)}
                    />
                  ))}
                </div>
              )}
            </div>
          )}

          {/* Calculated tests. */}
          {numeric && (
            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <IconFunction className="h-4 w-4 text-muted-foreground" />
                <h4 className="text-sm font-medium">Calculated (optional)</h4>
              </div>
              <p className="text-[11px] text-muted-foreground">
                Leave empty for a test an analyst enters. Give a formula and the value is computed
                from the sample&apos;s other results instead — and cannot be typed over.
              </p>
              <Input
                value={local.formula}
                onChange={(e) => set("formula", e.target.value)}
                placeholder="175 * pow(creatinine / 88.4, -1.154) * pow(age, -0.203) * if(sex_female, 0.742, 1)"
                className={cn("font-mono text-xs", formulaProblem && "border-destructive")}
              />
              {formulaProblem ? (
                <p className="text-[11px] text-destructive flex items-start gap-1">
                  <IconAlertTriangle className="h-3 w-3 mt-0.5 shrink-0" />
                  {formulaProblem}
                </p>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  Available: {[...PATIENT_VARIABLES, ...siblingCodes.filter((c) => c !== effectiveCode)].join(", ") || "no other tests yet"}
                  {" · "}
                  {FORMULA_FUNCTION_NAMES.join(", ")}
                </p>
              )}
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button
            onClick={save}
            disabled={saving || !local.name.trim() || !!formulaProblem}
          >
            {saving ? "Saving…" : local.id ? "Save changes" : "Add test"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RangeRow({
  range,
  unit,
  onChange,
  onRemove,
}: {
  range: TestReferenceRange;
  unit: string;
  onChange: (patch: Partial<TestReferenceRange>) => void;
  onRemove: () => void;
}) {
  const bandValue = React.useMemo(() => {
    const match = AGE_BANDS.find(
      (b) => b.ageMinDays === range.ageMinDays && b.ageMaxDays === range.ageMaxDays,
    );
    if (match) return match.label;
    if (range.ageMinDays === undefined && range.ageMaxDays === undefined) return "Any age";
    return "__custom";
  }, [range.ageMinDays, range.ageMaxDays]);

  const num = (value: string) => (value === "" ? undefined : Number(value));

  return (
    <div className="rounded-md border bg-muted/20 p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <Badge variant="outline" className="text-[10px]">
            {describeRangePopulation(range)}
          </Badge>
          <span className="text-[11px] text-muted-foreground font-mono">
            {formatRange(range, unit)}
          </span>
        </div>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7 text-muted-foreground hover:text-destructive"
          onClick={onRemove}
        >
          <IconTrash className="h-3.5 w-3.5" />
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="grid gap-1.5">
          <Label className="text-[11px]">Sex</Label>
          <Select
            value={range.sex}
            onValueChange={(v) => onChange({ sex: v as TestReferenceRange["sex"] })}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ANY">Any sex</SelectItem>
              <SelectItem value="MALE">Male</SelectItem>
              <SelectItem value="FEMALE">Female</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <div className="grid gap-1.5">
          <Label className="text-[11px]">Age band</Label>
          <Select
            value={bandValue}
            onValueChange={(label) => {
              const band = AGE_BANDS.find((b) => b.label === label);
              if (!band) return;
              onChange(
                band.label === "Any age"
                  ? { ageMinDays: undefined, ageMaxDays: undefined }
                  : { ageMinDays: band.ageMinDays, ageMaxDays: band.ageMaxDays },
              );
            }}
          >
            <SelectTrigger className="h-8 text-xs">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {AGE_BANDS.map((band) => (
                <SelectItem key={band.label} value={band.label}>
                  {band.label}
                </SelectItem>
              ))}
              {bandValue === "__custom" && (
                <SelectItem value="__custom">
                  Custom: {range.ageMinDays ?? 0}–{range.ageMaxDays ?? "∞"} days
                </SelectItem>
              )}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-4">
        <div className="grid gap-1.5">
          <Label className="text-[11px]">Low</Label>
          <Input
            type="number"
            step="any"
            className="h-8 text-xs"
            value={range.low ?? ""}
            onChange={(e) => onChange({ low: num(e.target.value) })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label className="text-[11px]">High</Label>
          <Input
            type="number"
            step="any"
            className="h-8 text-xs"
            value={range.high ?? ""}
            onChange={(e) => onChange({ high: num(e.target.value) })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label className="text-[11px] text-destructive">Critical low</Label>
          <Input
            type="number"
            step="any"
            className="h-8 text-xs"
            value={range.criticalLow ?? ""}
            onChange={(e) => onChange({ criticalLow: num(e.target.value) })}
          />
        </div>
        <div className="grid gap-1.5">
          <Label className="text-[11px] text-destructive">Critical high</Label>
          <Input
            type="number"
            step="any"
            className="h-8 text-xs"
            value={range.criticalHigh ?? ""}
            onChange={(e) => onChange({ criticalHigh: num(e.target.value) })}
          />
        </div>
      </div>

      <div className="grid gap-1.5">
        <Label className="text-[11px]">Note (optional)</Label>
        <Input
          className="h-8 text-xs"
          value={range.note ?? ""}
          onChange={(e) => onChange({ note: e.target.value || undefined })}
          placeholder="Printed beside the range on the report"
        />
      </div>
    </div>
  );
}
