/**
 * The one way Archon talks to somebody else's system.
 *
 * Every outbound connector request goes through `connectorFetch`. Having a
 * single chokepoint is the same argument as `src/lib/auth/access.ts` being the
 * only authorization decision: a guard that can be bypassed by writing `fetch`
 * somewhere else is not a guard, it is a convention.
 *
 * What this enforces:
 *
 *   SSRF        — the URL is resolved and checked before the socket opens, and
 *                 re-checked on every redirect hop, because a permitted host
 *                 can redirect to 169.254.169.254 and a check that only looks
 *                 at the first URL will follow it there.
 *   Timeouts    — a laboratory instrument server that accepts a connection and
 *                 never answers must not hold a compliance sweep open.
 *   Size caps   — the response is read to a bounded length. Probes look at
 *                 configuration, which is small; nothing here should ever pull
 *                 a gigabyte into memory.
 *   Redaction   — credentials never reach a log line.
 *
 * ## On-premise systems
 *
 * The SSRF guard rejects private address space, which is right for webhooks
 * and wrong for this. The LIMS a laboratory wants to connect is almost always
 * at 192.168.x.x on the bench network — for an air-gapped, self-hosted product
 * the private address *is* the normal case.
 *
 * So private-network access is a per-connector flag rather than a global one.
 * An administrator turns it on for the one system that needs it, having said
 * where it lives, and every other connector keeps the strict default. The flag
 * widens exactly one connector's reach and is recorded on the connector row
 * where an assessor can see it.
 */

import { assertSafeOutboundUrl } from "@/src/lib/security/ssrf";
import { lookup } from "dns/promises";
import net from "net";
import type { ConnectorAuth } from "@/src/lib/db/schema";

/** Nothing a probe reads is large. Anything bigger is a misconfiguration. */
const MAX_RESPONSE_BYTES = 512 * 1024;
const DEFAULT_TIMEOUT_MS = 15_000;
const MAX_REDIRECTS = 3;

export interface ConnectorRequest {
  baseUrl: string;
  path?: string;
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  auth: ConnectorAuth;
  headers?: Record<string, string>;
  query?: Record<string, string>;
  body?: unknown;
  timeoutMs?: number;
  /** Permit private/loopback addresses for this request. Off by default. */
  allowPrivateNetwork?: boolean;
}

export interface ConnectorResponse {
  ok: boolean;
  status: number | null;
  /** Parsed JSON when the response was JSON, otherwise null. */
  json: unknown;
  /** Response text, truncated to the size cap. */
  text: string;
  headers: Record<string, string>;
  /** Total round trip, useful for spotting a system that is merely slow. */
  durationMs: number;
  /** Set when the request never completed — DNS, TLS, timeout, SSRF refusal. */
  error: string | null;
  /** True when the request was refused before any socket was opened. */
  blocked: boolean;
}

/** Build the auth headers for a request. The only place secrets are applied. */
export function buildAuthHeaders(auth: ConnectorAuth): Record<string, string> {
  switch (auth.type) {
    case "bearer":
      return { Authorization: `Bearer ${auth.token}` };
    case "api_key":
      return { [auth.headerName]: auth.value };
    case "basic":
      return {
        Authorization: `Basic ${Buffer.from(`${auth.username}:${auth.password}`).toString("base64")}`,
      };
    case "none":
    default:
      return {};
  }
}

/**
 * Header names whose values must never be written to a log or returned to a
 * browser. Matched case-insensitively against the whole set of request headers.
 */
const SECRET_HEADERS = new Set([
  "authorization",
  "proxy-authorization",
  "cookie",
  "x-api-key",
  "api-key",
  "x-auth-token",
  "x-access-token",
  "token",
]);

/** Copy headers with secret values replaced, for logging. */
export function redactHeaders(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).map(([k, v]) => [
      k,
      SECRET_HEADERS.has(k.toLowerCase()) ? "[redacted]" : v,
    ]),
  );
}

/**
 * Check one URL against the outbound policy.
 *
 * With `allowPrivateNetwork` the public-address requirement is dropped, but the
 * rest still applies: the scheme must be http(s) and credentials must not be
 * embedded in the URL. Loosening "which network" should not also loosen
 * "which protocol".
 */
async function checkUrl(
  rawUrl: string,
  allowPrivateNetwork: boolean,
): Promise<{ ok: boolean; reason?: string }> {
  if (!allowPrivateNetwork) {
    return await assertSafeOutboundUrl(rawUrl);
  }

  let url: URL;
  try {
    url = new URL(rawUrl);
  } catch {
    return { ok: false, reason: "Not a valid URL." };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return { ok: false, reason: `Unsupported scheme "${url.protocol}".` };
  }
  if (url.username || url.password) {
    return { ok: false, reason: "Credentials embedded in the URL are not permitted." };
  }

  // Even on the permissive path, refuse the cloud metadata endpoints. No
  // laboratory instrument lives at 169.254.169.254, and an administrator
  // ticking "this system is on our network" is not asking to hand out the
  // deployment's own cloud role.
  const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
  if (hostname === "169.254.169.254" || hostname === "metadata.google.internal") {
    return { ok: false, reason: "The cloud metadata endpoint is never permitted." };
  }
  if (!net.isIP(hostname)) {
    try {
      const resolved = await lookup(hostname, { all: true });
      for (const { address } of resolved) {
        if (address.startsWith("169.254.")) {
          return { ok: false, reason: "Link-local addresses are never permitted." };
        }
      }
    } catch {
      return { ok: false, reason: `Could not resolve "${hostname}".` };
    }
  } else if (hostname.startsWith("169.254.")) {
    return { ok: false, reason: "Link-local addresses are never permitted." };
  }

  return { ok: true };
}

/** Read a response body to at most `MAX_RESPONSE_BYTES`, then stop. */
async function readCapped(res: Response): Promise<string> {
  const body = res.body;
  if (!body) return "";

  const reader = body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      total += value.byteLength;
      if (total > MAX_RESPONSE_BYTES) {
        chunks.push(value.slice(0, value.byteLength - (total - MAX_RESPONSE_BYTES)));
        await reader.cancel().catch(() => {});
        break;
      }
      chunks.push(value);
    }
  } catch {
    // A truncated body is still worth returning — a probe may only need the
    // first field of it.
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString("utf8");
}

/**
 * Perform one guarded request against a connected system.
 *
 * Never throws for a remote failure: a system being down, slow or hostile is an
 * ordinary outcome that a compliance probe must record rather than crash on.
 * The `error` field carries the reason.
 */
export async function connectorFetch(req: ConnectorRequest): Promise<ConnectorResponse> {
  const startedAt = Date.now();

  const base = req.baseUrl.replace(/\/$/, "");
  const path = req.path ? (req.path.startsWith("/") ? req.path : `/${req.path}`) : "";

  let target: string;
  try {
    const url = new URL(`${base}${path}`);
    for (const [k, v] of Object.entries(req.query ?? {})) {
      url.searchParams.set(k, v);
    }
    target = url.toString();
  } catch {
    return {
      ok: false,
      status: null,
      json: null,
      text: "",
      headers: {},
      durationMs: Date.now() - startedAt,
      error: "The connector's base URL and path do not form a valid URL.",
      blocked: true,
    };
  }

  const allowPrivate = req.allowPrivateNetwork ?? false;

  const headers: Record<string, string> = {
    Accept: "application/json",
    "User-Agent": "Archon-Compliance/1.0",
    ...(req.headers ?? {}),
    ...buildAuthHeaders(req.auth),
  };
  if (req.body !== undefined) headers["Content-Type"] = "application/json";

  let current = target;

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const verdict = await checkUrl(current, allowPrivate);
    if (!verdict.ok) {
      return {
        ok: false,
        status: null,
        json: null,
        text: "",
        headers: {},
        durationMs: Date.now() - startedAt,
        error: verdict.reason ?? "This URL is not permitted.",
        blocked: true,
      };
    }

    let res: Response;
    try {
      res = await fetch(current, {
        method: req.method ?? "GET",
        headers,
        body: req.body === undefined ? undefined : JSON.stringify(req.body),
        // Redirects are followed by hand so each hop is re-checked.
        redirect: "manual",
        signal: AbortSignal.timeout(req.timeoutMs ?? DEFAULT_TIMEOUT_MS),
      });
    } catch (error) {
      const message =
        error instanceof Error && error.name === "TimeoutError"
          ? `No response within ${(req.timeoutMs ?? DEFAULT_TIMEOUT_MS) / 1000}s.`
          : error instanceof Error
            ? error.message
            : "Network error.";
      return {
        ok: false,
        status: null,
        json: null,
        text: "",
        headers: {},
        durationMs: Date.now() - startedAt,
        error: message,
        blocked: false,
      };
    }

    // Follow the redirect manually so the next URL faces the same check.
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get("location");
      if (!location) break;
      try {
        current = new URL(location, current).toString();
      } catch {
        break;
      }
      if (hop === MAX_REDIRECTS) {
        return {
          ok: false,
          status: res.status,
          json: null,
          text: "",
          headers: {},
          durationMs: Date.now() - startedAt,
          error: "Too many redirects.",
          blocked: false,
        };
      }
      continue;
    }

    const text = await readCapped(res);

    let json: unknown = null;
    const contentType = res.headers.get("content-type") ?? "";
    if (contentType.includes("json") || text.trimStart().startsWith("{") || text.trimStart().startsWith("[")) {
      try {
        json = JSON.parse(text);
      } catch {
        json = null;
      }
    }

    return {
      ok: res.ok,
      status: res.status,
      json,
      text,
      headers: Object.fromEntries(res.headers.entries()),
      durationMs: Date.now() - startedAt,
      error: res.ok ? null : `HTTP ${res.status}`,
      blocked: false,
    };
  }

  return {
    ok: false,
    status: null,
    json: null,
    text: "",
    headers: {},
    durationMs: Date.now() - startedAt,
    error: "The request could not be completed.",
    blocked: false,
  };
}
