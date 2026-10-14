"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { getSession, getUserOrganizations } from "@/src/lib/auth/get-session";
import { updateOrganization as updateOrgQuery, getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import { getMember } from "@/src/lib/db/queries/members";
import { updateOrganizationSchema } from "@/src/lib/validations/organization";
import { redirect } from "next/navigation";
import { logAuditEvent } from "./audit";

export async function updateOrganization(
  orgId: string,
  data: z.infer<typeof updateOrganizationSchema>
) {
  const session = await getSession();
  if (!session) {
    return { error: "Unauthorized" };
  }

  // Verify permission (must be owner or admin of the org)
  const currentMember = await getMember(orgId, session.user.id);
  if (!currentMember || (currentMember.role !== "owner" && currentMember.role !== "admin")) {
    return { error: "You do not have permission to update this organization" };
  }
  
  const validation = updateOrganizationSchema.safeParse(data);
  if (!validation.success) {
    return { error: "Invalid input", details: validation.error.flatten() };
  }

  // Check slug uniqueness if changed
  const existingOrgWithSlug = await getOrganizationBySlug(data.slug);
  if (existingOrgWithSlug && existingOrgWithSlug.id !== orgId) {
    return { error: "Slug is already taken" };
  }

  try {
    const updatedOrg = await updateOrgQuery(orgId, {
      name: data.name,
      slug: data.slug,
      description: data.description,
      defaultRole: data.defaultRole,
      contactEmail: data.contactEmail ? data.contactEmail.trim() : null,
      contactAddress: data.contactAddress ? data.contactAddress.trim() : null,
    });

    // `defaultRole` decides what every future member is granted on joining, so
    // a change here is an access-control change and has to be traceable.
    await logAuditEvent({
      action: "UPDATE",
      resourceType: "ORGANIZATION",
      resourceId: orgId,
      organizationId: orgId,
      metadata: { name: data.name, slug: data.slug, defaultRole: data.defaultRole },
    });

    revalidatePath(`/${updatedOrg.slug}`);
    revalidatePath(`/${updatedOrg.slug}/settings`);
    
    // If slug changed, we need to redirect
    if (updatedOrg.slug !== data.slug) {
        // This might be tricky in a server action consumed by client component
        // Usually we return the new slug and let client handle redirect
    }

    return { success: true, data: updatedOrg };
  } catch (error: unknown) {
    console.error("Update org error:", error);
    return { error: error instanceof Error ? error.message : "Failed to update organization" };
  }
}
