import { z } from "zod";

export const protocolFieldReferenceRangeSchema = z.object({
  min: z.number().optional(),
  max: z.number().optional(),
  normalValues: z.array(z.string()).optional(),
});

export const protocolStepFieldSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["text", "number", "select", "checkbox", "image", "temperature", "volume", "concentration"]),
  unit: z.string().optional(),
  options: z.array(z.string()).optional(),
  required: z.boolean().optional(),
  referenceRange: protocolFieldReferenceRangeSchema.optional(),
});

export const protocolStepSchema = z.object({
  id: z.string().min(1),
  order: z.number().int().min(0),
  title: z.string().min(1),
  instructions: z.string(),
  fields: z.array(protocolStepFieldSchema),
  duration: z.string().optional(),
});

export const createProtocolTemplateSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  description: z.string().optional(),
  category: z.string().optional(),
  organizationId: z.string().uuid(),
  steps: z.array(protocolStepSchema).min(1, "At least one step is required"),
  isGlobal: z.boolean().optional(),
});

export type CreateProtocolTemplateSchema = z.infer<typeof createProtocolTemplateSchema>;

export const startProtocolExecutionSchema = z.object({
  templateId: z.string().uuid(),
  projectId: z.string().uuid(),
  sampleStageId: z.string().uuid().optional().nullable(),
});

export type StartProtocolExecutionSchema = z.infer<typeof startProtocolExecutionSchema>;

export const updateProtocolStepSchema = z.object({
  stepId: z.string().min(1),
  status: z.enum(["pending", "completed", "skipped"]),
  fieldValues: z.record(z.string(), z.unknown()).optional(),
  notes: z.string().optional(),
});

export type UpdateProtocolStepSchema = z.infer<typeof updateProtocolStepSchema>;
