/**
 * Outbound request guard.
 *
 * Webhook and connector URLs are supplied by users. Without validation, an
 * organization admin can point a webhook at `http://169.254.169.254/` or at
 * `http://localhost:5432` and use Archon as a proxy into the network the
 * server sits in — the classic server-side request forgery.
 *
 * The check resolves DNS before connecting so that a hostname pointing at a
 * private address is rejected on its resolved address, not merely on its
 * spelling.
 */

import { lookup } from "dns/promises";
import net from "net";
import { env } from "@/src/lib/env";

export interface UrlCheck {
  ok: boolean;
  reason?: string;
  /** Resolved addresses, so the caller can pin the connection if it wishes. */
  addresses?: string[];
}

/** Hostnames that always denote the local machine. */
const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "ip6-localhost",
  "ip6-loopback",
  // Cloud instance metadata services — the highest-value SSRF target.
  "metadata.google.internal",
  "metadata.goog",
  "instance-data",
]);

function isPrivateIPv4(ip: string): boolean {
  const parts = ip.split(".").map(Number);
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n))) return true;
  const [a, b] = parts;

  if (a === 0) return true;                        // 0.0.0.0/8 "this network"
  if (a === 10) return true;                       // private
  if (a === 127) return true;                      // loopback
  if (a === 169 && b === 254) return true;         // link-local, incl. cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true;         // private
  if (a === 192 && b === 0) return true;           // IETF protocol assignments
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a === 100 && b >= 64 && b <= 127) return true;    // carrier-grade NAT
  if (a >= 224) return true;                       // multicast and reserved

  return false;
}

function isPrivateIPv6(ip: string): boolean {
  const addr = ip.toLowerCase().replace(/^\[|\]$/g, "");

  if (addr === "::" || addr === "::1") return true;         // unspecified, loopback
  if (addr.startsWith("fe80")) return true;                 // link-local
  if (addr.startsWith("fc") || addr.startsWith("fd")) return true; // unique local
  if (addr.startsWith("ff")) return true;                   // multicast

  // IPv4-mapped (::ffff:a.b.c.d) — evaluate the embedded IPv4 address.
  const mapped = addr.match(/::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (mapped) return isPrivateIPv4(mapped[1]);

  return false;
}

export function isPrivateAddress(ip: string): boolean {
  const version = net.isIP(ip);
  if (version === 4) return isPrivateIPv4(ip);
  if (version === 6) return isPrivateIPv6(ip);
  return true; // Not a valid literal address — reject.
}

/**
 * Validate a user-supplied outbound URL.
 *
 * Enforces, in order: parseable URL, https/http scheme, no credentials in the
 * URL, an allowlist if one is configured, no obviously-local hostname, and
 * finally that every resolved address is publicly routable.
 */
export async function assertSafeOutboundUrl(rawUrl: string): Promise<UrlCheck> {
  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "Not a valid URL." };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, reason: `Unsupported scheme "${url.protocol}". Use https.` };
  }

  if (env.isProduction && url.protocol === "http:") {
    return { ok: false, reason: "Webhook endpoints must use https in production." };
  }

  if (url.username || url.password) {
    return { ok: false, reason: "Credentials embedded in the URL are not permitted." };
  }

  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");

  // An explicit allowlist, when configured, is the whole policy.
  if (env.WEBHOOK_ALLOWED_HOSTS.length > 0) {
    const permitted = env.WEBHOOK_ALLOWED_HOSTS.some(
      (allowed) => hostname === allowed || hostname.endsWith(`.${allowed}`),
    );
    if (!permitted) {
      return {
        ok: false,
        reason: `Host "${hostname}" is not in this deployment's webhook allowlist.`,
      };
    }
    return { ok: true };
  }

  if (env.WEBHOOK_ALLOW_PRIVATE_NETWORK) {
    return { ok: true };
  }

  if (BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith(".local") || hostname.endsWith(".internal")) {
    return { ok: false, reason: "Requests to internal hostnames are not permitted." };
  }

  // A bare IP literal is checked directly.
  if (net.isIP(hostname)) {
    if (isPrivateAddress(hostname)) {
      return { ok: false, reason: "Requests to private or reserved IP ranges are not permitted." };
    }
    return { ok: true, addresses: [hostname] };
  }

  // Otherwise resolve and check every address the name maps to.
  try {
    const resolved = await lookup(hostname, { all: true });
    if (!resolved.length) {
      return { ok: false, reason: `Could not resolve "${hostname}".` };
    }

    for (const { address } of resolved) {
      if (isPrivateAddress(address)) {
        return {
          ok: false,
          reason: `"${hostname}" resolves to a private address (${address}), which is not permitted.`,
        };
      }
    }

    return { ok: true, addresses: resolved.map((r) => r.address) };
  } catch {
    return { ok: false, reason: `Could not resolve "${hostname}".` };
  }
}
