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
 * Columns those tables must have.
 *
 * Table-level checking is not enough, and the gap is not theoretical: a
 * database migrated to an older revision has every table present and still
 * fails every sign-in. Drizzle builds `INSERT ... RETURNING` from the columns
 * declared in schema.ts, so one column that exists in the schema but not in the
 * database turns each auth write into `column ... does not exist` — a 500 with
 * nothing wrong at any layer this probe was previously looking at.
 */
const REQUIRED_AUTH_COLUMNS: Record<string, readonly string[]> = {
  user: ["id", "name", "email", "email_verified", "image", "platform_role", "created_at", "updated_at"],
  session: ["id", "expires_at", "token", "user_id", "active_organization_id", "created_at", "updated_at"],
  account: ["id", "account_id", "provider_id", "user_id", "password", "created_at", "updated_at"],
  verification: ["id", "identifier", "value", "expires_at", "created_at", "updated_at"],
};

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
  missingColumns: string[];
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
      missingColumns: [],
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
      missingColumns: [],
    };
  }

  try {
    const result = await db.execute<{ table_name: string }>(sql`
      select table_name from information_schema.tables
      where table_schema = 'public'
    `);

    const present = new Set(result.rows.map((row) => row.table_name));
    const missing = REQUIRED_AUTH_TABLES.filter((table) => !present.has(table));

    if (missing.length > 0) {
      return {
        connection: { ok: true, detail: "Connected." },
        schema: {
          ok: false,
          detail:
            `Migrations have not been applied — ${missing.length} required table(s) missing. ` +
            "Sign-in and sign-up cannot work until they are.",
        },
        missingTables: missing,
        missingColumns: [],
      };
    }

    const columnRows = await db.execute<{ table_name: string; column_name: string }>(sql`
      select table_name, column_name from information_schema.columns
      where table_schema = 'public'
    `);

    const byTable = new Map<string, Set<string>>();
    for (const row of columnRows.rows) {
      const set = byTable.get(row.table_name) ?? new Set<string>();
      set.add(row.column_name);
      byTable.set(row.table_name, set);
    }

    const missingColumns: string[] = [];
    for (const [table, columns] of Object.entries(REQUIRED_AUTH_COLUMNS)) {
      const actual = byTable.get(table) ?? new Set<string>();
      for (const column of columns) {
        if (!actual.has(column)) missingColumns.push(`${table}.${column}`);
      }
    }

    return {
      connection: { ok: true, detail: "Connected." },
      schema: {
        ok: missingColumns.length === 0,
        detail:
          missingColumns.length === 0
            ? `Schema present and current (${present.size} tables).`
            : `The database is behind the application's schema — ${missingColumns.length} ` +
              "column(s) missing from the auth tables. Every auth write will fail with " +
              '"column does not exist" until the outstanding migrations are applied.',
      },
      missingTables: [],
      missingColumns,
    };
  } catch (error) {
    return {
      connection: { ok: true, detail: "Connected." },
      schema: { ok: false, detail: `Schema check failed (${sanitiseError(error)}).` },
      missingTables: [],
      missingColumns: [],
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

/**
 * Can this deployment actually store a file?
 *
 * Worth its own check because the failure is invisible until somebody tries to
 * save real work. On Vercel the filesystem is read-only outside /tmp, so a
 * deployment with no blob token serves every page correctly and then refuses
 * the first attachment or dataset export — which reads as a bug in the feature
 * rather than as the configuration gap it is.
 */
/**
 * Actually write a file, read it back, and delete it.
 *
 * `probeStorage` below reports which backend the configuration *selects*. That
 * is not the same question as whether saving works, and the difference is not
 * academic: a deployment can select the database backend correctly and still
 * fail every save because the table behind it was never migrated. Reporting the
 * first as though it answered the second is how a green health check sits next
 * to a user staring at "the file store is not writable".
 *
 * Fixed path, a few bytes, overwritten every call and deleted after — so this
 * cannot be used to fill the store, and leaves nothing behind.
 */
async function probeStorageWrite(): Promise<Probe> {
  const path = "__healthcheck__/probe.bin";
  const payload = Buffer.from("archon-storage-probe");

  try {
    const { putObject, getObject, deleteObject } = await import("@/src/lib/storage");

    await putObject(path, payload, "application/octet-stream");
    const readBack = await getObject(path);
    await deleteObject(path);

    if (!readBack) {
      return { ok: false, detail: "A file was written but could not be read back." };
    }
    if (!readBack.equals(payload)) {
      return {
        ok: false,
        detail: "A file was written and read back, but the bytes did not match.",
      };
    }

    return { ok: true, detail: "Wrote, read back and deleted a test file successfully." };
  } catch (error) {
    const message = error instanceof Error ? error.message : "unknown";
    // The cause is the useful part and is not sensitive — a missing table, a
    // read-only disk, a rejected blob token all name themselves here.
    const cause =
      error instanceof Error && error.cause instanceof Error ? ` (${error.cause.message})` : "";
    return { ok: false, detail: `Saving a file failed: ${message}${cause}` };
  }
}

function probeStorage(): { ok: boolean; backend: string; detail: string } {
  const forced = process.env.STORAGE_BACKEND;
  const onVercel = !!process.env.VERCEL;
  const hasBlob = !!process.env.BLOB_READ_WRITE_TOKEN;

  const backend =
    forced === "blob" || forced === "postgres" || forced === "filesystem"
      ? forced
      : hasBlob
        ? "blob"
        : onVercel
          ? "postgres"
          : "filesystem";

  if (backend === "blob") {
    return {
      ok: true,
      backend,
      detail: "Files are stored in Vercel Blob (private; served through /api/files).",
    };
  }

  if (backend === "postgres") {
    // Working, but not where files ought to live long term — so this reports ok
    // and says why anyway. A silent fallback that never mentions itself is how
    // a laboratory discovers its database is full of spreadsheets.
    return {
      ok: true,
      backend,
      detail:
        "Files are stored in the database, the fallback used when no object store is " +
        "configured. Saving works, but attachments count against your Postgres quota and " +
        "grow every backup. Add the Vercel Blob integration and redeploy to move to object " +
        "storage — existing files keep working either way.",
    };
  }

  if (onVercel) {
    return {
      ok: false,
      backend,
      detail:
        "STORAGE_BACKEND forces the local filesystem, which is read-only on Vercel. " +
        "Attachments and dataset exports will fail on save. Unset it, or set it to blob or postgres.",
    };
  }

  return {
    ok: true,
    backend,
    detail: `Files are stored on this host under ${process.env.UPLOAD_DIR ?? "./uploads"}.`,
  };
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

  /**
   * Can this deployment honour a licence anybody buys?
   *
   * Only a failure when the paywall is actually enforced. A deployment running
   * everything unlocked has nothing to verify and is not broken for lacking a
   * key. But with the paywall on and no public key, every activation attempt
   * fails and tells the customer their key is invalid — which sends the
   * investigation after the key instead of after the missing variable. This
   * check exists to say so in one look.
   */
  async function probeLicensing(): Promise<{ ok: boolean; detail: string }> {
    // Imported here, not at module scope, for the reason given at the top of
    // this file: a module that throws on import is exactly the fault this
    // endpoint has to stay alive to report.
    let paywallEnforced = true;
    try {
      ({ PAYWALL_ENFORCED: paywallEnforced } = await import("@/src/lib/licence/entitlements"));
    } catch {
      return { ok: false, detail: "The licensing module could not be loaded." };
    }

    if (!paywallEnforced) {
      return { ok: true, detail: "Licence enforcement is off — every capability is unlocked." };
    }
    if (!process.env.LICENCE_PUBLIC_KEY) {
      return {
        ok: false,
        detail:
          "LICENCE_PUBLIC_KEY is not set, so no licence key can be verified on this " +
          "deployment. Paid capabilities stay locked even for a laboratory that has paid, " +
          "and activation reports the key as invalid. Set it to the public half of your " +
          "issuing keypair and redeploy.",
      };
    }
    return { ok: true, detail: "Licence keys can be verified offline against the public key." };
  }

  const [envProbe, database, authProbe, storageWrite, licensing] = await Promise.all([
    probeEnv(),
    probeDatabase(),
    probeAuth(requestOrigin),
    probeStorageWrite(),
    probeLicensing(),
  ]);

  const storage = probeStorage();

  const checks = {
    environment: envProbe,
    database: database.connection,
    schema: database.schema,
    origin: { ok: authProbe.ok, detail: authProbe.detail },
    storage: { ok: storage.ok, detail: storage.detail },
    // Configuration says which backend; this says whether it works.
    storageWrite,
    licensing,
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
        BLOB_READ_WRITE_TOKEN: !!process.env.BLOB_READ_WRITE_TOKEN,
        /**
         * Without this, no licence key can be verified — so a laboratory that
         * has paid stays on the Community tier and the error they see says their
         * key is invalid, which points the investigation at the key rather
         * than at the deployment missing a variable. Reported here because
         * that failure is otherwise indistinguishable from a bad key.
         */
        LICENCE_PUBLIC_KEY: !!process.env.LICENCE_PUBLIC_KEY,
        /**
         * Should be false in production. The private half belongs on the
         * issuing machine, not on an internet-facing server — anything holding
         * it can mint an unlimited licence for the entire field.
         */
        LICENCE_SIGNING_KEY: !!process.env.LICENCE_SIGNING_KEY,
        STRIPE_SECRET_KEY: !!process.env.STRIPE_SECRET_KEY,
        STRIPE_WEBHOOK_SECRET: !!process.env.STRIPE_WEBHOOK_SECRET,
        PAYNOW_INTEGRATION_ID: !!process.env.PAYNOW_INTEGRATION_ID,
        PAYNOW_INTEGRATION_KEY: !!process.env.PAYNOW_INTEGRATION_KEY,
      },
      storageBackend: storage.backend,
      platform: {
        vercel: !!process.env.VERCEL,
        vercelEnv: process.env.VERCEL_ENV ?? null,
        nodeEnv: process.env.NODE_ENV,
        /**
         * Which commit is actually serving.
         *
         * Worth reporting because "I redeployed and nothing changed" is
         * indistinguishable from "the change did not work" without it — and on
         * Vercel the Redeploy button rebuilds the deployment you clicked,
         * not the tip of the branch, so redeploying can quietly move
         * production *backwards*. This is the field that says so in one look.
         */
        commit: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null,
        branch: process.env.VERCEL_GIT_COMMIT_REF ?? null,
      },
      requestOrigin,
      trustedOrigins: authProbe.trustedOrigins,
      missingTables: database.missingTables,
      missingColumns: database.missingColumns,
      checks,
    },
    {
      status: healthy ? 200 : 503,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
