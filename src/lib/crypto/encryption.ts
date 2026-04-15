/**
 * AES-256-GCM Application-Level Encryption
 *
 * # Setup
 * Generate key: openssl rand -hex 32
 * Add to .env:  ENCRYPTION_KEY=<64-char-hex>
 *
 * # GDPR Compliance
 * This provides application-level encryption for data at rest.
 * Direct database access cannot read encrypted fields without the key.
 * Key rotation requires re-encrypting all sensitive fields — plan for this
 * before going to production.
 *
 * # Security Notes
 * - AES-256-GCM provides authenticated encryption (confidentiality + integrity).
 * - A random 12-byte IV is generated per encryption operation — never reused.
 * - The auth tag (16 bytes) detects any tampering with ciphertext.
 * - Encrypted blob format: base64(iv):base64(authTag):base64(ciphertext)
 */

import { createCipheriv, createDecipheriv, randomBytes } from "crypto";

const ALGORITHM = "aes-256-gcm";
const IV_BYTES = 12;       // 96-bit IV for GCM
const AUTH_TAG_BYTES = 16; // 128-bit auth tag

// ──────────────────────────────────────────────────────────────────────────────
// Key loading
// ──────────────────────────────────────────────────────────────────────────────

function loadKey(): Buffer | null {
  const raw = process.env.ENCRYPTION_KEY;
  if (!raw) return null;

  if (!/^[0-9a-fA-F]{64}$/.test(raw)) {
    throw new Error(
      "[Archon] ENCRYPTION_KEY must be a 64-character hex string (32 bytes).\n" +
        "Generate one with:  openssl rand -hex 32\n" +
        "Then add to .env:   ENCRYPTION_KEY=<key>",
    );
  }

  return Buffer.from(raw, "hex");
}

let _key: Buffer | null | undefined = undefined;

function getKey(): Buffer {
  if (_key === undefined) {
    _key = loadKey();
  }
  if (!_key) {
    throw new Error(
      "[Archon] ENCRYPTION_KEY is not set.\n" +
        "Generate one with:  openssl rand -hex 32\n" +
        "Then add to .env:   ENCRYPTION_KEY=<key>",
    );
  }
  return _key;
}

// ──────────────────────────────────────────────────────────────────────────────
// Public API
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Whether encryption is enabled (i.e. ENCRYPTION_KEY is present in env).
 * Use this to conditionally skip encryption in development without crashing.
 */
export const crypto_enabled: boolean = !!process.env.ENCRYPTION_KEY;

/**
 * Encrypt a plaintext string using AES-256-GCM.
 * Returns a colon-separated base64 blob: `iv:authTag:ciphertext`
 */
export function encrypt(plaintext: string): string {
  const key = getKey();
  const iv = randomBytes(IV_BYTES);

  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    iv.toString("base64"),
    authTag.toString("base64"),
    encrypted.toString("base64"),
  ].join(":");
}

/**
 * Decrypt a blob produced by `encrypt()`.
 * Throws if the auth tag doesn't match (tampered data).
 */
export function decrypt(ciphertext: string): string {
  const key = getKey();
  const parts = ciphertext.split(":");
  if (parts.length !== 3) {
    throw new Error("[Archon] Invalid encrypted blob format — expected iv:authTag:ciphertext");
  }

  const [ivB64, authTagB64, dataB64] = parts;
  const iv = Buffer.from(ivB64, "base64");
  const authTag = Buffer.from(authTagB64, "base64");
  const data = Buffer.from(dataB64, "base64");

  if (iv.length !== IV_BYTES) {
    throw new Error(`[Archon] Invalid IV length: expected ${IV_BYTES}, got ${iv.length}`);
  }
  if (authTag.length !== AUTH_TAG_BYTES) {
    throw new Error(`[Archon] Invalid auth tag length: expected ${AUTH_TAG_BYTES}, got ${authTag.length}`);
  }

  const decipher = createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  const decrypted = Buffer.concat([
    decipher.update(data),
    decipher.final(),
  ]);

  return decrypted.toString("utf8");
}

/**
 * Returns true if a string looks like an Archon-encrypted blob
 * (format: base64:base64:base64 with correct component lengths).
 */
export function isEncrypted(value: string): boolean {
  if (typeof value !== "string") return false;
  const parts = value.split(":");
  if (parts.length !== 3) return false;
  try {
    const iv = Buffer.from(parts[0], "base64");
    const authTag = Buffer.from(parts[1], "base64");
    return iv.length === IV_BYTES && authTag.length === AUTH_TAG_BYTES;
  } catch {
    return false;
  }
}

/**
 * Generate a valid 32-byte (64 hex chars) encryption key.
 * Use this for initial setup — call from a one-off script.
 */
export function generateEncryptionKey(): string {
  return randomBytes(32).toString("hex");
}
