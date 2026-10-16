"use server";

import { z } from "zod";
import { createOrganization as createOrgQuery, getOrganizationBySlug } from "@/src/lib/db/queries/organizations";
import {
  acceptInvitation as acceptInviteQuery,
  cancelInvitation as declineInviteQuery,
  getInvitationByToken,
} from "@/src/lib/db/queries/invitations";
import { createOrganizationSchema } from "@/src/lib/validations/organization";
import { getSession } from "@/src/lib/auth/get-session";
import { startTrial } from "@/src/lib/licence/trial";
import { TRIAL_DAYS } from "@/src/lib/licence/types";
import { redirect } from "next/navigation";

// Schema for client-side validation of creating an organization
// (We can reuse the one from @/lib/validations/organization but ensure types match)

/**
 * Slug availability for the create-organization form.
 *
 * Requires a session: unauthenticated this is an oracle for enumerating which
 * laboratories exist on a deployment, one guess at a time, which is exactly the
 * kind of thing a tenant on a shared ministry installation should not be able
 * to learn about its neighbours.
 */
export async function checkSlugAvailabilityAction(slug: string): Promise<boolean> {
  const session = await getSession();
  if (!session) return false;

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

    // Nothing in Archon can be recorded without a licence, so a laboratory
    // created with no licence would be a laboratory that cannot be used. The
    // trial is issued here rather than lazily on first write: a thirty-day
    // term has to start on a date the laboratory can see on its billing page
    // from the first minute, not on whenever somebody happened to click.
    //
    // Deliberately not fatal. If it fails, the laboratory still exists and an
    // owner can start the trial from Settings → Billing.
    const trial = await startTrial({
      organizationId: newOrg.id,
      organizationName: newOrg.name,
      userId: session.user.id,
    });

    return {
      success: true,
      org: newOrg,
      trialDays: trial.started ? TRIAL_DAYS : null,
      trialEndsAt: trial.expiresAt ? trial.expiresAt.toISOString() : null,
    };
  } catch (error: unknown) {
    console.error("Create org error:", error);
    return { error: error instanceof Error ? error.message : "Failed to create organization" };
  }
}

/**
 * Resolve an invitation and confirm it is addressed to the signed-in user.
 *
 * Both actions below previously took an invitation id and acted on it after
 * checking only that *somebody* was signed in. Accepting therefore granted
 * membership of whichever organization the id belonged to, at whatever role the
 * invitation carried — up to and including owner — to any account that came
 * into possession of the id, such as a forwarded invitation email. Declining
 * let any signed-in user delete any pending invitation on the deployment.
 *
 * Matching on the invited address is what ties the invitation to the person.
 */
async function resolveOwnInvitation(invitationId: string) {
  const session = await getSession();
  if (!session) return { ok: false as const, error: "Unauthorized" };

  const invite = await getInvitationByToken(invitationId);
  if (!invite) return { ok: false as const, error: "Invitation not found" };

  if (invite.email.toLowerCase() !== session.user.email.toLowerCase()) {
    // Deliberately the same message as a missing invitation. Confirming that an
    // id is real, and naming the address it was sent to, tells an attacker
    // holding a guessed id more than they should learn.
    return { ok: false as const, error: "Invitation not found" };
  }

  return { ok: true as const, session, invite };
}

export async function acceptInvitationAction(invitationId: string) {
  const resolved = await resolveOwnInvitation(invitationId);
  if (!resolved.ok) return { error: resolved.error };
  const { session, invite } = resolved;

  if (invite.status !== "pending") return { error: `Invitation is ${invite.status}` };
  if (new Date() > invite.expiresAt) return { error: "Invitation has expired" };

  try {
    await acceptInviteQuery(invite.id, session.user.id, session.user.email);
    return { success: true };
  } catch (error: unknown) {
    return { error: error instanceof Error ? error.message : "Failed to accept invitation" };
  }
}

export async function declineInvitationAction(invitationId: string) {
  const resolved = await resolveOwnInvitation(invitationId);
  if (!resolved.ok) return { error: resolved.error };

  try {
    // Deleting the row is how a decline is recorded.
    await declineInviteQuery(resolved.invite.id, resolved.invite.organizationId);
    return { success: true };
  } catch (error: unknown) {
    return { error: error instanceof Error ? error.message : "Failed to decline invitation" };
  }
}
