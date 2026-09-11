import { betterAuth } from "better-auth";
import { organization } from "better-auth/plugins";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { toNextJsHandler } from "better-auth/next-js";
import * as schema from "../db/schema";
import { db } from "../db";
import { env } from "../env";
import { sendEmail, passwordResetEmailHtml, verificationEmailHtml } from "../email/mailer";

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),

  // Validated at import time by src/lib/env.ts — there is deliberately no
  // fallback value here. A deployment without a real secret must not boot.
  secret: env.BETTER_AUTH_SECRET,
  // Left undefined on Vercel so the origin follows the request — see the origin
  // resolution note in src/lib/env.ts.
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: env.TRUSTED_ORIGINS,

  emailAndPassword: {
    enabled: true,
    minPasswordLength: 12,
    maxPasswordLength: 128,
    requireEmailVerification: false,
    resetPasswordTokenExpiresIn: 60 * 60, // 1 hour

    sendResetPassword: async ({ user, url }) => {
      const { html, text } = passwordResetEmailHtml({
        userName: user.name,
        resetUrl: url,
        expiresInMinutes: 60,
      });

      const result = await sendEmail({
        to: user.email,
        subject: "Reset your Archon password",
        html,
        text,
      });

      if (!result.ok) {
        // Surface the failure so the user is not left waiting for an email that
        // will never arrive. The token itself is never logged.
        throw new Error(
          "Could not send the password reset email. Contact your administrator.",
        );
      }
    },
  },

  /**
   * Email address confirmation.
   *
   * `requireEmailVerification` on `emailAndPassword` stays false: flipping it
   * would immediately block sign-in for every account created before this was
   * wired up, with no warning. Turn it on once existing users have had a
   * chance to verify.
   */
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    expiresIn: 60 * 60, // 1 hour

    sendVerificationEmail: async ({ user, url }) => {
      const { html, text } = verificationEmailHtml({
        userName: user.name,
        verifyUrl: url,
        expiresInMinutes: 60,
      });

      const result = await sendEmail({
        to: user.email,
        subject: "Verify your Archon email",
        html,
        text,
      });

      if (!result.ok) {
        throw new Error(
          "Could not send the verification email. Contact your administrator.",
        );
      }
    },
  },

  // No social providers. Archon deployments authenticate against the lab's own
  // credential store — an external identity provider is a data-sovereignty and
  // audit-trail dependency regulated labs cannot accept.

  plugins: [organization()],

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh once per day
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
    },
  },

  /**
   * Brute-force protection on the credential endpoints.
   *
   * Better-Auth only enables its limiter in production by default, which means
   * the behaviour an operator tests in staging is not the behaviour they ship.
   * Enabling it explicitly makes the policy the same everywhere and puts the
   * numbers somewhere a reviewer can read them.
   *
   * Sign-in and the password-reset trigger get tighter budgets than the general
   * limit: they are the two endpoints where an attacker gets something for
   * guessing, and where an unthrottled endpoint also becomes a way to send mail
   * to a third party on our behalf.
   */
  rateLimit: {
    enabled: true,
    window: 60,
    max: 60,
    customRules: {
      "/sign-in/email": { window: 60, max: 5 },
      "/sign-up/email": { window: 300, max: 5 },
      "/forget-password": { window: 300, max: 3 },
      "/reset-password": { window: 300, max: 5 },
      "/send-verification-email": { window: 300, max: 3 },
    },
  },

  advanced: {
    useSecureCookies: env.isProduction,
    defaultCookieAttributes: {
      sameSite: "lax",
      httpOnly: true,
    },
  },
});

export const { POST, GET } = toNextJsHandler(auth);
