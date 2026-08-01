/**
 * In-process rate limiting.
 *
 * Archon deploys as a single Node process against a managed Postgres, with no
 * Redis in the stack. A fixed-window counter held in memory is therefore the
 * right trade: it costs nothing, adds no dependency, and stops the abuse this
 * application actually faces — credential stuffing against sign-in, password
 * reset flooding, and unbounded use of the AI assistant.
 *
 * Known limitation: counters are per-process. If you scale to multiple
 * instances behind a load balancer, effective limits multiply by the instance
 * count. Move this to a shared store before scaling horizontally.
 */

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

/** Bound memory even under a key-space flooding attempt. */
const MAX_BUCKETS = 50_000;
let lastSweep = Date.now();

function sweep(now: number): void {
  // Amortised cleanup — at most once every 60s, and always when oversized.
  if (now - lastSweep < 60_000 && buckets.size < MAX_BUCKETS) return;
  lastSweep = now;

  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }

  // If still oversized after expiry cleanup, drop the oldest entries.
  if (buckets.size >= MAX_BUCKETS) {
    const sorted = [...buckets.entries()].sort((a, b) => a[1].resetAt - b[1].resetAt);
    for (const [key] of sorted.slice(0, Math.floor(MAX_BUCKETS / 4))) {
      buckets.delete(key);
    }
  }
}

export interface RateLimitOptions {
  /** Maximum requests permitted within the window. */
  limit: number;
  /** Window length in milliseconds. */
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
  resetAt: number;
}

export async function checkRateLimit(
  key: string,
  options: RateLimitOptions,
): Promise<RateLimitResult> {
  const now = Date.now();
  sweep(now);

  const existing = buckets.get(key);

  if (!existing || existing.resetAt <= now) {
    const resetAt = now + options.windowMs;
    buckets.set(key, { count: 1, resetAt });
    return {
      allowed: true,
      remaining: options.limit - 1,
      retryAfterSeconds: 0,
      resetAt,
    };
  }

  existing.count += 1;
  const allowed = existing.count <= options.limit;

  return {
    allowed,
    remaining: Math.max(0, options.limit - existing.count),
    retryAfterSeconds: allowed ? 0 : Math.ceil((existing.resetAt - now) / 1000),
    resetAt: existing.resetAt,
  };
}

/** Clear a key early — used after a successful sign-in so one typo is not punished. */
export function resetRateLimit(key: string): void {
  buckets.delete(key);
}

/**
 * Best-effort client identifier for unauthenticated endpoints.
 * Trusts `x-forwarded-for` because Archon is expected to sit behind a reverse
 * proxy; if you expose it directly, the header is attacker-controlled.
 */
export function clientKey(headers: Headers, prefix: string): string {
  const ip =
    headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    headers.get("x-real-ip") ||
    "unknown";
  return `${prefix}:${ip}`;
}

/** Standard limits, named so call sites read as policy rather than magic numbers. */
export const LIMITS = {
  /** Sign-in and password reset — deliberately tight. */
  AUTH: { limit: 10, windowMs: 15 * 60_000 },
  /** Public API v1 per key. */
  API: { limit: 300, windowMs: 60_000 },
  /** AI assistant — each call has real monetary cost. */
  ASSISTANT: { limit: 30, windowMs: 60_000 },
  /** File ingestion. */
  UPLOAD: { limit: 60, windowMs: 60_000 },
  /** Expensive report generation. */
  EXPORT: { limit: 10, windowMs: 60_000 },
} as const;
