import { betterAuth } from "better-auth";
import { organization } from "better-auth/plugins";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { toNextJsHandler } from "better-auth/next-js";
import * as schema from "../db/schema";
import { db } from "../db";
import { env } from "../env";
import { sendEmail, passwordResetEmailHtml } from "../email/mailer";

export const auth = betterAuth({
  database: drizzleAdapter(db, {
    provider: "pg",
    schema,
  }),

  // Validated at import time by src/lib/env.ts — there is deliberately no
  // fallback value here. A deployment without a real secret must not boot.
  secret: env.BETTER_AUTH_SECRET,
  baseURL: env.BETTER_AUTH_URL,
  trustedOrigins: [env.APP_URL, env.BETTER_AUTH_URL].filter(Boolean),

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

  socialProviders: {
    ...(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? { google: { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET } }
      : {}),
    ...(env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET
      ? { github: { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET } }
      : {}),
  },

  plugins: [organization()],

  session: {
    expiresIn: 60 * 60 * 24 * 7, // 7 days
    updateAge: 60 * 60 * 24, // refresh once per day
    cookieCache: {
      enabled: true,
      maxAge: 5 * 60,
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
