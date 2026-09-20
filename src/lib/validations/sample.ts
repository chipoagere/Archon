import { z } from "zod";

export const createSampleSchema = z.object({
  externalId: z.string().min(1, "External ID is required").max(100),
  projectId: z.string().uuid(),
  workflowId: z.string().uuid(),
  // Which folder it is filed in — "Blood", "Tissue". Null or absent means
  // unfiled, which stays a legitimate state for a lab that does not use them.
  folderId: z.string().uuid().optional().nullable(),
  assignedTo: z.string().optional().nullable(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export type CreateSampleSchema = z.infer<typeof createSampleSchema>;

export const updateSampleStageSchema = z.object({
  data: z.record(z.string(), z.unknown()).optional(),
  notes: z.string().optional().nullable(),
  status: z.enum(["PENDING", "IN_PROGRESS", "COMPLETED", "SKIPPED"]).optional(),
});

export type UpdateSampleStageSchema = z.infer<typeof updateSampleStageSchema>;

export const createWorkflowSchema = z.object({
  name: z.string().min(1, "Name is required").max(100),
  description: z.string().optional(),
  organizationId: z.string().uuid(),
  stages: z
    .array(
      z.object({
        key: z.string().min(1),
        name: z.string().min(1),
        order: z.number().int().min(0),
        fields: z.array(
          z.object({
            id: z.string().min(1),
            name: z.string().min(1),
            type: z.enum(["text", "number", "select", "date", "image", "file"]),
            unit: z.string().optional(),
            options: z.array(z.string()).optional(),
            required: z.boolean().optional(),
          }),
        ),
        skippable: z.boolean().optional(),
        protocolIds: z.array(z.string()).optional(),
        sopIds: z.array(z.string()).optional(),
        allowReject: z.boolean().optional(),
      }),
    )
    .min(1, "At least one stage is required"),
});

export type CreateWorkflowSchema = z.infer<typeof createWorkflowSchema>;

export const bulkCreateSamplesSchema = z.object({
  projectId: z.string().uuid(),
  workflowId: z.string().uuid(),
  folderId: z.string().uuid().optional().nullable(),
  externalIds: z.array(z.string().min(1)).min(1, "At least one ID is required"),
});

export type BulkCreateSamplesSchema = z.infer<typeof bulkCreateSamplesSchema>;
