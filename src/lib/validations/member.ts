import { z } from "zod";

export const inviteMemberSchema = z.object({
  email: z.string().email("Invalid email address"),
  role: z.enum(["owner", "admin", "member"]),
});

export const updateRoleSchema = z.object({
  memberId: z.string(),
  // `collaborator` is assignable here but not in `inviteMemberSchema`: it is a
  // standing you can move somebody down to once they are here and on a study,
  // not one you can invite somebody into laboratory-wide, because a
  // collaborator with no research attached has access to nothing at all.
  role: z.enum(["owner", "admin", "member", "collaborator"]),
});
