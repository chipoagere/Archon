/**
 * Field-level encryption helpers for Drizzle DB writes/reads.
 *
 * These wrap the core encrypt/decrypt with safe null-handling and
 * graceful fallback for legacy unencrypted data already in the DB.
 */

import { encrypt, decrypt, isEncrypted, crypto_enabled } from "./encryption";

// ──────────────────────────────────────────────────────────────────────────────
// String fields
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Encrypt a field before writing to DB.
 * - If crypto_enabled is false, returns the value unchanged (dev mode).
 * - Null/undefined values are returned as null.
 * - Already-encrypted values are not double-encrypted.
 */
export function encryptField(value: string | null | undefined): string | null {
  if (value == null) return null;
  if (!crypto_enabled) return value;
  if (isEncrypted(value)) return value; // idempotent
  return encrypt(value);
}

/**
 * Decrypt a field after reading from DB.
 * - If value is not an encrypted blob, returns it as-is (graceful fallback).
 * - Null/undefined values are returned as null.
 */
export function decryptField(value: string | null | undefined): string | null {
  if (value == null) return null;
  if (!isEncrypted(value)) return value; // legacy unencrypted data
  return decrypt(value);
}

// ──────────────────────────────────────────────────────────────────────────────
// JSON fields
// ──────────────────────────────────────────────────────────────────────────────

/**
 * JSON-serialize an object then encrypt it.
 * Use for JSONB columns that should be encrypted at rest.
 */
export function encryptJson(obj: unknown): string | null {
  if (obj == null) return null;
  const json = JSON.stringify(obj);
  return encryptField(json);
}

/**
 * Decrypt a stored JSON field and parse it back to T.
 * - If the value is not encrypted, attempts JSON.parse directly (legacy).
 * - Returns null if parsing fails.
 */
export function decryptJson<T>(value: string | null | undefined): T | null {
  if (value == null) return null;
  try {
    const json = decryptField(value);
    if (json == null) return null;
    return JSON.parse(json) as T;
  } catch {
    return null;
  }
}
