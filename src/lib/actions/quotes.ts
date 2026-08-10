"use server";

import { randomUUID } from "crypto";
import { headers } from "next/headers";
import { desc, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { quoteRequest } from "@/src/lib/db/schema";
import { env } from "@/src/lib/env";
import { getOrgContext } from "@/src/lib/auth/access";
import { tryPlatformAdmin } from "@/src/lib/auth/platform";
import { checkRateLimit } from "@/src/lib/security/rate-limit";
import { sendEmail, escapeHtml } from "@/src/lib/email/mailer";
import { COMPANY } from "@/src/lib/legal/company";
import { getPlan, type PlanId } from "@/src/lib/licence/plans";

/**
 * Quotation requests.
 *
 * Every paid plan is sold by quotation, so this is the whole top of the funnel.
 * Two properties matter more than anything else here:
 *
 *  1. **The request is persisted before anything is notified**, and a failed
 *     notification never fails the request. Email on this deployment may not be
 *     configured at all; a lead must not be lost because of that. The database
 *     row is the record, the email is a convenience.
 *
 *  2. **It is deliberately unauthenticated.** A prospective customer has no
 *     account — requiring one to ask for a price would be the end of the
 *     conversation. That makes it the only public write endpoint in the
 *     application, so it carries its own defences rather than borrowing the
 *     authorization chokepoint everything else uses.
 */

const MAX = { name: 120, email: 200, lab: 200, country: 80, message: 4000 } as const;

function clean(value: unknown, limit: number): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : "";
}

/** Deliberately permissive — rejecting unusual but valid addresses loses leads. */
function looksLikeEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export interface QuoteRequestInput {
  plan: PlanId;
  contactName: string;
  email: string;
  laboratory: string;
  country?: string;
  message?: string;
  /** Set from the billing page, where the laboratory is already known. */
  orgSlug?: string;
  /**
   * Anti-spam honeypot. A real person never sees this field, so anything in it
   * came from a bot filling every input on the page. Accepted silently rather
   * than rejected — telling a scraper which rule it tripped just teaches it.
   */
  website?: string;
}

export async function submitQuoteRequestAction(input: QuoteRequestInput) {
  // Metered per client. This is a public write endpoint, so it is the one place
  // in the application where an unauthenticated caller can create rows.
  const headerList = await headers();
  const client =
    headerList.get("x-forwarded-for")?.split(",")[0]?.trim() || headerList.get("x-real-ip") || "unknown";

  const limit = await checkRateLimit(`quote:${client}`, { limit: 5, windowMs: 60 * 60_000 });
  if (!limit.allowed) {
    return {
      error: `Too many requests from this connection. Try again in ${Math.ceil(limit.retryAfterSeconds / 60)} minutes, or email ${COMPANY.email.sales.value ?? "us"} directly.`,
    };
  }

  // Honeypot. Report success so a bot has nothing to learn from the response.
  if (clean(input.website, 200)) {
    return { success: true as const };
  }

  const contactName = clean(input.contactName, MAX.name);
  const email = clean(input.email, MAX.email).toLowerCase();
  const laboratory = clean(input.laboratory, MAX.lab);
  const country = clean(input.country, MAX.country);
  const message = clean(input.message, MAX.message);

  if (!contactName) return { error: "Tell us your name so we know who to reply to." };
  if (!email) return { error: "An email address is required — it is where the quotation goes." };
  if (!looksLikeEmail(email)) return { error: "That email address does not look right." };
  if (!laboratory) return { error: "Tell us which laboratory or institution this is for." };

  let plan;
  try {
    plan = getPlan(input.plan);
  } catch {
    return { error: "Unknown plan." };
  }

  // Only trusted when the caller is genuinely a member — never taken on the
  // client's word, since this endpoint is open to anyone.
  let organizationId: string | null = null;
  if (input.orgSlug) {
    const ctx = await getOrgContext(input.orgSlug);
    organizationId = ctx?.organizationId ?? null;
  }

  const id = randomUUID();

  await db.insert(quoteRequest).values({
    id,
    plan: plan.id,
    contactName,
    email,
    laboratory,
    country: country || null,
    message: message || null,
    organizationId,
    status: "new",
  });

  // Notification is best-effort by design. The row above is the record; if this
  // fails the lead is still on the deployment console at /admin.
  const notified = await notifySales({
    id,
    planName: plan.name,
    price: plan.price,
    contactName,
    email,
    laboratory,
    country,
    message,
    organizationId,
  });

  if (notified) {
    await db.update(quoteRequest).set({ notified: true }).where(eq(quoteRequest.id, id));
  }

  return { success: true as const };
}

async function notifySales(q: {
  id: string;
  planName: string;
  price: string;
  contactName: string;
  email: string;
  laboratory: string;
  country: string;
  message: string;
  organizationId: string | null;
}): Promise<boolean> {
  const to = COMPANY.email.sales.value;
  if (!to) return false;

  const rows: Array<[string, string]> = [
    ["Plan", `${q.planName} — ${q.price}`],
    ["Laboratory", q.laboratory],
    ["Contact", `${q.contactName} <${q.email}>`],
    ...(q.country ? ([["Country", q.country]] as Array<[string, string]>) : []),
    // The identifier a licence must be bound to. Its presence here is what
    // lets a key be issued without a round trip asking for it.
    ...(q.organizationId
      ? ([["Organization ID", q.organizationId]] as Array<[string, string]>)
      : ([["Deployment", "No account yet — public pricing page"]] as Array<[string, string]>)),
  ];

  const text = [
    `New quotation request — ${q.planName}`,
    ``,
    ...rows.map(([k, v]) => `${k}: ${v}`),
    ``,
    q.message ? `Message:\n${q.message}` : "(no message)",
    ``,
    `Reply directly to ${q.email}.`,
  ].join("\n");

  const html = `<div style="font-family:-apple-system,Segoe UI,Roboto,sans-serif;max-width:560px">
  <h2 style="margin:0 0 4px;font-size:18px">New quotation request</h2>
  <p style="margin:0 0 18px;color:#64748b;font-size:14px">${escapeHtml(q.planName)} &middot; ${escapeHtml(q.price)}</p>
  <table style="border-collapse:collapse;font-size:14px;width:100%">
    ${rows
      .map(
        ([k, v]) =>
          `<tr><td style="padding:6px 12px 6px 0;color:#64748b;white-space:nowrap;vertical-align:top">${escapeHtml(k)}</td><td style="padding:6px 0"><b>${escapeHtml(v)}</b></td></tr>`,
      )
      .join("")}
  </table>
  ${q.message ? `<p style="margin:18px 0 0;font-size:14px;white-space:pre-wrap;border-left:3px solid #e2e8f0;padding-left:12px;color:#334155">${escapeHtml(q.message)}</p>` : ""}
  <p style="margin:22px 0 0;font-size:13px;color:#64748b">Reply directly to <a href="mailto:${escapeHtml(q.email)}">${escapeHtml(q.email)}</a>.</p>
</div>`;

  try {
    const result = await sendEmail({
      to,
      subject: `Quotation request — ${q.laboratory} (${q.planName})`,
      html,
      text,
      replyTo: q.email,
    });
    if (!result.ok) {
      console.error(`[Archon] Quote ${q.id} saved but not emailed: ${result.error}`);
    }
    return result.ok;
  } catch (error) {
    console.error(`[Archon] Quote ${q.id} saved but notification threw:`, error);
    return false;
  }
}

/** The pipeline, for the deployment console. Platform administrators only. */
export async function listQuoteRequestsAction() {
  const admin = await tryPlatformAdmin();
  if (!admin.ok) return { error: admin.error };

  const rows = await db
    .select()
    .from(quoteRequest)
    .orderBy(desc(quoteRequest.createdAt))
    .limit(200);

  return { success: true as const, requests: rows };
}

/** Move a request along the pipeline, or attach a note. */
export async function updateQuoteRequestAction(
  id: string,
  patch: { status?: string; note?: string },
) {
  const admin = await tryPlatformAdmin();
  if (!admin.ok) return { error: admin.error };

  const allowed = ["new", "contacted", "quoted", "won", "lost"];
  if (patch.status && !allowed.includes(patch.status)) {
    return { error: "Unknown status." };
  }

  await db
    .update(quoteRequest)
    .set({
      ...(patch.status ? { status: patch.status } : {}),
      ...(patch.note !== undefined ? { note: clean(patch.note, 2000) || null } : {}),
    })
    .where(eq(quoteRequest.id, id));

  return { success: true as const };
}

/** Whether notification email can work at all — surfaced in the console. */
export async function quoteNotificationsConfiguredAction(): Promise<boolean> {
  const admin = await tryPlatformAdmin();
  if (!admin.ok) return false;
  return !!env.SMTP_HOST && !!COMPANY.email.sales.value;
}
