/**
 * Email mailer for Archon.
 * Uses nodemailer when SMTP_HOST is configured, otherwise logs to console.
 * To enable email: install nodemailer (`npm install nodemailer @types/nodemailer`)
 * and set SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS, SMTP_FROM in .env
 */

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
    // nodemailer is an optional peer dep: npm install nodemailer @types/nodemailer
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const nodemailer = require("nodemailer");
    return nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port: parseInt(process.env.SMTP_PORT || "587"),
      secure: process.env.SMTP_SECURE === "true",
      auth: process.env.SMTP_USER
        ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
        : undefined,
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
    console.log(`   Preview: ${opts.text?.slice(0, 120) ?? "(html only)"}\n`);
    return { ok: true };
  }

  try {
    await transporter.sendMail({ from, to: opts.to, subject: opts.subject, html: opts.html, text: opts.text });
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

  const html = `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"><title>You're invited to ${orgName}</title></head>
<body style="font-family:sans-serif;max-width:520px;margin:40px auto;padding:0 20px;color:#0f172a;">
  <div style="background:#080C14;padding:24px;border-radius:8px 8px 0 0;text-align:center;">
    <h1 style="color:#fff;margin:0;font-size:22px;">Archon</h1>
    <p style="color:#94a3b8;margin:4px 0 0;">Electronic Lab Notebook</p>
  </div>
  <div style="border:1px solid #e2e8f0;border-top:none;padding:32px;border-radius:0 0 8px 8px;">
    <h2 style="margin:0 0 8px;">You've been invited</h2>
    <p style="color:#475569;margin:0 0 24px;">
      <strong>${inviterName}</strong> has invited you to join <strong>${orgName}</strong> as a <strong>${role}</strong>.
    </p>
    <a href="${inviteUrl}"
       style="display:inline-block;background:#3b82f6;color:#fff;padding:12px 28px;border-radius:6px;text-decoration:none;font-weight:600;">
      Accept Invitation
    </a>
    <p style="color:#94a3b8;font-size:12px;margin:24px 0 0;">
      This invitation expires on ${expiry}. If you did not expect this email, you can ignore it.
    </p>
    <p style="color:#94a3b8;font-size:12px;margin:8px 0 0;">
      Or copy this link: <a href="${inviteUrl}" style="color:#3b82f6;">${inviteUrl}</a>
    </p>
  </div>
</body>
</html>`;

  const text = `You've been invited to join ${orgName} as a ${role} by ${inviterName}.\n\nAccept here: ${inviteUrl}\n\nExpires: ${expiry}`;

  return { html, text };
}
