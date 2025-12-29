import { z } from "zod";

export const inviteMemberSchema = z.object({
  email: z.string().email("Invalid email address"),
  role: z.enum(["owner", "admin", "member"]),
});

export const updateRoleSchema = z.object({
  memberId: z.string(),
  role: z.enum(["owner", "admin", "member"]),
});
