import { z } from "zod";

export const createSopSchema = z.object({
  title: z.string().min(1, "Title is required").max(200),
  description: z.string().optional(),
  category: z.string().optional(),
  version: z.string().optional(),
  organizationId: z.string().uuid(),
  fileUrl: z.string().optional(),
  fileName: z.string().optional(),
  fileMimeType: z.string().optional(),
});

export type CreateSopSchema = z.infer<typeof createSopSchema>;

export const updateSopSchema = z.object({
  title: z.string().min(1).max(200).optional(),
  description: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  version: z.string().optional(),
  fileUrl: z.string().optional(),
  fileName: z.string().optional(),
  fileMimeType: z.string().optional(),
});

export type UpdateSopSchema = z.infer<typeof updateSopSchema>;
