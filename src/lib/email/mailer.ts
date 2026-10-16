/**
 * Email mailer for Archon.
 * Uses nodemailer when SMTP_HOST is configured, otherwise logs to console.
 *
 * Quick setup options (pick one):
 *   1. Gmail App Password:
 *      SMTP_HOST=smtp.gmail.com  SMTP_PORT=587  SMTP_SECURE=false
 *      SMTP_USER=you@gmail.com   SMTP_PASS=<16-char app password>
 *      SMTP_FROM="Archon <you@gmail.com>"
 *
 *   2. Resend (https://resend.com — 3,000 free/month):
 *      SMTP_HOST=smtp.resend.com  SMTP_PORT=465  SMTP_SECURE=true
 *      SMTP_USER=resend           SMTP_PASS=re_xxxxx
 *      SMTP_FROM="Archon <onboarding@resend.dev>"
 *
 *   3. SendGrid:
 *      SMTP_HOST=smtp.sendgrid.net  SMTP_PORT=587  SMTP_SECURE=false
 *      SMTP_USER=apikey             SMTP_PASS=SG.xxxxx
 *      SMTP_FROM="Archon <no-reply@yourdomain.com>"
 *
 * Install: npm install nodemailer @types/nodemailer
 */

import { randomUUID } from "crypto";
import nodemailer, { type Transporter } from "nodemailer";
import { env } from "@/src/lib/env";

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
  /**
   * Where a reply should go, when that is not the sending address.
   *
   * Used for quotation requests: the notification is sent from the deployment's
   * own mailbox, but hitting reply should reach the prospect who asked, not
   * bounce off a noreply address.
   */
  replyTo?: string;
}

/**
 * Escape untrusted values before interpolating them into email HTML.
 * Organisation names, user names and roles are all user-supplied.
 */
export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

let _transporter: Transporter | null | undefined;

function getTransporter(): Transporter | null {
  if (_transporter !== undefined) return _transporter;

  if (!env.SMTP_HOST) {
    _transporter = null;
    return null;
  }

  _transporter = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port: env.SMTP_PORT,
    secure: env.SMTP_SECURE,
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    // Certificate validation stays on unless an operator explicitly opts out
    // for an internal relay. Disabling it by default would expose every
    // invitation and password-reset token to an on-path attacker.
    tls: { rejectUnauthorized: !env.SMTP_ALLOW_SELF_SIGNED },
  });

  return _transporter;
}

export async function sendEmail(opts: SendEmailOptions): Promise<{ ok: boolean; error?: string }> {
  const from = env.SMTP_FROM;
  const transporter = getTransporter();

  if (!transporter) {
    // In production a missing SMTP configuration is a real failure: invitations
    // and password resets silently vanish. Report it rather than pretending.
    if (env.isProduction) {
      console.error(
        `[Archon] Cannot send "${opts.subject}" to ${opts.to}: SMTP is not configured. ` +
          `Set SMTP_HOST, SMTP_USER, SMTP_PASS and SMTP_FROM.`,
      );
      return { ok: false, error: "Email delivery is not configured on this server." };
    }

    console.log(`\n[EMAIL — no SMTP configured, development only] To: ${opts.to}`);
    console.log(`   Subject: ${opts.subject}`);
    console.log(`   ${opts.text?.replace(/\n/g, "\n   ") ?? "(html only)"}\n`);
    return { ok: true };
  }

  // Extract domain from From address for Message-ID
  const fromMatch = from.match(/<(.+)>/) || [null, from];
  const fromDomain = (fromMatch[1] ?? from).split("@")[1] ?? "archon.lab";

  try {
    await transporter.sendMail({
      from,
      to: opts.to,
      ...(opts.replyTo ? { replyTo: opts.replyTo } : {}),
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
      messageId: `<${randomUUID()}@${fromDomain}>`,
      headers: {
        "List-Unsubscribe": `<mailto:${env.SMTP_USER ?? "noreply@" + fromDomain}?subject=unsubscribe>`,
        "X-Mailer": "Archon ELN",
        "X-Priority": "3",
        "Importance": "Normal",
      },
    });
    return { ok: true };
  } catch (err) {
    console.error("Email send error:", err);
    return { ok: false, error: err instanceof Error ? err.message : "Unknown error" };
  }
}

export function invitationEmailHtml(opts: {
  inviterName: string;
  orgName: string;
  role: string;
  inviteUrl: string;
  expiresAt: Date;
  /**
   * Set when the invitation is into one study rather than the laboratory.
   *
   * The distinction belongs in the email because it is the only place the
   * recipient sees before deciding to accept, and the two are very different
   * propositions: joining an institution, or joining one piece of work inside
   * it. Somebody who accepts expecting the first and gets the second will
   * assume the software is broken.
   */
  researchName?: string | null;
}): { html: string; text: string } {
  const inviterName = escapeHtml(opts.inviterName);
  const orgName = escapeHtml(opts.orgName);
  const role = escapeHtml(opts.role);
  const inviteUrl = encodeURI(opts.inviteUrl);
  const { expiresAt, researchName } = opts;
  const expiry = expiresAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  const research = researchName ? escapeHtml(researchName) : null;

  const heading = research ? "You've been invited to a research" : "You've been invited";

  const lede = research
    ? `<strong>${inviterName}</strong> has invited you to work on <strong>${research}</strong>, a research at <strong>${orgName}</strong>, as a <strong>${role}</strong>.`
    : `<strong>${inviterName}</strong> has invited you to join <strong>${orgName}</strong> as a <strong>${role}</strong>.`;

  const scopeNote = research
    ? `<p style="color:#475569;margin:0 0 28px;font-size:14px;line-height:1.6;background:#f1f5f9;border-left:3px solid #cbd5e1;padding:12px 14px;border-radius:0 4px 4px 0;">
                This gives you access to <strong>${research}</strong> only — its notebooks, samples and protocol runs. The rest of ${orgName}'s records stay private to its staff.
              </p>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>You're invited to ${research ?? orgName}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#f8fafc;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:520px;">
          <!-- Header -->
          <tr>
            <td style="background:#080C14;padding:24px;border-radius:8px 8px 0 0;text-align:center;">
              <h1 style="color:#ffffff;margin:0;font-size:22px;font-weight:700;letter-spacing:-0.5px;">Archon</h1>
              <p style="color:#94a3b8;margin:4px 0 0;font-size:13px;">Electronic Lab Notebook</p>
            </td>
          </tr>
          <!-- Body -->
          <tr>
            <td style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;padding:36px 32px;border-radius:0 0 8px 8px;">
              <h2 style="margin:0 0 12px;font-size:20px;color:#0f172a;">${heading}</h2>
              <p style="color:#475569;margin:0 0 28px;font-size:15px;line-height:1.6;">
                ${lede}
              </p>
              ${scopeNote}
              <table cellpadding="0" cellspacing="0" role="presentation">
                <tr>
                  <td style="border-radius:6px;background:#3b82f6;">
                    <a href="${inviteUrl}"
                       style="display:inline-block;padding:13px 32px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:6px;">
                      Accept Invitation
                    </a>
                  </td>
                </tr>
              </table>
              <p style="color:#94a3b8;font-size:12px;margin:28px 0 8px;">
                This invitation expires on <strong>${expiry}</strong>. If you did not expect this, you can safely ignore it.
              </p>
              <p style="color:#94a3b8;font-size:12px;margin:0;">
                Or copy this link:<br>
                <a href="${inviteUrl}" style="color:#3b82f6;word-break:break-all;">${inviteUrl}</a>
              </p>
            </td>
          </tr>
          <!-- Footer -->
          <tr>
            <td style="padding:20px 0 0;text-align:center;">
              <p style="color:#94a3b8;font-size:11px;margin:0;">
                Sent by Archon ELN &bull; This is an automated message, please do not reply.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = (
    researchName
      ? [
          `You've been invited to work on ${researchName}`,
          ``,
          `${opts.inviterName} has invited you to ${researchName}, a research at ${opts.orgName}, as a ${opts.role}.`,
          ``,
          `This gives you access to that research only — its notebooks, samples and`,
          `protocol runs. The rest of ${opts.orgName}'s records stay private to its staff.`,
        ]
      : [
          `You've been invited to join ${opts.orgName}`,
          ``,
          `${opts.inviterName} has invited you as a ${opts.role}.`,
        ]
  )
    .concat([
      ``,
      `Accept here: ${opts.inviteUrl}`,
      ``,
      `This link expires on ${expiry}.`,
      `If you did not expect this email, you can ignore it.`,
    ])
    .join("\n");

  return { html, text };
}

/**
 * Email address verification.
 *
 * The verify URL carries a single-use token, same handling rules as the
 * password reset link: never logged in production, short-lived.
 */
export function verificationEmailHtml(opts: {
  userName: string;
  verifyUrl: string;
  expiresInMinutes?: number;
}): { html: string; text: string } {
  const userName = escapeHtml(opts.userName || "there");
  const verifyUrl = encodeURI(opts.verifyUrl);
  const minutes = opts.expiresInMinutes ?? 60;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Verify your Archon email</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#f8fafc;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:520px;">
          <tr>
            <td style="background:#080C14;padding:24px;border-radius:8px 8px 0 0;text-align:center;">
              <h1 style="color:#ffffff;margin:0;font-size:22px;font-weight:700;letter-spacing:-0.5px;">Archon</h1>
              <p style="color:#94a3b8;margin:4px 0 0;font-size:13px;">Electronic Lab Notebook</p>
            </td>
          </tr>
          <tr>
            <td style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;padding:36px 32px;border-radius:0 0 8px 8px;">
              <h2 style="margin:0 0 12px;font-size:20px;color:#0f172a;">Verify your email address</h2>
              <p style="color:#475569;margin:0 0 28px;font-size:15px;line-height:1.6;">
                Hello ${userName}, confirm this is your email address to finish setting up your Archon account.
              </p>
              <table cellpadding="0" cellspacing="0" role="presentation">
                <tr>
                  <td style="border-radius:6px;background:#3b82f6;">
                    <a href="${verifyUrl}"
                       style="display:inline-block;padding:13px 32px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:6px;">
                      Verify email address
                    </a>
                  </td>
                </tr>
              </table>
              <p style="color:#94a3b8;font-size:12px;margin:28px 0 8px;">
                This link can be used once and expires in ${minutes} minutes.
              </p>
              <p style="color:#94a3b8;font-size:12px;margin:0 0 8px;">
                If you did not create an Archon account, you can ignore this message.
              </p>
              <p style="color:#94a3b8;font-size:12px;margin:0;">
                Or copy this link:<br>
                <a href="${verifyUrl}" style="color:#3b82f6;word-break:break-all;">${verifyUrl}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 0 0;text-align:center;">
              <p style="color:#94a3b8;font-size:11px;margin:0;">
                Sent by Archon ELN &bull; This is an automated message, please do not reply.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Verify your Archon email address`,
    ``,
    `Hello ${opts.userName || "there"}, confirm this is your email address to finish setting up your Archon account.`,
    ``,
    `Open this link to verify: ${opts.verifyUrl}`,
    ``,
    `The link can be used once and expires in ${minutes} minutes.`,
    `If you did not create an Archon account, you can ignore this message.`,
  ].join("\n");

  return { html, text };
}

/**
 * Password reset email.
 *
 * The reset URL carries a single-use token, so this message must never be
 * logged in production and the link must be short-lived.
 */
export function passwordResetEmailHtml(opts: {
  userName: string;
  resetUrl: string;
  expiresInMinutes?: number;
}): { html: string; text: string } {
  const userName = escapeHtml(opts.userName || "there");
  const resetUrl = encodeURI(opts.resetUrl);
  const minutes = opts.expiresInMinutes ?? 60;

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Reset your Archon password</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#f8fafc;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:520px;">
          <tr>
            <td style="background:#080C14;padding:24px;border-radius:8px 8px 0 0;text-align:center;">
              <h1 style="color:#ffffff;margin:0;font-size:22px;font-weight:700;letter-spacing:-0.5px;">Archon</h1>
              <p style="color:#94a3b8;margin:4px 0 0;font-size:13px;">Electronic Lab Notebook</p>
            </td>
          </tr>
          <tr>
            <td style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;padding:36px 32px;border-radius:0 0 8px 8px;">
              <h2 style="margin:0 0 12px;font-size:20px;color:#0f172a;">Reset your password</h2>
              <p style="color:#475569;margin:0 0 28px;font-size:15px;line-height:1.6;">
                Hello ${userName}, we received a request to reset the password on your Archon account.
              </p>
              <table cellpadding="0" cellspacing="0" role="presentation">
                <tr>
                  <td style="border-radius:6px;background:#3b82f6;">
                    <a href="${resetUrl}"
                       style="display:inline-block;padding:13px 32px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:6px;">
                      Choose a new password
                    </a>
                  </td>
                </tr>
              </table>
              <p style="color:#94a3b8;font-size:12px;margin:28px 0 8px;">
                This link can be used once and expires in ${minutes} minutes.
              </p>
              <p style="color:#94a3b8;font-size:12px;margin:0 0 8px;">
                <strong>If you did not request this,</strong> no action is needed &mdash; your password has not changed.
                If you receive these repeatedly, contact your laboratory administrator.
              </p>
              <p style="color:#94a3b8;font-size:12px;margin:0;">
                Or copy this link:<br>
                <a href="${resetUrl}" style="color:#3b82f6;word-break:break-all;">${resetUrl}</a>
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 0 0;text-align:center;">
              <p style="color:#94a3b8;font-size:11px;margin:0;">
                Sent by Archon ELN &bull; This is an automated message, please do not reply.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    `Reset your Archon password`,
    ``,
    `Hello ${opts.userName || "there"}, we received a request to reset your password.`,
    ``,
    `Open this link to choose a new one: ${opts.resetUrl}`,
    ``,
    `The link can be used once and expires in ${minutes} minutes.`,
    `If you did not request this, no action is needed — your password has not changed.`,
  ].join("\n");

  return { html, text };
}

/**
 * Licence renewal reminder.
 *
 * The tone matters here more than in the other templates. This email goes to a
 * laboratory that has already paid us once, about money, and the thing it must
 * not do is imply their records are at risk — because they are not, and saying
 * so would be both untrue and the exact fear that makes people distrust a
 * system of record. Expiry pauses the compliance tooling; the notebook, the
 * audit trail and every signature stay exactly where they are.
 *
 * So the warning is about losing *readiness*, not losing data, and that
 * distinction is stated outright rather than left to be inferred.
 */
export function licenceRenewalEmailHtml(opts: {
  organizationName: string;
  tierLabel: string;
  expiresAt: Date;
  /** Negative once it has already lapsed. */
  daysRemaining: number;
  billingUrl: string;
  reference?: string | null;
  /**
   * Set while the licence has passed its date but capabilities still run.
   *
   * The distinction matters more than any other wording in this template: a
   * laboratory inside its grace period has lost nothing yet and needs a
   * deadline, while one past it has had capabilities stop and needs to know
   * exactly what did and did not change.
   */
  graceEndsAt?: Date | null;
}): { html: string; text: string; subject: string } {
  const orgName = escapeHtml(opts.organizationName);
  const tierLabel = escapeHtml(opts.tierLabel);
  const billingUrl = encodeURI(opts.billingUrl);
  const expiry = opts.expiresAt.toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

  const inGrace = !!opts.graceEndsAt && opts.graceEndsAt.getTime() > Date.now();
  const lapsed = opts.daysRemaining < 0 && !inGrace;
  const days = Math.abs(opts.daysRemaining);
  const graceDays = opts.graceEndsAt
    ? Math.max(0, Math.ceil((opts.graceEndsAt.getTime() - Date.now()) / (24 * 60 * 60 * 1000)))
    : 0;
  const graceDate = opts.graceEndsAt
    ? opts.graceEndsAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
    : "";

  const subject = inGrace
    ? `${orgName}: Archon ${tierLabel} licence expired — ${graceDays} day${graceDays === 1 ? "" : "s"} of grace remaining`
    : lapsed
      ? `${orgName}: your Archon ${tierLabel} licence has expired`
      : `${orgName}: your Archon ${tierLabel} licence expires in ${days} day${days === 1 ? "" : "s"}`;

  const heading = inGrace
    ? "Your licence has expired — still running for now"
    : lapsed
      ? "Your licence has expired"
      : "Time to renew";

  const lede = inGrace
    ? `The <strong>${tierLabel}</strong> licence for <strong>${orgName}</strong> expired on <strong>${expiry}</strong>. Everything is still working: we hold capabilities open for a short grace period, which ends on <strong>${graceDate}</strong> — ${graceDays} day${graceDays === 1 ? "" : "s"} from now.`
    : lapsed
      ? `The <strong>${tierLabel}</strong> licence for <strong>${orgName}</strong> expired on <strong>${expiry}</strong>, and the grace period has now ended. The laboratory is read-only: its records stay readable and exportable, and new work cannot be recorded until a licence is installed.`
      : `The <strong>${tierLabel}</strong> licence for <strong>${orgName}</strong> expires on <strong>${expiry}</strong> — ${days} day${days === 1 ? "" : "s"} from now.`;

  const paused = lapsed ? "are paused" : "will pause";

  const reference = opts.reference
    ? `<p style="color:#94a3b8;font-size:12px;margin:0 0 8px;">Reference: ${escapeHtml(opts.reference)}</p>`
    : "";

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>${subject}</title>
</head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="background:#f8fafc;padding:40px 20px;">
    <tr>
      <td align="center">
        <table width="100%" cellpadding="0" cellspacing="0" role="presentation" style="max-width:520px;">
          <tr>
            <td style="background:#080C14;padding:24px;border-radius:8px 8px 0 0;text-align:center;">
              <h1 style="color:#ffffff;margin:0;font-size:22px;font-weight:700;letter-spacing:-0.5px;">Archon</h1>
              <p style="color:#94a3b8;margin:4px 0 0;font-size:13px;">Electronic Lab Notebook</p>
            </td>
          </tr>
          <tr>
            <td style="background:#ffffff;border:1px solid #e2e8f0;border-top:none;padding:36px 32px;border-radius:0 0 8px 8px;">
              <h2 style="margin:0 0 12px;font-size:20px;color:#0f172a;">${heading}</h2>
              <p style="color:#475569;margin:0 0 20px;font-size:15px;line-height:1.6;">
                ${lede}
              </p>
              <p style="color:#166534;margin:0 0 24px;font-size:14px;line-height:1.6;background:#f0fdf4;border-left:3px solid #22c55e;padding:12px 14px;border-radius:0 4px 4px 0;">
                <strong>Your records are not affected.</strong> Every notebook entry, sample, protocol,
                dataset, audit trail entry and electronic signature stays exactly where it is, fully
                readable and exportable. A licence has never controlled access to your own data and
                never will.
              </p>
              <p style="color:#475569;margin:0 0 28px;font-size:14px;line-height:1.6;">
                What ${paused} are the compliance capabilities — audit trail verification,
                accreditation readiness, assessor evidence packs, quality management and the API.
                Renewing switches them straight back on.
              </p>
              <table cellpadding="0" cellspacing="0" role="presentation">
                <tr>
                  <td style="border-radius:6px;background:#3b82f6;">
                    <a href="${billingUrl}"
                       style="display:inline-block;padding:13px 32px;color:#ffffff;font-size:15px;font-weight:600;text-decoration:none;border-radius:6px;">
                      Renew this licence
                    </a>
                  </td>
                </tr>
              </table>
              ${reference}
              <p style="color:#94a3b8;font-size:12px;margin:20px 0 0;">
                Paying by invoice or purchase order? Reply to this message and we will raise one.
              </p>
            </td>
          </tr>
          <tr>
            <td style="padding:20px 8px;text-align:center;">
              <p style="color:#94a3b8;font-size:11px;margin:0;">
                Sent by Archon ELN &bull; You are receiving this because you administer ${orgName}.
              </p>
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  const text = [
    subject,
    ``,
    inGrace
      ? `The ${tierLabel} licence for ${orgName} expired on ${expiry}. Everything still works until ${graceDate} — ${graceDays} day${graceDays === 1 ? "" : "s"} of grace remaining.`
      : lapsed
        ? `The ${tierLabel} licence for ${orgName} expired on ${expiry} and the grace period has ended. The laboratory is read-only until a licence is installed.`
        : `The ${tierLabel} licence for ${orgName} expires on ${expiry} — ${days} day${days === 1 ? "" : "s"} from now.`,
    ``,
    `YOUR RECORDS ARE NOT AFFECTED. Every notebook entry, sample, protocol, dataset,`,
    `audit entry and signature stays exactly where it is, readable and exportable.`,
    `A licence has never controlled access to your own data.`,
    ``,
    `What ${paused} are recording new work — notebook entries, samples, inventory,`,
    `attendance — and the compliance capabilities: audit trail verification,`,
    `accreditation readiness, evidence packs, quality management and the API.`,
    ``,
    `Renew: ${opts.billingUrl}`,
    ``,
    `Paying by invoice or purchase order? Reply and we will raise one.`,
  ].join("\n");

  return { html, text, subject };
}
