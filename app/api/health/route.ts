import { NextRequest, NextResponse } from "next/server";

/**
 * Deployment health probe.
 *
 * This endpoint exists to answer one question quickly: when the application
 * serves pages but authentication fails, which layer is actually broken?
 *
 * It deliberately imports nothing at module scope beyond Next itself. The
 * modules most likely to be at fault — `src/lib/env`, the database client, the
 * auth instance — throw at *import* time when misconfigured, which is precisely
 * the failure we are trying to observe. Importing them here would make this
 * route 500 alongside everything else and report nothing. Each is therefore
 * probed inside a try/catch via dynamic import.
 *
 * It is unauthenticated by necessity: it has to work when sign-in does not.
 * It therefore reports only booleans, hostnames that are already public, and
 * sanitised error codes — never a secret, a connection string or a raw driver
 * message.
 */

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Tables Better-Auth cannot function without. */
const REQUIRED_AUTH_TABLES = [
  "user",
  "session",
  "account",
  "verification",
  "organization",
  "member",
] as const;

/**
 * Driver errors routinely embed the host, user and occasionally the password
 * from the connection string. Report the class of failure, never the text.
 */
function sanitiseError(error: unknown): string {
  const code = (error as { code?: string } | null)?.code;
  if (typeof code === "string" && /^[A-Z0-9_]{1,32}$/.test(code)) return code;
  if (error instanceof Error && error.name === "EnvError") return "EnvError";
  return "unknown_error";
}

type Probe = { ok: boolean; detail: string };

async function probeEnv(): Promise<Probe> {
  try {
    await import("@/src/lib/env");
    return { ok: true, detail: "Environment validation passed." };
  } catch (error) {
    return {
      ok: false,
      detail:
        sanitiseError(error) === "EnvError"
          ? "Environment validation failed — a required variable is missing or invalid. See the build/runtime logs for which one."
          : "Environment module failed to load.",
    };
  }
}

async function probeDatabase(): Promise<{
  connection: Probe;
  schema: Probe;
  missingTables: string[];
}> {
  let db: typeof import("@/src/lib/db").db;

  try {
    ({ db } = await import("@/src/lib/db"));
  } catch (error) {
    const detail = `Database client failed to initialise (${sanitiseError(error)}).`;
    return {
      connection: { ok: false, detail },
      schema: { ok: false, detail: "Not checked — no database client." },
      missingTables: [],
    };
  }

  const { sql } = await import("drizzle-orm");

  try {
    await db.execute(sql`select 1`);
  } catch (error) {
    const code = sanitiseError(error);
    return {
      connection: {
        ok: false,
        detail:
          `Could not reach the database (${code}). ` +
          "Check that DATABASE_URL is set in this environment and that the host " +
          "accepts connections from outside its own network.",
      },
      schema: { ok: false, detail: "Not checked — no connection." },
      missingTables: [],
    };
  }

  try {
    const result = await db.execute<{ table_name: string }>(sql`
      select table_name from information_schema.tables
      where table_schema = 'public'
    `);

    const present = new Set(result.rows.map((row) => row.table_name));
    const missing = REQUIRED_AUTH_TABLES.filter((table) => !present.has(table));

    return {
      connection: { ok: true, detail: "Connected." },
      schema: {
        ok: missing.length === 0,
        detail:
          missing.length === 0
            ? `Schema present (${present.size} tables).`
            : `Migrations have not been applied — ${missing.length} required table(s) missing. ` +
              "Sign-in and sign-up cannot work until they are.",
      },
      missingTables: missing,
    };
  } catch (error) {
    return {
      connection: { ok: true, detail: "Connected." },
      schema: { ok: false, detail: `Schema check failed (${sanitiseError(error)}).` },
      missingTables: [],
    };
  }
}

async function probeAuth(requestOrigin: string): Promise<Probe & { trustedOrigins: string[] }> {
  try {
    const { env } = await import("@/src/lib/env");
    const trusted = [...env.TRUSTED_ORIGINS];
    const originTrusted = trusted.includes(requestOrigin);

    return {
      ok: originTrusted,
      trustedOrigins: trusted,
      detail: originTrusted
        ? "This origin is trusted — credential posts from it will be accepted."
        : `This request arrived from ${requestOrigin}, which is not in the trusted list. ` +
          "Better-Auth will reject sign-in from here. Set BETTER_AUTH_URL (or " +
          "NEXT_PUBLIC_APP_URL) to this origin, or deploy on a host the platform reports.",
    };
  } catch {
    return {
      ok: false,
      trustedOrigins: [],
      detail: "Could not resolve auth configuration — the environment module failed to load.",
    };
  }
}

export async function GET(request: NextRequest) {
  // Behind Vercel's proxy the request URL is the internal one; the forwarded
  // headers carry the host the browser actually used, which is what Better-Auth
  // compares against.
  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") ?? "https";
  const requestOrigin = forwardedHost
    ? `${forwardedProto}://${forwardedHost}`
    : new URL(request.url).origin;

  const [envProbe, database, authProbe] = await Promise.all([
    probeEnv(),
    probeDatabase(),
    probeAuth(requestOrigin),
  ]);

  const checks = {
    environment: envProbe,
    database: database.connection,
    schema: database.schema,
    origin: { ok: authProbe.ok, detail: authProbe.detail },
  };

  const healthy = Object.values(checks).every((check) => check.ok);

  return NextResponse.json(
    {
      healthy,
      // Presence only. Never the values.
      configured: {
        DATABASE_URL: !!process.env.DATABASE_URL,
        BETTER_AUTH_SECRET: !!process.env.BETTER_AUTH_SECRET,
        BETTER_AUTH_URL: !!process.env.BETTER_AUTH_URL,
        NEXT_PUBLIC_APP_URL: !!process.env.NEXT_PUBLIC_APP_URL,
        ENCRYPTION_KEY: !!process.env.ENCRYPTION_KEY,
        SMTP_HOST: !!process.env.SMTP_HOST,
      },
      platform: {
        vercel: !!process.env.VERCEL,
        vercelEnv: process.env.VERCEL_ENV ?? null,
        nodeEnv: process.env.NODE_ENV,
      },
      requestOrigin,
      trustedOrigins: authProbe.trustedOrigins,
      missingTables: database.missingTables,
      checks,
    },
    {
      status: healthy ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
