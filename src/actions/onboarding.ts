"use server";

import { z } from "zod";
import { createOrganization as createOrgQuery, getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { acceptInvitation as acceptInviteQuery, cancelInvitation as declineInviteQuery } from "@/src/lib/db/queries/invitations";
import { createOrganizationSchema } from "@/src/lib/validations/organization";
import { getSession } from "@/src/lib/auth/get-session";
import { redirect } from "next/navigation";

// Schema for client-side validation of creating an organization
// (We can reuse the one from @/lib/validations/organization but ensure types match)

export async function checkSlugAvailabilityAction(slug: string): Promise<boolean> {
  const org = await getOrganizationBySlug(slug);
  return !org;
}

export async function createOrganizationAction(data: z.infer<typeof createOrganizationSchema>) {
  const session = await getSession();
  if (!session) {
    return { error: "Unauthorized" };
  }

  const validation = createOrganizationSchema.safeParse(data);
  if (!validation.success) {
    return { error: "Invalid input", details: validation.error.flatten() };
  }

  const slugAvailable = await checkSlugAvailabilityAction(data.slug);
  if (!slugAvailable) {
    return { error: "Slug is already taken" };
  }

  try {
    const newOrg = await createOrgQuery(
      {
        name: data.name,
        slug: data.slug,
      },
      session.user.id
    );

    return { success: true, org: newOrg };
  } catch (error: unknown) {
    console.error("Create org error:", error);
    return { error: error instanceof Error ? error.message : "Failed to create organization" };
  }
}

export async function acceptInvitationAction(invitationId: string) {
  const session = await getSession();
  if (!session) {
    return { error: "Unauthorized" };
  }

  try {
    await acceptInviteQuery(invitationId, session.user.id);
    return { success: true };
  } catch (error: unknown) {
    return { error: error instanceof Error ? error.message : "Failed to accept invitation" };
  }
}

export async function declineInvitationAction(invitationId: string) {
  const session = await getSession();
  if (!session) {
    return { error: "Unauthorized" };
  }

  try {
    // We use cancelInvitation to delete the invitation, effectively declining it
    await declineInviteQuery(invitationId);
    return { success: true };
  } catch (error: unknown) {
    return { error: error instanceof Error ? error.message : "Failed to decline invitation" };
  }
}
