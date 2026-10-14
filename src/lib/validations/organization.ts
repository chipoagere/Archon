import { z } from "zod";
import { MemberRole } from "@/src/types";

export const organizationSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z
    .string()
    .min(3, "Slug must be at least 3 characters")
    .regex(
      /^[a-z0-9-]+$/,
      "Slug can only contain lowercase letters, numbers, and dashes",
    ),
  logo: z.string().optional(),
});

export type OrganizationInput = z.infer<typeof organizationSchema>;

export const createOrganizationSchema = organizationSchema;
export type CreateOrganizationInput = OrganizationInput;

export const updateOrganizationSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  slug: z
    .string()
    .min(3, "Slug must be at least 3 characters")
    .regex(
      /^[a-z0-9-]+$/,
      "Slug can only contain lowercase letters, numbers, and dashes",
    ),
  description: z.string().optional(),
  defaultRole: z.nativeEnum(MemberRole).optional().default(MemberRole.MEMBER),
  /**
   * The laboratory's own declared contact — shown on assessor-facing
   * documents (the evidence pack cover page) instead of whichever staff
   * member happened to generate one. Distinct from any individual's account
   * email on purpose.
   */
  contactEmail: z.string().email("Enter a valid email address").optional().or(z.literal("")),
  contactAddress: z.string().max(500).optional(),
});

export type UpdateOrganizationSchema = z.infer<typeof updateOrganizationSchema>;
