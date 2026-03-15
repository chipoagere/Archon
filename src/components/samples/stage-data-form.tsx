"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import type { StageFieldDefinition } from "@/src/types";

interface StageDataFormProps {
  fields: StageFieldDefinition[];
  values: Record<string, unknown>;
  onChange: (values: Record<string, unknown>) => void;
  disabled?: boolean;
}

export function StageDataForm({
  fields,
  values,
  onChange,
  disabled = false,
}: StageDataFormProps) {
  const handleFieldChange = (fieldId: string, value: unknown) => {
    onChange({ ...values, [fieldId]: value });
  };

  return (
    <div className="grid gap-4">
      {fields.map((field) => (
        <div key={field.id} className="grid gap-2">
          <Label htmlFor={field.id}>
            {field.name}
            {field.required && <span className="text-destructive ml-1">*</span>}
            {field.unit && (
              <span className="text-muted-foreground ml-1 text-xs font-normal">
                ({field.unit})
              </span>
            )}
          </Label>
          {renderField(field, values[field.id], (val) => handleFieldChange(field.id, val), disabled)}
        </div>
      ))}
    </div>
  );
}

function renderField(
  field: StageFieldDefinition,
  value: unknown,
  onChange: (value: unknown) => void,
  disabled: boolean,
) {
  switch (field.type) {
    case "text":
      return (
        <Textarea
          id={field.id}
          value={(value as string) || ""}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
          rows={2}
          placeholder={`Enter ${field.name.toLowerCase()}...`}
        />
      );
    case "number":
      return (
        <Input
          id={field.id}
          type="number"
          value={(value as string) || ""}
          onChange={(e) => onChange(e.target.value ? Number(e.target.value) : "")}
          disabled={disabled}
          placeholder={`Enter ${field.name.toLowerCase()}...`}
        />
      );
    case "date":
      return (
        <Input
          id={field.id}
          type="date"
          value={(value as string) || ""}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
      );
    case "select":
      return (
        <Select
          value={(value as string) || ""}
          onValueChange={onChange}
          disabled={disabled}
        >
          <SelectTrigger>
            <SelectValue placeholder={`Select ${field.name.toLowerCase()}`} />
          </SelectTrigger>
          <SelectContent>
            {field.options?.map((option) => (
              <SelectItem key={option} value={option}>
                {option}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      );
    case "image":
    case "file":
      return (
        <div className="flex flex-col gap-2">
          {value && (
            <p className="text-xs text-muted-foreground truncate">
              Current: {String(value)}
            </p>
          )}
          <Input
            id={field.id}
            type="file"
            accept={field.type === "image" ? "image/*" : undefined}
            disabled={disabled}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onChange(file.name);
            }}
          />
        </div>
      );
    default:
      return (
        <Input
          id={field.id}
          value={(value as string) || ""}
          onChange={(e) => onChange(e.target.value)}
          disabled={disabled}
        />
      );
  }
}
