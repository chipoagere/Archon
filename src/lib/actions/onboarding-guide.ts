"use server";

import { revalidatePath } from "next/cache";
import { count, eq, and, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  onboardingProgress,
  project,
  notebook,
  sample,
  sop,
  equipment,
  member,
  electronicSignature,
} from "@/src/lib/db/schema";
import { tryOrgAccess } from "@/src/lib/auth/access";

/**
 * First-run guide.
 *
 * Completion is *derived from the laboratory's actual data*, not from the user
 * clicking "next". A checklist that ticks itself when you click it teaches
 * nothing and measures nothing; one that ticks when you have genuinely created
 * your first notebook entry tells both of us something true.
 *
 * The stored row only records dismissal, so the guide can be put away and stays
 * away across devices.
 */

export interface GuideStep {
  key: string;
  title: string;
  /** What the user gets out of doing it — not what the software does. */
  description: string;
  href: string;
  cta: string;
  done: boolean;
  /** Steps only an owner or admin can complete are hidden from members. */
  adminOnly?: boolean;
  /** Marks the step that introduces a licensed capability. */
  licensed?: boolean;
}

export interface GuideState {
  steps: GuideStep[];
  completed: number;
  total: number;
  dismissed: boolean;
  /** True once every visible step is done — the guide then congratulates and retires. */
  finished: boolean;
}

export async function getOnboardingGuideAction(orgSlug: string): Promise<
  { error: string } | { success: true; guide: GuideState }
> {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  // Each signal is its own query rather than one hand-written SQL blob.
  // Interpolating columns into a raw `sql` subquery emits them unqualified, so
  // a join like notebook→project produced `ON "project_id" = "id"`, which is
  // ambiguous and fails. The query builder qualifies them correctly.
  const orgId = ctx.organizationId;

  const [progress, projects, entries, signatures, samples, sops, instruments, members] =
    await Promise.all([
      db.query.onboardingProgress.findFirst({
        where: and(
          eq(onboardingProgress.userId, ctx.userId),
          eq(onboardingProgress.organizationId, orgId),
        ),
      }),

      db.select({ n: count() }).from(project).where(eq(project.organizationId, orgId)),

      db
        .select({ n: count() })
        .from(notebook)
        .innerJoin(project, eq(notebook.projectId, project.id))
        .where(and(eq(project.organizationId, orgId), eq(notebook.type, "ENTRY"))),

      db
        .select({ n: count() })
        .from(electronicSignature)
        .where(eq(electronicSignature.organizationId, orgId)),

      db
        .select({ n: count() })
        .from(sample)
        .innerJoin(project, eq(sample.projectId, project.id))
        .where(eq(project.organizationId, orgId)),

      db.select({ n: count() }).from(sop).where(eq(sop.organizationId, orgId)),

      db.select({ n: count() }).from(equipment).where(eq(equipment.organizationId, orgId)),

      db.select({ n: count() }).from(member).where(eq(member.organizationId, orgId)),
    ]);

  const c = {
    projects: projects[0]?.n ?? 0,
    entries: entries[0]?.n ?? 0,
    signatures: signatures[0]?.n ?? 0,
    samples: samples[0]?.n ?? 0,
    sops: sops[0]?.n ?? 0,
    instruments: instruments[0]?.n ?? 0,
    members: members[0]?.n ?? 0,
  };

  const isAdmin = ctx.role === "owner" || ctx.role === "admin";

  const all: GuideStep[] = [
    {
      key: "create_project",
      title: "Create a project",
      description:
        "Projects group everything a study produces — entries, samples and the people working on it.",
      href: `/${orgSlug}/projects`,
      cta: "New project",
      done: c.projects > 0,
    },
    {
      key: "first_entry",
      title: "Write your first notebook entry",
      description:
        "Record a piece of work as you would on paper. Every version is kept, so nothing is lost by editing.",
      href: `/${orgSlug}/eln`,
      cta: "Open the notebook",
      done: c.entries > 0,
    },
    {
      key: "first_signature",
      title: "Finalize and sign an entry",
      description:
        "Signing locks the record and binds your name to a digest of its exact contents. This is the step an assessor cares about.",
      href: `/${orgSlug}/eln`,
      cta: "Finalize an entry",
      done: c.signatures > 0,
    },
    {
      key: "first_sample",
      title: "Register a sample",
      description:
        "Track a specimen through your workflow stages, with data captured at each step.",
      href: `/${orgSlug}/samples`,
      cta: "Add a sample",
      done: c.samples > 0,
    },
    {
      key: "first_sop",
      title: "Add a standard operating procedure",
      description:
        "Hold your SOPs under version control so staff always work from the current revision.",
      href: `/${orgSlug}/sops`,
      cta: "Upload an SOP",
      done: c.sops > 0,
    },
    {
      key: "first_instrument",
      title: "Register an instrument",
      description:
        "Add equipment whose measurements affect your results, then set its calibration interval.",
      href: `/${orgSlug}/inventory/equipment`,
      cta: "Add equipment",
      done: c.instruments > 0,
    },
    {
      key: "invite_colleague",
      title: "Invite a colleague",
      description:
        "Attribution is what makes the audit trail meaningful, so give everyone their own account. There is no per-user charge.",
      href: `/${orgSlug}/settings/members`,
      cta: "Invite someone",
      done: c.members > 1,
      adminOnly: true,
    },
    {
      key: "see_readiness",
      title: "Check your accreditation readiness",
      description:
        "See where you stand against ISO/IEC 17025, Part 11 and six other frameworks, scored from the data you have just entered.",
      href: `/${orgSlug}/accreditation`,
      cta: "View readiness",
      done: false,
      adminOnly: true,
      licensed: true,
    },
  ];

  const steps = all.filter((s) => !s.adminOnly || isAdmin);
  const completed = steps.filter((s) => s.done).length;

  return {
    success: true,
    guide: {
      steps,
      completed,
      total: steps.length,
      dismissed: !!progress?.dismissedAt,
      // The last step is exploratory and never marks itself done, so "finished"
      // means everything that can be completed has been.
      finished: completed >= steps.filter((s) => !s.licensed).length,
    },
  };
}

/** Put the guide away. Stored server-side so it stays away on every device. */
export async function dismissOnboardingGuideAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  await db
    .insert(onboardingProgress)
    .values({
      id: crypto.randomUUID(),
      userId: ctx.userId,
      organizationId: ctx.organizationId,
      completedSteps: [],
      dismissedAt: new Date(),
    })
    .onConflictDoUpdate({
      target: [onboardingProgress.userId, onboardingProgress.organizationId],
      set: { dismissedAt: new Date(), updatedAt: new Date() },
    });

  revalidatePath(`/${orgSlug}`);
  return { success: true };
}

/** Bring the guide back, from the help menu. */
export async function restoreOnboardingGuideAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  await db
    .update(onboardingProgress)
    .set({ dismissedAt: null, updatedAt: new Date() })
    .where(
      and(
        eq(onboardingProgress.userId, ctx.userId),
        eq(onboardingProgress.organizationId, ctx.organizationId),
      ),
    );

  revalidatePath(`/${orgSlug}`);
  return { success: true };
}

