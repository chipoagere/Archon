import { z } from "zod";

export const notebookTypeSchema = z.enum(["FOLDER", "ENTRY"]);

export const createNotebookSchema = z.object({
  title: z.string().min(1, "Title is required").max(100),
  content: z.string().optional().nullable(),
  type: notebookTypeSchema.default("ENTRY"),
  parentId: z.string().uuid().optional().nullable(),
  projectId: z.string().uuid(),
  status: z.enum(["DRAFT", "FINALIZED"]).default("DRAFT"),
});

export type CreateNotebookSchema = z.infer<typeof createNotebookSchema>;
