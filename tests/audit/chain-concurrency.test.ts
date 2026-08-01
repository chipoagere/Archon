/**
 * 7. Concurrency.
 *
 * `appendAuditEntry` reads the chain head and then writes an entry linked to
 * it. Without serialisation, two writers can read the same head and produce a
 * fork: two entries at the same index, each claiming the same predecessor, with
 * one of them silently unlinked from the trail that follows.
 *
 * The implementation guards this with `pg_advisory_xact_lock` keyed on the
 * organization id. This test fires simultaneous appends and asserts the four
 * properties that hold if — and only if — that lock works.
 */

import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/src/lib/db";
import { auditLog } from "@/src/lib/db/schema";
import { eq, asc } from "drizzle-orm";
import { appendAuditEntry, verifyAuditChain } from "@/src/lib/audit/chain";
import { cleanupOrg, createTestOrg, type TestOrg } from "../helpers/audit-fixture";

const WRITERS = 50;

describe("7. concurrent appends", () => {
  let org: TestOrg;

  beforeEach(async () => {
    org = await createTestOrg("concurrency");
  });

  afterEach(async () => {
    await cleanupOrg(org);
  });

  it("50 simultaneous appends produce no fork, no duplicate index, and a valid chain", async () => {
    const results = await Promise.all(
      Array.from({ length: WRITERS }, (_, i) =>
        appendAuditEntry({
          organizationId: org.orgId,
          userId: org.userId,
          action: "CREATE",
          resourceType: "SAMPLE",
          resourceId: `concurrent-${i}`,
          metadata: { writer: i },
        }),
      ),
    );

    expect(results).toHaveLength(WRITERS);

    // (a) Exactly one entry per writer.
    const rows = await db
      .select()
      .from(auditLog)
      .where(eq(auditLog.organizationId, org.orgId))
      .orderBy(asc(auditLog.chainIndex));

    expect(rows).toHaveLength(WRITERS);

    // (b) Chain indexes are exactly 1..50 — no duplicates, no gaps.
    const indexes = rows.map((r) => r.chainIndex);
    expect(indexes).toEqual(Array.from({ length: WRITERS }, (_, i) => i + 1));
    expect(new Set(indexes).size).toBe(WRITERS);

    // (c) No fork: every previousHash is claimed by at most one entry, and the
    //     genesis link appears exactly once. A fork shows up here as two rows
    //     sharing a previousHash.
    const previousHashes = rows.map((r) => r.previousHash);
    expect(new Set(previousHashes).size).toBe(WRITERS);
    expect(previousHashes.filter((h) => h === null)).toHaveLength(1);
    expect(rows[0].previousHash).toBeNull();

    // Every entry hash is unique too — no writer reproduced another's hash.
    expect(new Set(rows.map((r) => r.entryHash)).size).toBe(WRITERS);

    // (d) The chain verifies end to end.
    const result = await verifyAuditChain(org.orgId);
    expect(result.valid).toBe(true);
    expect(result.breaks).toEqual([]);
    expect(result.totalEntries).toBe(WRITERS);
    expect(result.verifiedEntries).toBe(WRITERS);
    expect(result.headIndex).toBe(WRITERS);

    // Each returned hash matches the row that was actually persisted.
    const byId = new Map(rows.map((r) => [r.id, r]));
    for (const r of results) {
      expect(byId.get(r.id)?.entryHash).toBe(r.entryHash);
      expect(byId.get(r.id)?.chainIndex).toBe(r.chainIndex);
    }
  });

  it("concurrent appends across two organizations do not interleave chains", async () => {
    const other = await createTestOrg("concurrency-b");

    try {
      await Promise.all([
        ...Array.from({ length: 25 }, (_, i) =>
          appendAuditEntry({
            organizationId: org.orgId,
            userId: org.userId,
            action: "CREATE",
            resourceType: "SAMPLE",
            resourceId: `a-${i}`,
          }),
        ),
        ...Array.from({ length: 25 }, (_, i) =>
          appendAuditEntry({
            organizationId: other.orgId,
            userId: other.userId,
            action: "CREATE",
            resourceType: "SAMPLE",
            resourceId: `b-${i}`,
          }),
        ),
      ]);

      const a = await verifyAuditChain(org.orgId);
      const b = await verifyAuditChain(other.orgId);

      expect(a.valid).toBe(true);
      expect(b.valid).toBe(true);
      expect(a.totalEntries).toBe(25);
      expect(b.totalEntries).toBe(25);
      expect(a.headIndex).toBe(25);
      expect(b.headIndex).toBe(25);
    } finally {
      await cleanupOrg(other);
    }
  });
});
