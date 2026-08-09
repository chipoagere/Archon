/**
 * Renewal reminders.
 *
 * A licence has a term and then it stops. Nothing in the product noticed that
 * happening: `expiringSoon` drew a banner on the billing page, which only helps
 * somebody who happens to open the billing page, and nobody opens the billing
 * page. On an annual cycle that is how a renewal is missed — not by refusal,
 * but because the person who would have approved it was never told.
 *
 * This sweep tells them, three times before and once after.
 *
 * Two design points worth keeping:
 *
 *  - **A missed reminder beats a duplicated one.** The milestone is claimed in
 *    the database *before* the email is sent, so two sweeps racing cannot both
 *    send. If the send then fails the claim is released and the next sweep
 *    retries. The failure mode is a reminder that arrives late, not a customer
 *    emailed every thirty minutes.
 *
 *  - **The reminder is about losing readiness, never about losing data.** An
 *    expired licence degrades to Free and every record stays readable. Implying
 *    otherwise to hurry a renewal along would be untrue, and would attack the
 *    exact guarantee the product is sold on.
 */

import { randomUUID } from "crypto";
import { and, eq, isNull, lte } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { licence, licenceReminder, member, organization, user } from "@/src/lib/db/schema";
import { env } from "@/src/lib/env";
import { sendEmail, licenceRenewalEmailHtml } from "@/src/lib/email/mailer";
import { TIER_LABELS, normaliseTier } from "./types";

/**
 * When to remind, in days before expiry.
 *
 * Sixty is the one that matters for institutional buyers: a purchase order can
 * take two months to clear a finance office, so a thirty-day warning is already
 * too late for the customers paying the most.
 */
export const REMINDER_MILESTONES = [
  { key: "T_60", days: 60 },
  { key: "T_30", days: 30 },
  { key: "T_7", days: 7 },
] as const;

/** Sent once after the licence has actually lapsed. */
const EXPIRED_MILESTONE = "EXPIRED";

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from now until `date`. Negative once it is past. */
function daysUntil(date: Date): number {
  return Math.floor((date.getTime() - Date.now()) / DAY_MS);
}

/**
 * Which reminder a licence is due, if any.
 *
 * Returns the *closest* unpassed milestone rather than every one it qualifies
 * for, so a licence first seen at 45 days out gets the 30-day reminder when it
 * reaches 30 — not an immediate 60-day one for a deadline that has already gone
 * by. A reminder that arrives describing the wrong horizon reads as a system
 * that is not paying attention.
 */
export function dueMilestone(expiresAt: Date): string | null {
  const remaining = daysUntil(expiresAt);
  if (remaining < 0) return EXPIRED_MILESTONE;

  // Ascending by days, so the *tightest* milestone still ahead of the licence
  // wins. Walking the list in its declared (descending) order would match 60
  // first and hand a licence 29 days out a "60 days remaining" email.
  const ascending = [...REMINDER_MILESTONES].sort((a, b) => a.days - b.days);

  for (const milestone of ascending) {
    if (remaining <= milestone.days) return milestone.key;
  }
  return null;
}

/** Owners and administrators of an organization — who can actually act on this. */
async function billingContacts(
  organizationId: string,
): Promise<Array<{ email: string; name: string }>> {
  const rows = await db
    .select({ email: user.email, name: user.name, role: member.role })
    .from(member)
    .innerJoin(user, eq(member.userId, user.id))
    .where(eq(member.organizationId, organizationId));

  return rows
    .filter((row) => row.role === "owner" || row.role === "admin")
    .map((row) => ({ email: row.email, name: row.name }));
}

export interface RenewalSweepOutcome {
  considered: number;
  reminded: number;
  skippedAlreadySent: number;
  failed: number;
}

/**
 * Send any renewal reminders that have fallen due.
 *
 * Safe to run as often as you like — the milestone claim makes repeats
 * impossible — so it rides the existing compliance schedule rather than needing
 * a cron of its own.
 */
export async function sweepRenewals(): Promise<RenewalSweepOutcome> {
  const outcome: RenewalSweepOutcome = {
    considered: 0,
    reminded: 0,
    skippedAlreadySent: 0,
    failed: 0,
  };

  // Only licences that could possibly be due. The furthest milestone bounds the
  // query, so a licence with a year to run is never loaded.
  // Widest milestone bounds the query, computed rather than assumed from the
  // array's order — reordering the list must not silently narrow the sweep.
  const furthestDays = Math.max(...REMINDER_MILESTONES.map((m) => m.days));
  const horizon = new Date(Date.now() + furthestDays * DAY_MS);

  const rows = await db
    .select({
      id: licence.id,
      organizationId: licence.organizationId,
      tier: licence.tier,
      expiresAt: licence.expiresAt,
      reference: licence.reference,
      organizationName: organization.name,
      organizationSlug: organization.slug,
    })
    .from(licence)
    .innerJoin(organization, eq(licence.organizationId, organization.id))
    .where(and(isNull(licence.revokedAt), lte(licence.expiresAt, horizon)));

  for (const row of rows) {
    outcome.considered++;

    const milestone = dueMilestone(row.expiresAt);
    if (!milestone) continue;

    // Claim it first. `onConflictDoNothing` returns nothing when another sweep
    // — or an earlier run — already took this milestone, which is the whole
    // duplicate-suppression mechanism.
    const [claim] = await db
      .insert(licenceReminder)
      .values({
        id: randomUUID(),
        licenceId: row.id,
        organizationId: row.organizationId,
        milestone,
        sentTo: [],
      })
      .onConflictDoNothing({
        target: [licenceReminder.licenceId, licenceReminder.milestone],
      })
      .returning();

    if (!claim) {
      outcome.skippedAlreadySent++;
      continue;
    }

    try {
      const contacts = await billingContacts(row.organizationId);
      if (contacts.length === 0) {
        // Nobody to tell. Keep the claim so this is not retried every sweep
        // forever; the vendor-side renewals list still surfaces the licence.
        console.warn(
          `[Archon] Licence ${row.id} is due a ${milestone} reminder but ${row.organizationName} has no owner or admin to send it to.`,
        );
        continue;
      }

      const tier = normaliseTier(row.tier) ?? "free";
      const { html, text, subject } = licenceRenewalEmailHtml({
        organizationName: row.organizationName,
        tierLabel: TIER_LABELS[tier],
        expiresAt: row.expiresAt,
        daysRemaining: daysUntil(row.expiresAt),
        billingUrl: `${env.APP_URL}/${row.organizationSlug}/settings/billing`,
        reference: row.reference,
      });

      const result = await sendEmail({
        to: contacts.map((contact) => contact.email).join(", "),
        subject,
        html,
        text,
      });

      if (!result.ok) throw new Error(result.error ?? "send failed");

      await db
        .update(licenceReminder)
        .set({ sentTo: contacts.map((contact) => contact.email) })
        .where(eq(licenceReminder.id, claim.id));

      outcome.reminded++;
    } catch (error) {
      // Release the claim so the next sweep tries again. Leaving it in place
      // would silently convert a transient SMTP fault into a renewal nobody was
      // ever told about.
      await db.delete(licenceReminder).where(eq(licenceReminder.id, claim.id));
      outcome.failed++;
      console.error(
        `[Archon] Renewal reminder for ${row.organizationName} (${milestone}) failed:`,
        error instanceof Error ? error.message : error,
      );
    }
  }

  return outcome;
}

export interface UpcomingRenewal {
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  tier: string;
  tierLabel: string;
  expiresAt: Date;
  daysRemaining: number;
  reference: string | null;
  expired: boolean;
  remindersSent: string[];
}

/**
 * Licences approaching expiry, soonest first — the vendor's renewals list.
 *
 * This is the commercially important half. A customer reminder prompts them to
 * ask; this is what tells us to send the invoice, and an institutional renewal
 * is far more likely to happen because we raised it than because they
 * remembered.
 */
export async function getUpcomingRenewals(withinDays = 90): Promise<UpcomingRenewal[]> {
  const horizon = new Date(Date.now() + withinDays * DAY_MS);

  const rows = await db
    .select({
      id: licence.id,
      organizationId: licence.organizationId,
      tier: licence.tier,
      expiresAt: licence.expiresAt,
      reference: licence.reference,
      organizationName: organization.name,
      organizationSlug: organization.slug,
    })
    .from(licence)
    .innerJoin(organization, eq(licence.organizationId, organization.id))
    .where(and(isNull(licence.revokedAt), lte(licence.expiresAt, horizon)))
    .orderBy(licence.expiresAt);

  if (rows.length === 0) return [];

  const reminders = await db.select().from(licenceReminder);
  const byLicence = new Map<string, string[]>();
  for (const reminder of reminders) {
    const list = byLicence.get(reminder.licenceId) ?? [];
    list.push(reminder.milestone);
    byLicence.set(reminder.licenceId, list);
  }

  return rows.map((row) => {
    const tier = normaliseTier(row.tier) ?? "free";
    const remaining = daysUntil(row.expiresAt);
    return {
      organizationId: row.organizationId,
      organizationName: row.organizationName,
      organizationSlug: row.organizationSlug,
      tier,
      tierLabel: TIER_LABELS[tier],
      expiresAt: row.expiresAt,
      daysRemaining: remaining,
      reference: row.reference,
      expired: remaining < 0,
      remindersSent: byLicence.get(row.id) ?? [],
    };
  });
}
