"use client";

import * as React from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { IconUpload, IconDownload, IconX } from "@tabler/icons-react";
import { toast } from "sonner";
import type { StageFieldDefinition } from "@/src/types";

interface StageDataFormProps {
  fields: StageFieldDefinition[];
  values: Record<string, unknown>;
  onChange: React.Dispatch<React.SetStateAction<Record<string, unknown>>>;
  disabled?: boolean;
  sampleStageId?: string;
}

export function StageDataForm({
  fields,
  values,
  onChange,
  disabled = false,
  sampleStageId,
}: StageDataFormProps) {
  // Use functional updater to avoid stale-closure overwrites when fields change rapidly
  const handleFieldChange = (fieldId: string, value: unknown) => {
    onChange((prev) => ({ ...prev, [fieldId]: value }));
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
          {field.type === "file" || field.type === "image" || field.type === "document" ? (
            <FileUploadField
              field={field}
              value={values[field.id] as string | undefined}
              onChange={(val) => handleFieldChange(field.id, val)}
              disabled={disabled}
              sampleStageId={sampleStageId}
            />
          ) : (
            renderField(field, values[field.id], (val) => handleFieldChange(field.id, val), disabled)
          )}
        </div>
      ))}
    </div>
  );
}

function FileUploadField({
  field,
  value,
  onChange,
  disabled,
  sampleStageId,
}: {
  field: StageFieldDefinition;
  value?: string;
  onChange: (value: string) => void;
  disabled: boolean;
  sampleStageId?: string;
}) {
  const [isUploading, setIsUploading] = React.useState(false);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploading(true);
    try {
      const formData = new FormData();
      formData.append("file", file);
      if (sampleStageId) formData.append("sampleStageId", sampleStageId);

      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const data = await res.json();
      if (data.success && data.url) {
        onChange(data.url);
        toast.success("File uploaded");
      } else {
        toast.error(data.error ?? "Upload failed");
      }
    } catch {
      toast.error("Upload failed");
    } finally {
      setIsUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  // Determine display name from URL path
  const fileName = value ? value.split("/").pop() ?? value : null;
  const isUrl = value?.startsWith("/api/") || value?.startsWith("http");

  return (
    <div className="flex flex-col gap-2">
      {value && (
        <div className="flex items-center gap-2 p-2 rounded-md bg-muted/40 text-xs">
          {isUrl ? (
            <>
              <a
                href={value}
                download={fileName}
                className="flex items-center gap-1 text-primary hover:underline flex-1 truncate"
              >
                <IconDownload className="h-3.5 w-3.5 shrink-0" />
                {fileName}
              </a>
              {!disabled && (
                <button
                  type="button"
                  className="text-muted-foreground hover:text-destructive"
                  onClick={() => onChange("")}
                >
                  <IconX className="h-3.5 w-3.5" />
                </button>
              )}
            </>
          ) : (
            <span className="text-muted-foreground truncate">{value}</span>
          )}
        </div>
      )}
      {!disabled && (
        <>
          <input
            ref={inputRef}
            type="file"
            accept={field.type === "image" ? "image/*" : field.type === "document" ? ".pdf,.doc,.docx,.xls,.xlsx,.csv,.txt" : undefined}
            className="hidden"
            onChange={handleFile}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-8 text-xs w-full"
            disabled={isUploading || disabled}
            onClick={() => inputRef.current?.click()}
          >
            <IconUpload className="h-3.5 w-3.5 mr-1.5" />
            {isUploading ? "Uploading..." : value ? "Replace File" : "Upload File"}
          </Button>
        </>
      )}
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
