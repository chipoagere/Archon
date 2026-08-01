/**
 * Test fixture for the audit chain.
 *
 * Every helper here uses the real production code path where one exists —
 * `appendAuditEntry` for seeding, `computeEntryHash` for the bulk seeder — so a
 * test can never pass because the fixture and the implementation share a bug
 * that a reimplementation would have hidden.
 *
 * Tamper helpers write raw SQL deliberately. The threat model is an actor with
 * direct database access, so simulating it through the ORM's typed API would be
 * testing the wrong thing.
 */

import { randomUUID } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { auditLog, member, organization, user as userTable } from "@/src/lib/db/schema";
import {
  appendAuditEntry,
  computeEntryHash,
  type AuditPayload,
} from "@/src/lib/audit/chain";

export interface TestOrg {
  orgId: string;
  userId: string;
  slug: string;
}

/** Marks every row this suite creates, so cleanup can find them all. */
const TEST_PREFIX = "chaintest";

export async function createTestOrg(label: string): Promise<TestOrg> {
  const suffix = randomUUID().slice(0, 8);
  const orgId = `${TEST_PREFIX}-org-${label}-${suffix}`;
  const userId = `${TEST_PREFIX}-user-${label}-${suffix}`;
  const slug = `${TEST_PREFIX}-${label}-${suffix}`;

  await db.insert(userTable).values({
    id: userId,
    name: `Chain Test ${label}`,
    email: `${slug}@chaintest.invalid`,
    emailVerified: true,
  });

  await db.insert(organization).values({
    id: orgId,
    name: `Chain Test Org ${label}`,
    slug,
    createdAt: new Date(),
  });

  await db.insert(member).values({
    id: `${TEST_PREFIX}-member-${label}-${suffix}`,
    organizationId: orgId,
    userId,
    role: "owner",
    createdAt: new Date(),
  });

  return { orgId, userId, slug };
}

/**
 * Seed `count` entries through the real append path, one transaction each.
 * This is the honest seeder: it exercises the advisory lock and the head read.
 */
export async function seedChain(org: TestOrg, count: number): Promise<void> {
  for (let i = 1; i <= count; i++) {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: i % 3 === 0 ? "UPDATE" : i % 3 === 1 ? "CREATE" : "VIEW",
      resourceType: "NOTEBOOK",
      resourceId: `resource-${i}`,
      metadata: { sequence: i, note: `seeded entry ${i}`, nested: { depth: { level: i } } },
      ipAddress: "10.0.4.17",
      userAgent: "vitest",
    });
  }
}

/**
 * Bulk seeder for the performance test. Hashes are computed with the real
 * `computeEntryHash`, so the resulting chain is genuine and verifies — it is
 * only the transaction-per-entry overhead that is skipped.
 */
export async function bulkSeedChain(org: TestOrg, count: number, batchSize = 2000): Promise<void> {
  let previousHash: string | null = null;
  const base = Date.now() - count * 1000;
  let batch: (typeof auditLog.$inferInsert)[] = [];

  for (let i = 1; i <= count; i++) {
    const id = randomUUID();
    const timestamp = new Date(base + i * 1000);
    const metadata = { sequence: i };

    const payload: AuditPayload = {
      id,
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE",
      resourceType: "SAMPLE",
      resourceId: `bulk-${i}`,
      metadata,
      ipAddress: null,
      userAgent: null,
      timestamp,
    };

    const entryHash = computeEntryHash(previousHash, payload);

    batch.push({
      id,
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE",
      resourceType: "SAMPLE",
      resourceId: `bulk-${i}`,
      metadata,
      ipAddress: null,
      userAgent: null,
      timestamp,
      previousHash,
      entryHash,
      chainIndex: i,
    });

    previousHash = entryHash;

    if (batch.length >= batchSize) {
      await db.insert(auditLog).values(batch);
      batch = [];
    }
  }

  if (batch.length) await db.insert(auditLog).values(batch);
}

// ──────────────────────────────────────────────────────────────────────────────
// Reading
// ──────────────────────────────────────────────────────────────────────────────

export type ChainRow = typeof auditLog.$inferSelect;

/**
 * Typed read. Uses drizzle rather than `SELECT *` on purpose: the raw driver
 * returns snake_case columns, so `row.entryHash` would silently be `undefined`
 * and a test built on it would assert against nothing.
 */
export async function getEntryAt(orgId: string, chainIndex: number): Promise<ChainRow> {
  const [row] = await db
    .select()
    .from(auditLog)
    .where(and(eq(auditLog.organizationId, orgId), eq(auditLog.chainIndex, chainIndex)));

  if (!row) throw new Error(`No entry at chain index ${chainIndex} for ${orgId}`);
  return row;
}

export async function countEntries(orgId: string): Promise<number> {
  const rows = await db.execute<{ n: string }>(
    sql`SELECT count(*)::text AS n FROM audit_log WHERE organization_id = ${orgId}`,
  );
  return Number(rows.rows[0].n);
}

// ──────────────────────────────────────────────────────────────────────────────
// Tampering — raw SQL, simulating an actor with database access
// ──────────────────────────────────────────────────────────────────────────────

/** Change one field on one entry. Hash columns are left exactly as written. */
export async function tamperField(
  orgId: string,
  chainIndex: number,
  newAction: string,
): Promise<void> {
  await db.execute(
    sql`UPDATE audit_log SET action = ${newAction}
        WHERE organization_id = ${orgId} AND chain_index = ${chainIndex}`,
  );
}

export async function deleteEntry(orgId: string, chainIndex: number): Promise<void> {
  await db.execute(
    sql`DELETE FROM audit_log WHERE organization_id = ${orgId} AND chain_index = ${chainIndex}`,
  );
}

/**
 * Swap the positions of two adjacent entries by exchanging their chain indexes.
 * A unique index on (organization_id, chain_index) forces the parking step.
 */
export async function swapAdjacent(orgId: string, a: number, b: number): Promise<void> {
  const park = -1;
  await db.execute(
    sql`UPDATE audit_log SET chain_index = ${park}
        WHERE organization_id = ${orgId} AND chain_index = ${a}`,
  );
  await db.execute(
    sql`UPDATE audit_log SET chain_index = ${a}
        WHERE organization_id = ${orgId} AND chain_index = ${b}`,
  );
  await db.execute(
    sql`UPDATE audit_log SET chain_index = ${b}
        WHERE organization_id = ${orgId} AND chain_index = ${park}`,
  );
}

/**
 * Mutate an entry and then correctly recompute the hash chain from that point
 * to the end — the full insider rewrite. Uses the production hash function,
 * because an attacker with the source would do exactly that.
 */
export async function rewriteDownstream(
  orgId: string,
  fromIndex: number,
  mutate: (row: ChainRow) => Partial<ChainRow>,
): Promise<void> {
  let previousHash: string | null =
    fromIndex > 1 ? (await getEntryAt(orgId, fromIndex - 1)).entryHash : null;

  const rows = await db
    .select()
    .from(auditLog)
    .where(eq(auditLog.organizationId, orgId))
    .orderBy(auditLog.chainIndex);

  for (const row of rows) {
    if (row.chainIndex === null || row.chainIndex < fromIndex) continue;

    const patched = { ...row, ...(row.chainIndex === fromIndex ? mutate(row) : {}) };

    const entryHash = computeEntryHash(previousHash, {
      id: patched.id,
      organizationId: patched.organizationId!,
      userId: patched.userId,
      action: patched.action,
      resourceType: patched.resourceType,
      resourceId: patched.resourceId,
      metadata: (patched.metadata ?? {}) as Record<string, unknown>,
      ipAddress: patched.ipAddress,
      userAgent: patched.userAgent,
      timestamp: patched.timestamp,
    });

    await db
      .update(auditLog)
      .set({
        action: patched.action,
        metadata: patched.metadata,
        previousHash,
        entryHash,
      })
      .where(eq(auditLog.id, row.id));

    previousHash = entryHash;
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Cleanup
// ──────────────────────────────────────────────────────────────────────────────

/** audit_log references organization with ON DELETE RESTRICT, so it goes first. */
export async function cleanupOrg(org: TestOrg): Promise<void> {
  await db.delete(auditLog).where(eq(auditLog.organizationId, org.orgId));
  await db.delete(member).where(eq(member.organizationId, org.orgId));
  await db.delete(organization).where(eq(organization.id, org.orgId));
  await db.delete(userTable).where(eq(userTable.id, org.userId));
}

/** Sweeps anything a crashed run left behind. */
export async function cleanupAllTestData(): Promise<void> {
  await db.execute(sql`DELETE FROM audit_log WHERE organization_id LIKE ${TEST_PREFIX + "-org-%"}`);
  await db.execute(sql`DELETE FROM member WHERE organization_id LIKE ${TEST_PREFIX + "-org-%"}`);
  await db.execute(sql`DELETE FROM organization WHERE id LIKE ${TEST_PREFIX + "-org-%"}`);
  await db.execute(sql`DELETE FROM "user" WHERE id LIKE ${TEST_PREFIX + "-user-%"}`);
}
