import "dotenv/config";
import { Pool } from "pg";
import { drizzle } from "drizzle-orm/node-postgres";
import * as schema from "./schema";

/**
 * Connection pooling.
 *
 * A long-lived server wants one generous pool. Serverless wants the opposite:
 * every concurrent invocation is its own process with its own pool, so a
 * default-sized pool multiplied by the number of warm lambdas exhausts the
 * database's connection limit — which surfaces as requests that hang or fail
 * with "too many clients", not as an obvious configuration error.
 *
 * The module-level cache keeps the pool across hot reloads in dev and across
 * invocations that reuse a warm lambda.
 */
const isServerless = !!process.env.VERCEL;

const globalForDb = globalThis as unknown as { __archonPool?: Pool };

const pool =
  globalForDb.__archonPool ??
  new Pool({
    connectionString: process.env.DATABASE_URL!,
    // Small, but never 1. A transaction holds its client for its whole
    // lifetime, so a single-connection pool deadlocks the moment anything
    // queries the pool while a transaction is open — it waits for a client that
    // cannot be released until the waiter returns, then fails on the connection
    // timeout. Better-Auth's sign-up does exactly this.
    max: isServerless ? 5 : 10,
    idleTimeoutMillis: isServerless ? 10_000 : 30_000,
    connectionTimeoutMillis: 10_000,
  });

globalForDb.__archonPool = pool;

// A pool that throws on an idle client's error takes the whole process with it.
// Log and let the pool replace the connection instead.
pool.on("error", (error) => {
  console.error("[Archon] Idle database client error:", error.message);
});

export const db = drizzle(pool, { schema });
