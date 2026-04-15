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

interface SendEmailOptions {
  to: string;
  subject: string;
  html: string;
  text?: string;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function getTransporter(): Promise<any | null> {
  if (!process.env.SMTP_HOST) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nodemailer = require("nodemailer");
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || "587"),
      secure: process.env.SMTP_SECURE === "true",
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
      tls: { rejectUnauthorized: false },
    });
  } catch {
    return null;
  }
}

export async function sendEmail(opts: SendEmailOptions): Promise<{ ok: boolean; error?: string }> {
  const from = process.env.SMTP_FROM || `Archon <noreply@archon.lab>`;
  const transporter = await getTransporter();

  if (!transporter) {
    console.log(`\n📧 [EMAIL - No SMTP configured] To: ${opts.to}`);
    console.log(`   Subject: ${opts.subject}`);
    console.log(`   Preview: ${opts.text?.slice(0, 200) ?? "(html only)"}\n`);
    return { ok: true };
  }

  // Extract domain from From address for Message-ID
  const fromMatch = from.match(/<(.+)>/) || [null, from];
  const fromDomain = (fromMatch[1] ?? from).split("@")[1] ?? "archon.lab";

  try {
    await transporter.sendMail({
      from,
      to: opts.to,
      subject: opts.subject,
      html: opts.html,
      text: opts.text,
      messageId: `<${randomUUID()}@${fromDomain}>`,
      headers: {
        "List-Unsubscribe": `<mailto:${process.env.SMTP_USER ?? "noreply@" + fromDomain}?subject=unsubscribe>`,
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
}): { html: string; text: string } {
  const { inviterName, orgName, role, inviteUrl, expiresAt } = opts;
  const expiry = expiresAt.toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta http-equiv="X-UA-Compatible" content="IE=edge">
  <title>You're invited to ${orgName}</title>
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
              <h2 style="margin:0 0 12px;font-size:20px;color:#0f172a;">You've been invited</h2>
              <p style="color:#475569;margin:0 0 28px;font-size:15px;line-height:1.6;">
                <strong>${inviterName}</strong> has invited you to join <strong>${orgName}</strong> as a <strong>${role}</strong>.
              </p>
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

  const text = [
    `You've been invited to join ${orgName}`,
    ``,
    `${inviterName} has invited you as a ${role}.`,
    ``,
    `Accept here: ${inviteUrl}`,
    ``,
    `This link expires on ${expiry}.`,
    `If you did not expect this email, you can ignore it.`,
  ].join("\n");

  return { html, text };
}
