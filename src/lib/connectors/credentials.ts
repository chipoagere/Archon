/**
 * Connector credentials at rest.
 *
 * Archon now holds the keys to other laboratories' systems — the LIMS, the
 * instrument server, the sample repository. That inverts the threat model of
 * the old outbound integration: a single table read no longer leaks one
 * application's data, it leaks the credentials to the whole estate. In a
 * product sold on data sovereignty that is the one table that must not be
 * readable by anybody holding a database dump.
 *
 * So the auth blob is encrypted with the deployment's ENCRYPTION_KEY before it
 * is stored, and decrypted only in the moment a request is built. Postgres sees
 * ciphertext; a `pg_dump` without the key is inert.
 *
 * Storage shape — the column stays `jsonb` so nothing migrates:
 *
 *   { "__enc": "<iv:tag:ciphertext>" }        encrypted (what we write)
 *   { "type": "bearer", "token": "..." }      legacy plaintext (what we read)
 *
 * Reads accept both; writes always produce the first. A row written before
 * this existed is therefore still usable and is re-encrypted the next time it
 * is saved, so the estate converts itself without a migration script.
 */

import { crypto_enabled, decrypt, encrypt } from "@/src/lib/crypto/encryption";
import type { ConnectorAuth } from "@/src/lib/db/schema";

/** What actually sits in the `auth` column once encrypted. */
interface SealedAuth {
  __enc: string;
}

function isSealed(value: unknown): value is SealedAuth {
  return (
    typeof value === "object" &&
    value !== null &&
    typeof (value as SealedAuth).__enc === "string"
  );
}

/**
 * Encrypt an auth blob for storage.
 *
 * Refuses outright when no ENCRYPTION_KEY is configured. That is a deliberate
 * departure from how the rest of the codebase treats encryption, where a
 * missing key degrades to plaintext so local development is not blocked.
 *
 * The difference is what is being protected. Elsewhere the key guards Archon's
 * own records, and a developer running without one has only their own test data
 * at risk. Here it guards *other people's systems* — the LIMS, the identity
 * server, the object store holding raw data. Writing those to disk in the clear
 * because an environment variable was blank is not a concession, it is a
 * breach waiting to be discovered later, in a product sold on the promise that
 * a stolen database is inert.
 *
 * So this fails loudly at the moment somebody tries to connect a system, with
 * an error that says exactly what to do, rather than succeeding and leaving a
 * plaintext key in Postgres that nobody knows about.
 */
export function sealAuth(auth: ConnectorAuth): unknown {
  if (auth.type === "none") return auth; // nothing secret to protect

  if (!crypto_enabled) {
    throw new Error(
      "[Archon] Refusing to store a credential for another system without encryption.\n" +
        "ENCRYPTION_KEY is not set, so this key would be written to the database in plain text.\n" +
        "Generate one with:  openssl rand -hex 32\n" +
        "Then add to .env:   ENCRYPTION_KEY=<key>",
    );
  }

  return { __enc: encrypt(JSON.stringify(auth)) } satisfies SealedAuth;
}

/**
 * Whether this deployment is able to hold third-party credentials at all.
 * The UI checks this before offering to connect anything.
 */
export function canStoreCredentials(): boolean {
  return crypto_enabled;
}

/**
 * Decrypt an auth blob read from storage.
 *
 * Throws rather than returning `{ type: "none" }` on a decryption failure. A
 * credential that cannot be decrypted is a broken deployment — usually a
 * rotated or missing key — and silently degrading to an unauthenticated
 * request would turn that into a confusing 401 from a third party instead of
 * the real error.
 */
export function openAuth(stored: unknown): ConnectorAuth {
  if (isSealed(stored)) {
    try {
      return JSON.parse(decrypt(stored.__enc)) as ConnectorAuth;
    } catch (error) {
      throw new Error(
        "[Archon] A connector credential could not be decrypted. This usually means " +
          "ENCRYPTION_KEY has changed or is missing. Re-enter the credential to store it " +
          "under the current key.",
        { cause: error },
      );
    }
  }

  // Legacy plaintext row, or a "none" auth.
  return (stored ?? { type: "none" }) as ConnectorAuth;
}

/** True when a stored blob is still plaintext and should be re-sealed on write. */
export function needsResealing(stored: unknown): boolean {
  if (!crypto_enabled) return false;
  if (isSealed(stored)) return false;
  const auth = (stored ?? { type: "none" }) as ConnectorAuth;
  return auth.type !== "none";
}

/**
 * A description of a credential safe to send to the browser.
 *
 * The UI needs to show that a key is configured and which kind it is; it never
 * needs the key itself. Everything that leaves the server goes through here, so
 * there is one place to check rather than a promise at every call site.
 */
export interface AuthSummary {
  type: ConnectorAuth["type"];
  /** Last four characters, so a person can tell two keys apart. */
  hint: string | null;
  /** The header a custom API key is sent in — not secret, and useful to show. */
  headerName?: string;
  username?: string;
  encrypted: boolean;
}

export function summariseAuth(stored: unknown): AuthSummary {
  const encrypted = isSealed(stored);

  let auth: ConnectorAuth;
  try {
    auth = openAuth(stored);
  } catch {
    // An undecryptable credential still has a knowable shape: unusable.
    return { type: "none", hint: null, encrypted };
  }

  const tail = (secret: string): string | null =>
    secret.length >= 4 ? `…${secret.slice(-4)}` : secret.length > 0 ? "…" : null;

  switch (auth.type) {
    case "bearer":
      return { type: "bearer", hint: tail(auth.token), encrypted };
    case "api_key":
      return {
        type: "api_key",
        hint: tail(auth.value),
        headerName: auth.headerName,
        encrypted,
      };
    case "basic":
      return { type: "basic", hint: null, username: auth.username, encrypted };
    case "none":
    default:
      return { type: "none", hint: null, encrypted };
  }
}
