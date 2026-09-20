/**
 * Environment validation — fail fast, fail loud.
 *
 * Archon is sold to regulated labs. A misconfigured deployment must refuse to
 * boot rather than silently run with an insecure default. This module is
 * imported by `src/lib/db/index.ts` and `src/lib/auth/auth.ts`, so it runs
 * before anything can serve a request.
 *
 * Build-time note: `next build` collects page data without a real environment.
 * We therefore only enforce hard failures at runtime (NEXT_PHASE is not
 * "phase-production-build") to keep CI builds green.
 */

// Next.js loads .env itself, but this module is also imported by drizzle.config
// and by scripts/ run outside Next. Loading dotenv here makes the validation
// behave identically in both contexts. It is a no-op when Next already loaded.
import "dotenv/config";

const isBuildPhase = process.env.NEXT_PHASE === "phase-production-build";
const isProduction = process.env.NODE_ENV === "production";

/** Values that must never appear as a real secret in production. */
const FORBIDDEN_SECRETS = new Set([
  "secret",
  "changeme",
  "change-me",
  "your-32-char-secret",
  "your-secret-key",
  "password",
  "test",
]);

class EnvError extends Error {
  constructor(message: string) {
    super(`\n\n──────────────────────────────────────────────\n[Archon] Configuration error\n──────────────────────────────────────────────\n${message}\n`);
    this.name = "EnvError";
  }
}

function fail(message: string): never {
  throw new EnvError(message);
}

function required(name: string, hint: string): string {
  const value = process.env[name];
  if (!value || value.trim() === "") {
    if (isBuildPhase) return "";
    fail(`Missing required environment variable: ${name}\n\n${hint}`);
  }
  return value;
}

function optional(name: string): string | undefined {
  const value = process.env[name];
  return value && value.trim() !== "" ? value : undefined;
}

// ──────────────────────────────────────────────────────────────────────────────
// Validation
// ──────────────────────────────────────────────────────────────────────────────

function validateSecret(name: string, value: string): string {
  if (isBuildPhase) return value;

  if (FORBIDDEN_SECRETS.has(value.toLowerCase())) {
    fail(
      `${name} is set to a well-known placeholder value ("${value}").\n\n` +
        `Anyone who has read the Archon source can forge sessions against this\n` +
        `deployment. Generate a real secret:\n\n` +
        `    openssl rand -base64 32\n`,
    );
  }

  if (isProduction && value.length < 32) {
    fail(
      `${name} must be at least 32 characters in production (got ${value.length}).\n\n` +
        `Generate one with:\n\n    openssl rand -base64 32\n`,
    );
  }

  return value;
}

function validateEncryptionKey(value: string | undefined): string | undefined {
  if (!value) return undefined;
  if (!/^[0-9a-fA-F]{64}$/.test(value)) {
    fail(
      `ENCRYPTION_KEY must be a 64-character hex string (32 bytes).\n\n` +
        `Generate one with:\n\n    openssl rand -hex 32\n\n` +
        `WARNING: changing this key makes existing encrypted fields unreadable.`,
    );
  }
  return value;
}

function validateUrl(name: string, value: string): string {
  if (isBuildPhase || !value) return value;
  try {
    const url = new URL(value);
    if (isProduction && url.protocol !== "https:" && url.hostname !== "localhost") {
      console.warn(
        `[Archon] WARNING: ${name} is not HTTPS (${value}). ` +
          `Session cookies and invitation links will be sent over plaintext.`,
      );
    }
    return value.replace(/\/$/, "");
  } catch {
    fail(`${name} is not a valid URL: "${value}"`);
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Deployment origin
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Origin resolution on platforms that assign the hostname.
 *
 * A self-hosted Archon is served from one origin the operator chose, so
 * BETTER_AUTH_URL is both knowable and required. Vercel is the opposite: every
 * deployment gets its own hostname, and previews get a new one per push. Pinning
 * `baseURL` to a single value there means the browser posts a sign-in to the host
 * it is actually on, Better-Auth compares it against a different configured
 * origin, and rejects the request — the page loads, authentication does not.
 *
 * So on Vercel we leave the origin unset and let Better-Auth read it from the
 * request, while trusting every hostname the platform tells us belongs to this
 * project. An explicit BETTER_AUTH_URL still wins where one is given.
 */
const isVercel = !!process.env.VERCEL;

/** Vercel exposes these without a scheme. Production domain first — it is the
 *  one that belongs in emailed links. */
function vercelOrigins(): string[] {
  return [
    process.env.VERCEL_PROJECT_PRODUCTION_URL,
    process.env.VERCEL_BRANCH_URL,
    process.env.VERCEL_URL,
  ]
    .filter((host): host is string => !!host)
    .map((host) => `https://${host}`);
}

const explicitAuthUrl = optional("BETTER_AUTH_URL");

const AUTH_URL_HINT =
  'The public origin of this deployment, e.g. BETTER_AUTH_URL="https://archon.yourlab.org".\n' +
  "On Vercel this may be left unset — the origin is taken from the request instead.";

const betterAuthUrl: string | undefined = explicitAuthUrl
  ? validateUrl("BETTER_AUTH_URL", explicitAuthUrl)
  : isVercel
    ? undefined
    : validateUrl("BETTER_AUTH_URL", required("BETTER_AUTH_URL", AUTH_URL_HINT));

const appUrl = validateUrl(
  "NEXT_PUBLIC_APP_URL",
  process.env.NEXT_PUBLIC_APP_URL ||
    explicitAuthUrl ||
    vercelOrigins()[0] ||
    "http://localhost:3000",
);

// ──────────────────────────────────────────────────────────────────────────────
// Exported, validated environment
// ──────────────────────────────────────────────────────────────────────────────

export const env = {
  DATABASE_URL: required(
    "DATABASE_URL",
    "Set it to your PostgreSQL connection string, e.g.\n" +
      '    DATABASE_URL="postgresql://user:pass@host:5432/archon"',
  ),

  BETTER_AUTH_SECRET: validateSecret(
    "BETTER_AUTH_SECRET",
    required(
      "BETTER_AUTH_SECRET",
      "This signs every session token. Generate one with:\n\n    openssl rand -base64 32",
    ),
  ),

  /** Undefined only on Vercel, where the origin is inferred per request. */
  BETTER_AUTH_URL: betterAuthUrl,

  APP_URL: appUrl,

  /**
   * Every origin allowed to submit credentials. Better-Auth rejects the rest,
   * so a hostname missing here is a sign-in that fails with "invalid origin".
   */
  TRUSTED_ORIGINS: Array.from(
    new Set([betterAuthUrl, appUrl, ...vercelOrigins()].filter((o): o is string => !!o)),
  ),

  ENCRYPTION_KEY: validateEncryptionKey(optional("ENCRYPTION_KEY")),

  // Storage
  //
  // Two backends, chosen by whether a blob token is present — see
  // src/lib/storage. UPLOAD_DIR is the self-hosted path and stays the default,
  // because a laboratory that deployed Archon to keep its data on its own
  // hardware must not silently start shipping files to a managed store.
  UPLOAD_DIR: process.env.UPLOAD_DIR ?? "./uploads",
  /**
   * Set by the Vercel Blob integration. Its presence switches file storage to
   * the managed store, which is required there: Vercel's filesystem is
   * read-only outside /tmp, so without this every attachment and dataset
   * export fails at the moment somebody tries to save one.
   */
  BLOB_READ_WRITE_TOKEN: optional("BLOB_READ_WRITE_TOKEN"),

  /**
   * A GitHub fine-grained personal access token, scoped to this repo only
   * with "Contents: Read-only", used solely to resolve a private GitHub
   * Release asset to a direct download URL for /api/desktop/[platform].
   * Nothing this token can reach is laboratory data — it only ever touches
   * the public-software release, never the app's own file storage.
   */
  GITHUB_RELEASES_TOKEN: optional("GITHUB_RELEASES_TOKEN"),

  // SMTP (optional — absence degrades to console logging in dev only)
  SMTP_HOST: optional("SMTP_HOST"),
  SMTP_PORT: parseInt(process.env.SMTP_PORT || "587", 10),
  SMTP_SECURE: process.env.SMTP_SECURE === "true",
  SMTP_USER: optional("SMTP_USER"),
  SMTP_PASS: optional("SMTP_PASS"),
  SMTP_FROM: process.env.SMTP_FROM || "Archon <noreply@archon.lab>",
  /** Allow self-signed SMTP certs — opt-in only, for internal mail relays. */
  SMTP_ALLOW_SELF_SIGNED: process.env.SMTP_ALLOW_SELF_SIGNED === "true",

  // AI assistant. Disabled by default — see docs/DATA-SOVEREIGNTY.md.
  // "cloud"  → OpenRouter (data leaves the building)
  // "local"  → OpenAI-compatible local endpoint (Ollama, vLLM, LM Studio)
  // "off"    → assistant hidden entirely
  AI_MODE: (process.env.AI_MODE || "off") as "cloud" | "local" | "off",

  // Cloud mode routes every model call through OpenRouter, so the model behind
  // each feature is configuration rather than a code dependency.
  OPENROUTER_API_KEY: optional("OPENROUTER_API_KEY"),
  /** Conversational assistant with tool use — needs strong instruction following. */
  OPENROUTER_MODEL_ASSISTANT:
    process.env.OPENROUTER_MODEL_ASSISTANT || "anthropic/claude-opus-4.6",
  /** Document and protocol extraction — needs PDF and image input. */
  OPENROUTER_MODEL_EXTRACTION:
    process.env.OPENROUTER_MODEL_EXTRACTION || "anthropic/claude-opus-4.6",
  /** Bulk classification, e.g. the compliance scan — cheap and fast. */
  OPENROUTER_MODEL_CLASSIFICATION:
    process.env.OPENROUTER_MODEL_CLASSIFICATION || "anthropic/claude-haiku-4.5",

  /**
   * Shared secret for the watchdog endpoints — sensor offline
   * (/api/v1/monitor/watchdog) and consumable expiry (/api/v1/inventory/watchdog).
   * One secret for both: they exist for the same reason (an external
   * scheduler triggering a periodic sweep) and are equally low-stakes to
   * share. When unset the endpoints are open — acceptable on a private
   * network, not on the internet.
   */
  WATCHDOG_SECRET: optional("WATCHDOG_SECRET"),

  /**
   * The in-process compliance sweep schedule.
   *
   * "on" by default, because monitoring that depends on an operator wiring up
   * a cron line is monitoring that is missing wherever nobody read the guide.
   * Set to "off" to drive POST /api/compliance/monitor from an external
   * scheduler instead.
   */
  SCHEDULER_MODE: (process.env.ARCHON_SCHEDULER || "on").toLowerCase() === "off" ? "off" : "on",
  /** Minutes between sweeps. Floored at 5 to keep probes off the far systems. */
  SWEEP_INTERVAL_MINUTES: process.env.ARCHON_SWEEP_INTERVAL_MINUTES
    ? Number(process.env.ARCHON_SWEEP_INTERVAL_MINUTES)
    : null,
  /** Delay before the first sweep. Shortened in testing; defaults to 60s. */
  SWEEP_STARTUP_DELAY_SECONDS: process.env.ARCHON_SWEEP_STARTUP_DELAY_SECONDS
    ? Number(process.env.ARCHON_SWEEP_STARTUP_DELAY_SECONDS)
    : null,

  LOCAL_AI_BASE_URL: optional("LOCAL_AI_BASE_URL"),
  LOCAL_AI_MODEL: process.env.LOCAL_AI_MODEL || "llama3.1",
  /** Some local runtimes are put behind an auth proxy; most need nothing. */
  LOCAL_AI_API_KEY: optional("LOCAL_AI_API_KEY"),

  // ── Licensing ──────────────────────────────────────────────────────────
  //
  // The public key ships with every deployment and verifies licence keys
  // offline. The signing key belongs on the issuing machine only — a web server
  // holding it can mint an unlimited licence for the whole field. Pilot
  // redemptions and card payments do not need it: they fall back to a
  // deployment-local grant, see src/lib/licence/grant.ts.
  LICENCE_PUBLIC_KEY: optional("LICENCE_PUBLIC_KEY"),

  // ── Payments ───────────────────────────────────────────────────────────
  //
  // Two independent rails, both optional. Stripe needs the Estonian entity;
  // Paynow needs Zimbabwean business registration. Either can go live without
  // the other, and a deployment with neither is a normal deployment —
  // institutional laboratories buy by invoice and purchase order, and that path
  // needs no provider at all.
  STRIPE_SECRET_KEY: optional("STRIPE_SECRET_KEY"),
  STRIPE_WEBHOOK_SECRET: optional("STRIPE_WEBHOOK_SECRET"),
  PAYNOW_INTEGRATION_ID: optional("PAYNOW_INTEGRATION_ID"),
  PAYNOW_INTEGRATION_KEY: optional("PAYNOW_INTEGRATION_KEY"),

  // Outbound webhooks may be restricted to an allowlist of hosts.
  WEBHOOK_ALLOWED_HOSTS: (process.env.WEBHOOK_ALLOWED_HOSTS || "")
    .split(",")
    .map((h) => h.trim().toLowerCase())
    .filter(Boolean),
  /** Set true only in air-gapped test environments that need private-IP webhooks. */
  WEBHOOK_ALLOW_PRIVATE_NETWORK: process.env.WEBHOOK_ALLOW_PRIVATE_NETWORK === "true",

  isProduction,
  isBuildPhase,
} as const;

/**
 * Whether the AI assistant is usable given current configuration.
 * The UI hides the assistant entirely when this is false.
 */
export function isAiEnabled(): boolean {
  if (env.AI_MODE === "off") return false;
  if (env.AI_MODE === "cloud") return !!env.OPENROUTER_API_KEY;
  if (env.AI_MODE === "local") return !!env.LOCAL_AI_BASE_URL;
  return false;
}

/**
 * Production readiness report — surfaced in Settings so an administrator can
 * see, before an audit, exactly which controls are active.
 */
export function getDeploymentReadiness() {
  return [
    {
      key: "auth_secret",
      label: "Session signing secret",
      ok: !FORBIDDEN_SECRETS.has(env.BETTER_AUTH_SECRET.toLowerCase()) && env.BETTER_AUTH_SECRET.length >= 32,
      detail: "A strong BETTER_AUTH_SECRET is configured.",
      remediation: "Generate with `openssl rand -base64 32` and set BETTER_AUTH_SECRET.",
    },
    {
      key: "https",
      label: "HTTPS origin",
      ok: env.APP_URL.startsWith("https://") || env.APP_URL.includes("localhost"),
      detail: "The application is served over TLS.",
      remediation: "Terminate TLS at your reverse proxy and set NEXT_PUBLIC_APP_URL to the https:// origin.",
    },
    {
      key: "encryption",
      label: "Field-level encryption at rest",
      ok: !!env.ENCRYPTION_KEY,
      detail: "Sensitive fields are encrypted with AES-256-GCM before storage.",
      remediation: "Generate with `openssl rand -hex 32` and set ENCRYPTION_KEY.",
    },
    {
      key: "email",
      label: "Outbound email",
      ok: !!env.SMTP_HOST,
      detail: "Invitations and password resets are delivered by SMTP.",
      remediation: "Configure SMTP_HOST, SMTP_USER, SMTP_PASS and SMTP_FROM.",
    },
    {
      key: "smtp_tls",
      label: "SMTP certificate validation",
      ok: !env.SMTP_ALLOW_SELF_SIGNED,
      detail: "SMTP server certificates are verified.",
      remediation: "Unset SMTP_ALLOW_SELF_SIGNED unless using an internal relay with a self-signed cert.",
    },
    {
      key: "ai_sovereignty",
      label: "Data sovereignty (AI)",
      ok: env.AI_MODE !== "cloud",
      detail:
        env.AI_MODE === "off"
          ? "AI assistant disabled — no lab data leaves this deployment."
          : "AI assistant runs against a local model — no lab data leaves this deployment.",
      remediation:
        "AI_MODE=cloud sends sample, notebook and protocol data to OpenRouter, and on " +
        "to whichever model provider it routes to. Set AI_MODE=local (with " +
        "LOCAL_AI_BASE_URL) or AI_MODE=off for full sovereignty.",
    },
    {
      key: "licence_public_key",
      label: "Licence verification",
      ok: !!env.LICENCE_PUBLIC_KEY,
      detail: "Licence keys can be verified offline against the configured public key.",
      remediation:
        "Without LICENCE_PUBLIC_KEY no licence key can be verified, so paid capabilities " +
        "stay locked even for a laboratory that has paid. Set it to the public half of " +
        "the issuing keypair (`npm run licence:keygen`).",
    },
    // Each rail is checked for the same failure: credentials present to *take*
    // a payment, but the secret that authenticates the provider's callback
    // missing. That combination charges the customer and can never issue their
    // licence, and it is silent — nothing fails until somebody has paid.
    {
      key: "stripe_fulfilment",
      label: "Card payment fulfilment",
      ok: !env.STRIPE_SECRET_KEY || !!env.STRIPE_WEBHOOK_SECRET,
      detail: env.STRIPE_SECRET_KEY
        ? "Stripe webhooks are signature-verified before a licence is granted."
        : "Card payment is not enabled on this deployment.",
      remediation:
        "STRIPE_SECRET_KEY is set but STRIPE_WEBHOOK_SECRET is not, so payments will be " +
        "taken and no licence will ever be issued for them. Set the endpoint's signing " +
        "secret from the Stripe dashboard.",
    },
    {
      key: "paynow_fulfilment",
      label: "Paynow payment fulfilment",
      ok: !env.PAYNOW_INTEGRATION_ID || !!env.PAYNOW_INTEGRATION_KEY,
      detail: env.PAYNOW_INTEGRATION_ID
        ? "Paynow callbacks are hash-verified before a licence is granted."
        : "Paynow is not enabled on this deployment.",
      remediation:
        "PAYNOW_INTEGRATION_ID is set but PAYNOW_INTEGRATION_KEY is not, so payments " +
        "will be taken and no licence will ever be issued for them. Set the integration " +
        "key from your Paynow merchant dashboard.",
    },
  ];
}
