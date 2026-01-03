import { z } from "zod";

export const projectStatusSchema = z.enum(["Active", "Archived", "Completed"]);

export const createProjectSchema = z.object({
  name: z.string().min(1, "Name is required").max(50),
  description: z.string().optional(),
  color: z.string().optional(),
  status: projectStatusSchema.default("Active"),
  isStarred: z.boolean().default(false),
  organizationId: z.string().uuid(),
});

export type CreateProjectSchema = z.infer<typeof createProjectSchema>;