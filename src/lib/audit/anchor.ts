/**
 * External anchoring of the audit chain head.
 *
 * `verifyAuditChain` proves the chain is internally consistent — every entry
 * links to its predecessor. It cannot, on its own, prove the chain was not
 * *entirely* rewritten by someone with direct database access: rehash every
 * row from entry 1 in a new, self-consistent way and the internal check still
 * passes, because it only ever checks entries against each other.
 *
 * An anchor closes that gap by producing a signature over the current chain
 * head using a keypair whose public half is meant to leave the system — kept
 * by the laboratory's quality manager, printed into a controlled file,
 * handed to the accreditation body, whatever the laboratory's own procedure
 * is. A later comparison against that externally-held public key, by anyone,
 * without any access to the database at all, confirms whether a signature
 * claiming to be this laboratory's chain head really was produced by this
 * laboratory's key — which rewriting the database cannot retroactively fake,
 * because the private key was never written to the chain itself.
 *
 * Ed25519, raw 32-byte keys — the same shape as `src/lib/licence/sign.ts`,
 * which is where the DER-wrapping trick below comes from. This is a distinct
 * keypair: licence keys are Archon's (the vendor's), generated once and held
 * offline by the vendor; anchor keys are each laboratory's own, generated
 * automatically on first use, one per organization.
 */

import {
  createHash,
  createPrivateKey,
  createPublicKey,
  generateKeyPairSync,
  sign as edSign,
  verify as edVerify,
} from "crypto";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { auditAnchor, auditAnchorKey, type AuditAnchor } from "@/src/lib/db/schema";
import { encryptField, decryptField } from "@/src/lib/crypto/field-encryption";
import type { ChainVerification } from "./chain";

const ED25519_SPKI_PREFIX = Buffer.from("302a300506032b6570032100", "hex");
const ED25519_PKCS8_PREFIX = Buffer.from("302e020100300506032b657004220420", "hex");

function publicKeyFromRaw(raw: Buffer) {
  return createPublicKey({ key: Buffer.concat([ED25519_SPKI_PREFIX, raw]), format: "der", type: "spki" });
}

function privateKeyFromRaw(raw: Buffer) {
  return createPrivateKey({ key: Buffer.concat([ED25519_PKCS8_PREFIX, raw]), format: "der", type: "pkcs8" });
}

/** A fresh Ed25519 keypair, raw 32-byte halves, base64-encoded. */
export function generateAnchorKeypair(): { publicKeyB64: string; privateKeyB64: string } {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  const rawPublic = publicKey.export({ format: "der", type: "spki" }).subarray(-32);
  const rawPrivate = privateKey.export({ format: "der", type: "pkcs8" }).subarray(-32);
  return { publicKeyB64: rawPublic.toString("base64"), privateKeyB64: rawPrivate.toString("base64") };
}

export interface AnchorMessageInput {
  organizationId: string;
  chainIndex: number | null;
  headHash: string | null;
  /** ISO 8601. Part of the signed content, so the anchor also attests *when*. */
  anchoredAt: string;
}

/**
 * The exact bytes that get signed. Fixed field order and a version tag, same
 * reasoning as `canonicalEntry` in `chain.ts` — two anchors of the same facts
 * must always produce byte-identical input, and the format must never change
 * silently under an existing signature.
 */
export function canonicalAnchorMessage(input: AnchorMessageInput): string {
  return [
    "archon-audit-anchor:v1",
    input.organizationId,
    String(input.chainIndex ?? "none"),
    input.headHash ?? "GENESIS",
    input.anchoredAt,
  ].join("|");
}

export function signAnchorMessage(message: string, privateKeyB64: string): string {
  const raw = Buffer.from(privateKeyB64, "base64");
  if (raw.length !== 32) throw new Error("Anchor private key must be 32 bytes base64-encoded.");
  return edSign(null, Buffer.from(message, "utf8"), privateKeyFromRaw(raw)).toString("base64");
}

export function verifyAnchorSignature(
  message: string,
  signatureB64: string,
  publicKeyB64: string,
): boolean {
  try {
    const rawKey = Buffer.from(publicKeyB64, "base64");
    const signature = Buffer.from(signatureB64, "base64");
    if (rawKey.length !== 32 || signature.length !== 64) return false;
    return edVerify(null, Buffer.from(message, "utf8"), publicKeyFromRaw(rawKey), signature);
  } catch {
    return false;
  }
}

/** Short, human-comparable identity for a public key — not secret, safe to print. */
export function fingerprintPublicKey(publicKeyB64: string): string {
  return createHash("sha256").update(Buffer.from(publicKeyB64, "base64")).digest("hex");
}

/** Grouped in fours for reading aloud or checking by eye, like a PGP fingerprint. */
export function formatFingerprint(fingerprint: string): string {
  return (fingerprint.match(/.{1,4}/g) ?? [fingerprint]).join(" ");
}

/**
 * The public key as a standard PEM block (SubjectPublicKeyInfo), so a holder
 * can verify a signature with ordinary tools (openssl, any Ed25519 library)
 * without needing Archon or the raw-32-byte encoding this module uses
 * internally — the fingerprint alone is for recognising the key, not for
 * running a verification against it.
 */
export function publicKeyPem(publicKeyB64: string): string {
  const raw = Buffer.from(publicKeyB64, "base64");
  return publicKeyFromRaw(raw).export({ format: "pem", type: "spki" }).toString();
}

/**
 * This organization's anchor keypair, creating one on first use.
 *
 * Created lazily rather than at organization creation: most organizations will
 * never generate an evidence pack, and a keypair nobody will ever use is a key
 * nobody is responsible for safeguarding.
 */
export async function getOrCreateAnchorKey(
  organizationId: string,
): Promise<{ publicKeyB64: string; privateKeyB64: string; createdAt: Date }> {
  const existing = await db.query.auditAnchorKey.findFirst({
    where: eq(auditAnchorKey.organizationId, organizationId),
  });

  if (existing) {
    const privateKeyB64 = decryptField(existing.privateKeyEncrypted);
    if (!privateKeyB64) {
      throw new Error("Could not decrypt this organization's audit anchor key.");
    }
    return { publicKeyB64: existing.publicKey, privateKeyB64, createdAt: existing.createdAt };
  }

  const generated = generateAnchorKeypair();
  const id = crypto.randomUUID();
  const encrypted = encryptField(generated.privateKeyB64);
  if (!encrypted) throw new Error("Failed to encrypt the generated audit anchor key.");

  try {
    await db.insert(auditAnchorKey).values({
      id,
      organizationId,
      publicKey: generated.publicKeyB64,
      privateKeyEncrypted: encrypted,
    });
  } catch (error) {
    // Lost a race with another concurrent first-use — read back the winner's
    // row rather than erroring the whole pack generation over it.
    if (error instanceof Error && error.message.includes("unique")) {
      const winner = await db.query.auditAnchorKey.findFirst({
        where: eq(auditAnchorKey.organizationId, organizationId),
      });
      const privateKeyB64 = winner ? decryptField(winner.privateKeyEncrypted) : null;
      if (winner && privateKeyB64) {
        return { publicKeyB64: winner.publicKey, privateKeyB64, createdAt: winner.createdAt };
      }
    }
    throw error;
  }

  return { ...generated, createdAt: new Date() };
}

export interface ChainAnchorResult extends AuditAnchor {
  publicKeyB64: string;
}

/**
 * Sign the current chain head and record the attestation.
 *
 * Returns `null` when the chain has no entries yet — there is nothing to
 * anchor, and signing "GENESIS" over and over would be a meaningless entry in
 * what is meant to be a record of real attestations.
 */
export async function anchorChainHead(
  organizationId: string,
  chain: Pick<ChainVerification, "headIndex" | "head">,
  anchoredBy: string | null,
): Promise<ChainAnchorResult | null> {
  if (chain.head === null) return null;

  const key = await getOrCreateAnchorKey(organizationId);
  const anchoredAt = new Date();
  const message = canonicalAnchorMessage({
    organizationId,
    chainIndex: chain.headIndex,
    headHash: chain.head,
    anchoredAt: anchoredAt.toISOString(),
  });
  const signature = signAnchorMessage(message, key.privateKeyB64);
  const publicKeyFingerprint = fingerprintPublicKey(key.publicKeyB64);

  const [record] = await db
    .insert(auditAnchor)
    .values({
      id: crypto.randomUUID(),
      organizationId,
      chainIndex: chain.headIndex,
      headHash: chain.head,
      message,
      signature,
      publicKeyFingerprint,
      anchoredAt,
      anchoredBy,
    })
    .returning();

  return { ...record, publicKeyB64: key.publicKeyB64 };
}

/**
 * The four files that let anyone verify an anchor independently with nothing
 * but a terminal and OpenSSL — no Archon, no database access. Mirrors the
 * steps printed in the evidence pack's "External anchor" box (see
 * `renderAnchorBox` in `src/lib/compliance/evidence-pack.ts`) exactly, so the
 * pack's instructions and this bundle's `VERIFY.txt` never drift apart.
 *
 * Byte-exactness matters: `message.txt` is the literal signed bytes with NO
 * trailing newline. Adding one would change what gets hashed/verified and
 * the signature would stop matching.
 */
export interface AnchorBundleInput {
  message: string;
  signature: string;
  publicKeyB64: string;
}

export interface AnchorBundleFiles {
  "message.txt": string;
  "signature.b64": string;
  "anchor_public_key.pem": string;
  "VERIFY.txt": string;
}

export function buildAnchorBundleFiles(anchor: AnchorBundleInput): AnchorBundleFiles {
  const pem = publicKeyPem(anchor.publicKeyB64);
  const verify = `Archon audit chain anchor — independent verification
=======================================================

This bundle contains everything needed to verify, with OpenSSL alone (no
Archon, no database access), that the signature below was produced over
these exact bytes by the laboratory's own anchor key.

Files in this bundle:
  message.txt            the exact bytes that were signed (no trailing newline)
  signature.b64           the Ed25519 signature, base64-encoded
  anchor_public_key.pem   the laboratory's anchor public key, PEM (SubjectPublicKeyInfo)

Steps:
  1. Decode the signature to raw bytes. -A tells OpenSSL to treat the whole
     file as one base64 blob rather than expecting 64-column-wrapped lines —
     without it, OpenSSL silently writes an empty file on some builds:
       openssl base64 -d -A -in signature.b64 -out signature.bin

  2. Verify:
       openssl pkeyutl -verify -rawin \\
         -in message.txt \\
         -sigfile signature.bin \\
         -pubin -inkey anchor_public_key.pem

  3. OpenSSL prints "Signature Verified Successfully" when the message,
     signature and public key all agree. Any edit to message.txt — even a
     single byte, or an added trailing newline — will make verification fail.
`;

  return {
    "message.txt": anchor.message,
    "signature.b64": anchor.signature,
    "anchor_public_key.pem": pem,
    "VERIFY.txt": verify,
  };
}

/** The most recent anchor on record, for display without producing a new one. */
export async function getLatestAnchor(organizationId: string): Promise<AuditAnchor | null> {
  const row = await db.query.auditAnchor.findFirst({
    where: eq(auditAnchor.organizationId, organizationId),
    orderBy: (anchor, { desc }) => [desc(anchor.anchoredAt)],
  });
  return row ?? null;
}

/**
 * Re-verify a stored anchor against the organization's current public key.
 *
 * Used to prove a specific past attestation is genuine — e.g. when an
 * assessor wants to check an anchor printed in a pack handed to them months
 * ago still verifies against the fingerprint they were given at the time.
 */
export async function verifyStoredAnchor(anchor: AuditAnchor): Promise<boolean> {
  const key = await db.query.auditAnchorKey.findFirst({
    where: eq(auditAnchorKey.organizationId, anchor.organizationId),
  });
  if (!key) return false;
  if (fingerprintPublicKey(key.publicKey) !== anchor.publicKeyFingerprint) return false;
  return verifyAnchorSignature(anchor.message, anchor.signature, key.publicKey);
}
