"use client";

/**
 * Renders a form from field definitions the laboratory wrote.
 *
 * One component for every lab-defined form in the product — patient
 * registration, the visit header, per-sample intake — because they differ only
 * in which definitions they are handed. Nothing here knows what a patient is.
 *
 * The control each field gets is decided by its type and nothing else, so
 * adding a field type means adding a case here and a case in
 * `coerceFieldValue`. Validation messages come from the same module the server
 * uses (`src/lib/lab/field-types.ts`), which is what stops the browser and the
 * action from disagreeing about what is acceptable.
 */

import * as React from "react";
import { format } from "date-fns";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/src/lib/utils";
import { validateFieldValue, type FieldLike } from "@/src/lib/lab/field-types";
import type { LabFieldConfig, LabFieldType } from "@/src/lib/db/schema";

export type DynamicFieldDefinition = {
  id: string;
  label: string;
  fieldType: LabFieldType;
  config: LabFieldConfig;
  required: boolean;
};

export type DynamicFieldValues = Record<string, unknown>;

export function DynamicFieldForm({
  fields,
  values,
  onChange,
  disabled = false,
  /** Shown instead of nothing when the laboratory has defined no fields. */
  emptyHint,
  columns = 2,
  /** Render validation messages. Off until the person has tried to submit. */
  showErrors = false,
  className,
}: {
  fields: DynamicFieldDefinition[];
  values: DynamicFieldValues;
  onChange: React.Dispatch<React.SetStateAction<DynamicFieldValues>>;
  disabled?: boolean;
  emptyHint?: string;
  columns?: 1 | 2;
  showErrors?: boolean;
  className?: string;
}) {
  const set = (id: string, value: unknown) =>
    onChange((prev) => ({ ...prev, [id]: value }));

  if (fields.length === 0) {
    return emptyHint ? (
      <p className="text-sm text-muted-foreground rounded-md border border-dashed px-3 py-2">
        {emptyHint}
      </p>
    ) : null;
  }

  return (
    <div
      className={cn(
        "grid gap-4",
        columns === 2 && "sm:grid-cols-2",
        className,
      )}
    >
      {fields.map((field) => {
        const value = values[field.id];
        const error = showErrors ? validateFieldValue(field as FieldLike, value ?? null) : null;
        const wide = field.fieldType === "TEXTAREA" || field.fieldType === "MULTISELECT";

        return (
          <div key={field.id} className={cn("grid gap-2", wide && columns === 2 && "sm:col-span-2")}>
            <Label htmlFor={field.id} className="text-xs font-medium">
              {field.label}
              {field.required && <span className="text-destructive ml-1">*</span>}
            </Label>
            <DynamicFieldInput
              field={field}
              value={value}
              onChange={(v) => set(field.id, v)}
              disabled={disabled}
              invalid={!!error}
            />
            {field.config.helpText && !error && (
              <p className="text-[11px] text-muted-foreground">{field.config.helpText}</p>
            )}
            {error && <p className="text-[11px] text-destructive">{error}</p>}
          </div>
        );
      })}
    </div>
  );
}

export function DynamicFieldInput({
  field,
  value,
  onChange,
  disabled = false,
  invalid = false,
}: {
  field: DynamicFieldDefinition;
  value: unknown;
  onChange: (value: unknown) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const invalidClass = invalid ? "border-destructive" : undefined;
  const { config } = field;

  switch (field.fieldType) {
    case "TEXTAREA":
      return (
        <Textarea
          id={field.id}
          rows={3}
          maxLength={config.maxLength}
          placeholder={config.placeholder}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className={invalidClass}
        />
      );

    case "INTEGER":
      return (
        <Input
          id={field.id}
          type="number"
          step={1}
          min={config.min}
          max={config.max}
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          disabled={disabled}
          className={invalidClass}
        />
      );

    case "DECIMAL":
      return (
        <Input
          id={field.id}
          type="number"
          // The admin's precision becomes the input's step, so the control
          // itself refuses a third decimal place on a test reported to two.
          step={config.precision !== undefined ? 10 ** -config.precision : "any"}
          min={config.min}
          max={config.max}
          value={value === null || value === undefined ? "" : String(value)}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          disabled={disabled}
          className={invalidClass}
        />
      );

    case "SELECT":
      return (
        <Select
          value={(value as string) ?? ""}
          onValueChange={(v) => onChange(v === "__none" ? null : v)}
          disabled={disabled}
        >
          <SelectTrigger className={invalidClass}>
            <SelectValue placeholder={config.placeholder ?? "Select…"} />
          </SelectTrigger>
          <SelectContent>
            {!field.required && <SelectItem value="__none">Not recorded</SelectItem>}
            {(config.options ?? []).map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );

    case "MULTISELECT":
      return (
        <MultiSelectField
          options={config.options ?? []}
          value={Array.isArray(value) ? (value as string[]) : []}
          onChange={onChange}
          disabled={disabled}
          invalid={invalid}
        />
      );

    case "DATE":
      return (
        <Input
          id={field.id}
          type="date"
          max={config.dateRange === "past" ? today() : undefined}
          min={config.dateRange === "future" ? today() : undefined}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value || null)}
          disabled={disabled}
          className={invalidClass}
        />
      );

    case "DATETIME":
      return (
        <Input
          id={field.id}
          type="datetime-local"
          max={config.dateRange === "past" ? nowLocal() : undefined}
          min={config.dateRange === "future" ? nowLocal() : undefined}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value || null)}
          disabled={disabled}
          className={invalidClass}
        />
      );

    case "CHECKBOX":
      return (
        <div className="flex items-center gap-2 h-9">
          <Checkbox
            id={field.id}
            checked={value === true}
            onCheckedChange={(checked) => onChange(checked === true)}
            disabled={disabled}
          />
          <span className="text-sm text-muted-foreground">
            {value === true ? "Yes" : "No"}
          </span>
        </div>
      );

    case "AUTO":
      return (
        <div className="flex items-center h-9 gap-2 rounded-md border border-dashed px-3 text-sm text-muted-foreground">
          <Badge variant="secondary" className="text-[10px]">Auto</Badge>
          {autoPreview(config.autoRule)}
        </div>
      );

    case "TEXT":
    default:
      return (
        <Input
          id={field.id}
          maxLength={config.maxLength}
          placeholder={config.placeholder}
          value={(value as string) ?? ""}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          className={invalidClass}
        />
      );
  }
}

/**
 * Multi-select as a set of toggles rather than a dropdown.
 *
 * "Organisms isolated" is answered by ticking two of six, and a dropdown that
 * has to be reopened for each one turns a two-second answer into a fiddle.
 */
function MultiSelectField({
  options,
  value,
  onChange,
  disabled,
  invalid,
}: {
  options: string[];
  value: string[];
  onChange: (value: string[]) => void;
  disabled?: boolean;
  invalid?: boolean;
}) {
  const toggle = (option: string) => {
    onChange(value.includes(option) ? value.filter((v) => v !== option) : [...value, option]);
  };

  return (
    <div
      className={cn(
        "flex flex-wrap gap-1.5 rounded-md border px-2 py-2 min-h-9",
        invalid && "border-destructive",
        disabled && "opacity-60",
      )}
    >
      {options.length === 0 && (
        <span className="text-xs text-muted-foreground px-1">No options configured.</span>
      )}
      {options.map((option) => {
        const on = value.includes(option);
        return (
          <button
            key={option}
            type="button"
            disabled={disabled}
            onClick={() => toggle(option)}
            className={cn(
              "text-xs rounded-full border px-2.5 py-1 transition-colors",
              on
                ? "bg-primary text-primary-foreground border-primary"
                : "hover:bg-muted text-muted-foreground",
            )}
          >
            {option}
          </button>
        );
      })}
    </div>
  );
}

function autoPreview(rule: LabFieldConfig["autoRule"]): string {
  switch (rule) {
    case "LAB_ID":
      return "Filled with the sample's lab ID on save";
    case "TODAY":
      return format(new Date(), "yyyy-MM-dd");
    case "NOW":
      return format(new Date(), "yyyy-MM-dd HH:mm");
    case "USER":
      return "Filled with your name on save";
    default:
      return "Filled by the system";
  }
}

function today(): string {
  return format(new Date(), "yyyy-MM-dd");
}

function nowLocal(): string {
  return format(new Date(), "yyyy-MM-dd'T'HH:mm");
}
