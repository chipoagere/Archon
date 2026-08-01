/**
 * Tamper-evident audit chain.
 *
 * Every audit entry for an organization is linked to its predecessor by a
 * SHA-256 hash:
 *
 *     entryHash[n] = SHA256( previousHash[n] || canonical(entry[n]) )
 *     previousHash[n] = entryHash[n-1]        (null for the first entry)
 *
 * Consequences, which are the whole point:
 *
 *   - Editing a historical row changes its `entryHash`, so every later entry's
 *     `previousHash` no longer matches. Verification pinpoints the first break.
 *   - Deleting a row leaves a gap in `chainIndex` and breaks the link.
 *   - Inserting a backdated row cannot produce a valid chain without recomputing
 *     every subsequent hash, which is detectable against a previously exported
 *     chain head.
 *
 * This satisfies FDA 21 CFR Part 11 §11.10(e), which requires secure,
 * computer-generated, time-stamped audit trails that record operator entries
 * and actions and do not obscure previously recorded information, and supports
 * ISO/IEC 17025 §7.5 and §8.4 records requirements.
 *
 * Appends are serialized per organization with a Postgres transaction-level
 * advisory lock, so concurrent writers cannot fork the chain.
 */

import { createHash } from "crypto";
import { and, asc, desc, eq, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { auditLog } from "@/src/lib/db/schema";

/** Fields that participate in the hash. Order is fixed and must never change. */
export interface AuditPayload {
  id: string;
  organizationId: string;
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata: Record<string, unknown>;
  ipAddress: string | null;
  userAgent: string | null;
  timestamp: Date;
}

/**
 * Deterministic serialization. Object keys are sorted recursively so that two
 * logically identical records always produce byte-identical input to the hash,
 * regardless of JSON key ordering.
 */
export function canonicalize(value: unknown): string {
  if (value === null || value === undefined) return "null";
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`;

  if (typeof value === "object") {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
      .map(([k, v]) => `${JSON.stringify(k)}:${canonicalize(v)}`);
    return `{${entries.join(",")}}`;
  }

  return JSON.stringify(value);
}

/** Canonical string for one audit entry. Field order here is part of the format. */
export function canonicalEntry(payload: AuditPayload): string {
  return canonicalize({
    id: payload.id,
    organizationId: payload.organizationId,
    userId: payload.userId,
    action: payload.action,
    resourceType: payload.resourceType,
    resourceId: payload.resourceId,
    metadata: payload.metadata ?? {},
    ipAddress: payload.ipAddress,
    userAgent: payload.userAgent,
    timestamp: payload.timestamp,
  });
}

export function computeEntryHash(previousHash: string | null, payload: AuditPayload): string {
  return createHash("sha256")
    .update(previousHash ?? "GENESIS")
    .update("\n")
    .update(canonicalEntry(payload))
    .digest("hex");
}

/**
 * Stable 64-bit key for the per-organization advisory lock.
 * Postgres advisory locks take bigints, so we fold a SHA-256 of the org id.
 */
function advisoryLockKey(organizationId: string): bigint {
  const digest = createHash("sha256").update(organizationId).digest();
  // Take 63 bits to stay inside a signed bigint.
  return digest.readBigUInt64BE(0) & 0x7fffffffffffffffn;
}

export interface AppendAuditParams {
  organizationId: string;
  userId: string;
  action: string;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string | null;
  userAgent?: string | null;
}

/**
 * Append one entry to an organization's audit chain.
 *
 * Throws only on programmer error. Storage failures are surfaced to the caller,
 * which decides whether the originating operation should fail — for regulated
 * actions it should.
 */
export async function appendAuditEntry(params: AppendAuditParams): Promise<{
  id: string;
  chainIndex: number;
  entryHash: string;
}> {
  const id = crypto.randomUUID();
  const timestamp = new Date();

  return await db.transaction(async (tx) => {
    // Serialize appends for this organization so two concurrent writers cannot
    // both read the same chain head and produce a fork.
    await tx.execute(sql`SELECT pg_advisory_xact_lock(${advisoryLockKey(params.organizationId)})`);

    const [head] = await tx
      .select({ chainIndex: auditLog.chainIndex, entryHash: auditLog.entryHash })
      .from(auditLog)
      .where(eq(auditLog.organizationId, params.organizationId))
      .orderBy(desc(auditLog.chainIndex))
      .limit(1);

    const previousHash = head?.entryHash ?? null;
    const chainIndex = (head?.chainIndex ?? 0) + 1;

    const payload: AuditPayload = {
      id,
      organizationId: params.organizationId,
      userId: params.userId,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      metadata: params.metadata ?? {},
      ipAddress: params.ipAddress ?? null,
      userAgent: params.userAgent ?? null,
      timestamp,
    };

    const entryHash = computeEntryHash(previousHash, payload);

    await tx.insert(auditLog).values({
      id,
      organizationId: params.organizationId,
      userId: params.userId,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      metadata: params.metadata ?? {},
      ipAddress: payload.ipAddress,
      userAgent: payload.userAgent,
      timestamp,
      previousHash,
      entryHash,
      chainIndex,
    });

    return { id, chainIndex, entryHash };
  });
}

// ──────────────────────────────────────────────────────────────────────────────
// Verification
// ──────────────────────────────────────────────────────────────────────────────

export type ChainBreakKind =
  | "HASH_MISMATCH"
  | "BROKEN_LINK"
  | "MISSING_INDEX"
  | "UNCHAINED_ENTRY";

export interface ChainBreak {
  kind: ChainBreakKind;
  chainIndex: number | null;
  entryId: string | null;
  timestamp: Date | null;
  detail: string;
}

export interface ChainVerification {
  valid: boolean;
  totalEntries: number;
  verifiedEntries: number;
  /** Hash of the most recent entry — publish or archive this to pin the trail. */
  head: string | null;
  headIndex: number | null;
  firstEntryAt: Date | null;
  lastEntryAt: Date | null;
  breaks: ChainBreak[];
  checkedAt: Date;
}

/**
 * Recompute the entire chain for an organization and report any break.
 *
 * Runs in a single pass over entries ordered by `chainIndex`. For a lab with
 * hundreds of thousands of entries this is still a sequential scan of one
 * index, which is acceptable for an on-demand integrity check.
 */
export async function verifyAuditChain(organizationId: string): Promise<ChainVerification> {
  const entries = await db
    .select({
      id: auditLog.id,
      organizationId: auditLog.organizationId,
      userId: auditLog.userId,
      action: auditLog.action,
      resourceType: auditLog.resourceType,
      resourceId: auditLog.resourceId,
      metadata: auditLog.metadata,
      ipAddress: auditLog.ipAddress,
      userAgent: auditLog.userAgent,
      timestamp: auditLog.timestamp,
      previousHash: auditLog.previousHash,
      entryHash: auditLog.entryHash,
      chainIndex: auditLog.chainIndex,
    })
    .from(auditLog)
    .where(eq(auditLog.organizationId, organizationId))
    .orderBy(asc(auditLog.chainIndex));

  const breaks: ChainBreak[] = [];
  let previousHash: string | null = null;
  let expectedIndex = 1;
  let verified = 0;

  for (const entry of entries) {
    // Entries written before the chain existed carry no hash. They are reported
    // as unchained rather than as tampering — the distinction matters to an
    // assessor reviewing a system that was upgraded mid-life.
    if (entry.entryHash === null || entry.chainIndex === null) {
      breaks.push({
        kind: "UNCHAINED_ENTRY",
        chainIndex: entry.chainIndex,
        entryId: entry.id,
        timestamp: entry.timestamp,
        detail: "Entry predates audit chaining and carries no hash.",
      });
      continue;
    }

    if (entry.chainIndex !== expectedIndex) {
      breaks.push({
        kind: "MISSING_INDEX",
        chainIndex: entry.chainIndex,
        entryId: entry.id,
        timestamp: entry.timestamp,
        detail: `Expected chain index ${expectedIndex} but found ${entry.chainIndex}. ${
          entry.chainIndex > expectedIndex
            ? `${entry.chainIndex - expectedIndex} entr${entry.chainIndex - expectedIndex === 1 ? "y has" : "ies have"} been removed.`
            : "Duplicate or out-of-order entry."
        }`,
      });
      expectedIndex = entry.chainIndex;
    }

    if (entry.previousHash !== previousHash) {
      breaks.push({
        kind: "BROKEN_LINK",
        chainIndex: entry.chainIndex,
        entryId: entry.id,
        timestamp: entry.timestamp,
        detail:
          "This entry does not link to the preceding entry. A record before this point was altered or removed.",
      });
    }

    const recomputed = computeEntryHash(entry.previousHash, {
      id: entry.id,
      organizationId: entry.organizationId!,
      userId: entry.userId,
      action: entry.action,
      resourceType: entry.resourceType,
      resourceId: entry.resourceId,
      metadata: (entry.metadata ?? {}) as Record<string, unknown>,
      ipAddress: entry.ipAddress,
      userAgent: entry.userAgent,
      timestamp: entry.timestamp,
    });

    if (recomputed !== entry.entryHash) {
      breaks.push({
        kind: "HASH_MISMATCH",
        chainIndex: entry.chainIndex,
        entryId: entry.id,
        timestamp: entry.timestamp,
        detail: "The contents of this entry have been modified since it was written.",
      });
    } else {
      verified++;
    }

    previousHash = entry.entryHash;
    expectedIndex++;
  }

  const chained = entries.filter((e) => e.entryHash !== null);
  const last = chained.at(-1);

  return {
    valid: breaks.length === 0,
    totalEntries: entries.length,
    verifiedEntries: verified,
    head: last?.entryHash ?? null,
    headIndex: last?.chainIndex ?? null,
    firstEntryAt: entries[0]?.timestamp ?? null,
    lastEntryAt: entries.at(-1)?.timestamp ?? null,
    breaks,
    checkedAt: new Date(),
  };
}

/**
 * Current chain head without full verification — cheap, used when stamping an
 * evidence pack so the pack records what the trail looked like at export time.
 */
export async function getChainHead(
  organizationId: string,
): Promise<{ head: string | null; index: number | null }> {
  const [row] = await db
    .select({ entryHash: auditLog.entryHash, chainIndex: auditLog.chainIndex })
    .from(auditLog)
    .where(and(eq(auditLog.organizationId, organizationId), sql`${auditLog.entryHash} IS NOT NULL`))
    .orderBy(desc(auditLog.chainIndex))
    .limit(1);

  return { head: row?.entryHash ?? null, index: row?.chainIndex ?? null };
}
