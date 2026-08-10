/**
 * Licences this deployment issues to itself.
 *
 * The Ed25519 path in `sign.ts` is for licences Quorin sells: the private key
 * lives on the issuing machine and nowhere else, which is what makes a pasted
 * key unforgeable by the customer holding it.
 *
 * But two flows have to mint a licence *on the running server*, where that
 * private key is deliberately absent:
 *
 *   - **Pilot code redemption.** A laboratory redeems a code and expects its
 *     capabilities immediately. Nobody is standing by to sign a token by hand.
 *   - **Card and mobile money payment.** The provider's webhook arrives at the
 *     server and the customer expects the same.
 *
 * Requiring `LICENCE_SIGNING_KEY` on the web server would solve it by putting
 * the key that can mint an unlimited licence for the entire field onto an
 * internet-facing box. That is a bad trade for a convenience.
 *
 * So a locally-issued grant is signed with HMAC-SHA256 under this deployment's
 * own `BETTER_AUTH_SECRET`. It is verifiable only here, which is exactly right:
 * a grant this server issued to itself has no business being valid anywhere
 * else. The important invariant is preserved either way —
 * **a row in the licence table grants nothing on its own; it must carry a token
 * that verifies.** Editing `tier` in the database still achieves nothing.
 */

import { createHmac, timingSafeEqual } from "crypto";
import { env } from "@/src/lib/env";
import { signLicence, verifyLicence, type VerifyResult } from "./sign";
import { normaliseTier, type LicencePayload } from "./types";

/** Distinguishes a locally-issued grant from a vendor-issued licence key. */
const GRANT_PREFIX = "arcg1.";

/**
 * Domain separator. Keeps this MAC from colliding with any other use of
 * BETTER_AUTH_SECRET — the secret also signs sessions, and a signature valid in
 * two contexts is a signature that can be moved between them.
 */
const GRANT_CONTEXT = "archon.licence.grant.v1";

function b64urlEncode(buf: Buffer): string {
  return buf.toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function b64urlDecode(str: string): Buffer {
  const pad = str.length % 4 === 0 ? "" : "=".repeat(4 - (str.length % 4));
  return Buffer.from(str.replace(/-/g, "+").replace(/_/g, "/") + pad, "base64");
}

function grantMac(body: Buffer): Buffer {
  return createHmac("sha256", `${GRANT_CONTEXT}:${env.BETTER_AUTH_SECRET}`).update(body).digest();
}

/** True if the token was issued by this deployment rather than by Quorin. */
export function isLocalGrant(token: string): boolean {
  return token.trimStart().startsWith(GRANT_PREFIX);
}

/**
 * Mint a licence for an organization from inside the running application.
 *
 * Prefers the real Ed25519 signature when this deployment happens to hold the
 * issuing key — on Quorin's own instance, that makes a pilot grant
 * indistinguishable from a sold licence downstream, which is the point.
 * Otherwise it falls back to a deployment-local HMAC grant.
 */
export function issueLocalGrant(payload: LicencePayload): string {
  // Always the deployment-local MAC, never the Ed25519 key — even if that key
  // happens to be present in the environment.
  //
  // This previously preferred a real signature when `LICENCE_SIGNING_KEY` was
  // set, which made the running application a caller of the key that can mint
  // an unlimited licence for every deployment in the field. Nothing in the
  // product needs that: a grant this server issues to itself has no business
  // being valid anywhere else, and the MAC says so precisely. The private key
  // is now reachable only from the offline issuing CLI.
  const body = Buffer.from(JSON.stringify(payload), "utf8");
  return `${GRANT_PREFIX}${b64urlEncode(body)}.${b64urlEncode(grantMac(body))}`;
}

/** Verify a locally-issued grant. */
function verifyLocalGrant(token: string): VerifyResult {
  const cleaned = token.trim().replace(/\s+/g, "").slice(GRANT_PREFIX.length);
  const parts = cleaned.split(".");
  if (parts.length !== 2) {
    return { valid: false, reason: "This grant is malformed." };
  }

  let body: Buffer;
  let mac: Buffer;
  try {
    body = b64urlDecode(parts[0]);
    mac = b64urlDecode(parts[1]);
  } catch {
    return { valid: false, reason: "This grant is malformed." };
  }

  const expected = grantMac(body);
  if (mac.length !== expected.length || !timingSafeEqual(mac, expected)) {
    return {
      valid: false,
      reason:
        "This grant was not issued by this deployment. A grant is only valid on the " +
        "installation that created it.",
    };
  }

  let payload: LicencePayload;
  try {
    payload = JSON.parse(body.toString("utf8"));
  } catch {
    return { valid: false, reason: "The grant contents could not be read." };
  }

  if (payload.v !== 1) {
    return { valid: false, reason: `Unsupported grant format version ${payload.v}.` };
  }

  const tier = normaliseTier(payload.tier);
  if (!tier) return { valid: false, reason: "The grant names an unknown tier." };

  return { valid: true, payload: { ...payload, tier } };
}

/**
 * Verify a stored licence token, whichever way it was issued.
 *
 * Use this for tokens read back out of the database. Use `verifyLicence`
 * directly for a key a customer has just pasted — those are always vendor
 * issued, and accepting a local grant there would let somebody move a pilot
 * grant between organizations on the same deployment.
 */
export function verifyStoredLicence(token: string): VerifyResult {
  return isLocalGrant(token) ? verifyLocalGrant(token) : verifyLicence(token);
}
