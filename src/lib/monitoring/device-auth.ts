import { createHash, randomBytes, timingSafeEqual } from "crypto";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { monitorDevice } from "@/src/lib/db/schema";

/**
 * Device credentials.
 *
 * A sensor is physically accessible — bolted inside a freezer, taped to a
 * shelf, in a corridor. Anyone who can reach it can read its flash. So a device
 * gets its own narrow credential rather than a user session or a shared API
 * key: it can only submit readings for one environment, and revoking it breaks
 * nothing else.
 *
 * Only the SHA-256 of the token is stored. A lost token is replaced, never
 * recovered — a store that can hand back a device's secret is a store that
 * leaks every device's secret when it is breached.
 */

const TOKEN_PREFIX = "ark_dev_";
const PREFIX_DISPLAY_LENGTH = TOKEN_PREFIX.length + 6;

export interface GeneratedDeviceToken {
  /** Shown once at registration, then unrecoverable. */
  token: string;
  tokenHash: string;
  tokenPrefix: string;
}

export function generateDeviceToken(): GeneratedDeviceToken {
  // 32 bytes of CSPRNG output, base64url encoded — comfortably beyond brute
  // force, and safe to paste into a firmware header without escaping.
  const token = `${TOKEN_PREFIX}${randomBytes(32).toString("base64url")}`;
  return {
    token,
    tokenHash: hashDeviceToken(token),
    tokenPrefix: token.slice(0, PREFIX_DISPLAY_LENGTH),
  };
}

export function hashDeviceToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

export type DeviceRecord = typeof monitorDevice.$inferSelect;

export type DeviceAuthResult =
  | { ok: true; device: DeviceRecord }
  | { ok: false; status: number; error: string };

/**
 * Authenticate a device from its Authorization header.
 *
 * The hash lookup is by unique index, so this is a single indexed read. The
 * constant-time comparison afterwards is belt and braces — the index already
 * decides the match — but it costs nothing and keeps the comparison honest if
 * the lookup is ever loosened.
 */
export async function authenticateDevice(
  authorizationHeader: string | null,
): Promise<DeviceAuthResult> {
  if (!authorizationHeader?.startsWith("Bearer ")) {
    return { ok: false, status: 401, error: "Missing device token" };
  }

  const token = authorizationHeader.slice(7).trim();
  if (!token.startsWith(TOKEN_PREFIX)) {
    return { ok: false, status: 401, error: "Invalid device token" };
  }

  const hash = hashDeviceToken(token);

  const device = await db.query.monitorDevice.findFirst({
    where: eq(monitorDevice.tokenHash, hash),
  });

  if (!device) {
    return { ok: false, status: 401, error: "Invalid device token" };
  }

  const a = Buffer.from(device.tokenHash, "hex");
  const b = Buffer.from(hash, "hex");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return { ok: false, status: 401, error: "Invalid device token" };
  }

  if (device.status !== "active") {
    return { ok: false, status: 401, error: "This device has been revoked" };
  }

  if (!device.enabled) {
    // Distinct from revoked: the token is still valid, the lab has simply
    // paused this device. The firmware backs off rather than retrying hard.
    return { ok: false, status: 423, error: "This device is disabled" };
  }

  return { ok: true, device };
}

/** Client address, for recording where a device reports from. */
export function clientIpFrom(headers: Headers): string | null {
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]!.trim();
  return headers.get("x-real-ip");
}
