/**
 * Adversarial tests for the tamper-evident audit chain.
 *
 * The product's central claim is that a record cannot be altered, removed or
 * back-dated without the integrity report saying so and saying where. These
 * tests attack the chain the way an actor with direct database access would —
 * raw SQL, hash columns under the attacker's control — and assert both halves
 * of the claim: that verification fails, AND that the report names the right
 * entry.
 *
 * Nothing in `chain.ts` is modified to make these pass. Where the current
 * behaviour is weaker than the module's own documentation claims, the test
 * asserts the real behaviour and says so in a comment.
 */

import { randomUUID } from "node:crypto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { db } from "@/src/lib/db";
import { auditLog } from "@/src/lib/db/schema";
import {
  appendAuditEntry,
  computeEntryHash,
  verifyAuditChain,
} from "@/src/lib/audit/chain";
import {
  cleanupOrg,
  countEntries,
  createTestOrg,
  deleteEntry,
  getEntryAt,
  seedChain,
  swapAdjacent,
  tamperField,
  rewriteDownstream,
  type TestOrg,
} from "../helpers/audit-fixture";

const CHAIN_LENGTH = 200;
const TARGET = 47;

describe("audit chain — tamper detection", () => {
  let org: TestOrg;

  beforeEach(async () => {
    org = await createTestOrg("tamper");
    await seedChain(org, CHAIN_LENGTH);
  });

  afterEach(async () => {
    await cleanupOrg(org);
  });

  it("baseline: a freshly seeded 200-entry chain verifies clean", async () => {
    const result = await verifyAuditChain(org.orgId);

    expect(result.valid).toBe(true);
    expect(result.breaks).toEqual([]);
    expect(result.totalEntries).toBe(CHAIN_LENGTH);
    expect(result.verifiedEntries).toBe(CHAIN_LENGTH);
    expect(result.headIndex).toBe(CHAIN_LENGTH);
    expect(result.head).toMatch(/^[0-9a-f]{64}$/);
  });

  // ── 1 ───────────────────────────────────────────────────────────────────────
  it("1. field mutation: detects an in-place UPDATE and names the mutated entry", async () => {
    const victim = await getEntryAt(org.orgId, TARGET);
    await tamperField(org.orgId, TARGET, "DELETED_THE_EVIDENCE");

    const result = await verifyAuditChain(org.orgId);

    expect(result.valid).toBe(false);

    // The stored entry_hash was left untouched, so downstream links still
    // resolve. The only signal is the recomputation, and it fires on exactly
    // the mutated row — no false positives spraying down the rest of the chain.
    expect(result.breaks).toHaveLength(1);
    expect(result.breaks[0].kind).toBe("HASH_MISMATCH");
    expect(result.breaks[0].chainIndex).toBe(TARGET);
    expect(result.breaks[0].entryId).toBe(victim.id);

    expect(result.verifiedEntries).toBe(CHAIN_LENGTH - 1);
    expect(result.totalEntries).toBe(CHAIN_LENGTH);
  });

  // ── 2 ───────────────────────────────────────────────────────────────────────
  it("2. deletion: detects the gap and identifies where the removal occurred", async () => {
    const successor = await getEntryAt(org.orgId, TARGET + 1);
    await deleteEntry(org.orgId, TARGET);

    const result = await verifyAuditChain(org.orgId);

    expect(result.valid).toBe(false);
    expect(await countEntries(org.orgId)).toBe(CHAIN_LENGTH - 1);

    // Two independent signals fire on the successor: the index jumps, and its
    // previousHash points at a row that is no longer there. Both name entry 48,
    // which is the correct way to report a gap at 47 — the deleted row cannot
    // report on itself.
    expect(result.breaks).toHaveLength(2);

    const first = result.breaks[0];
    expect(first.kind).toBe("MISSING_INDEX");
    expect(first.chainIndex).toBe(TARGET + 1);
    expect(first.entryId).toBe(successor.id);
    expect(first.detail).toContain(`Expected chain index ${TARGET}`);
    expect(first.detail).toContain("has been removed");

    const second = result.breaks[1];
    expect(second.kind).toBe("BROKEN_LINK");
    expect(second.chainIndex).toBe(TARGET + 1);
    expect(second.entryId).toBe(successor.id);

    // Nothing after the gap is falsely implicated.
    expect(result.breaks.every((b) => b.chainIndex === TARGET + 1)).toBe(true);
  });

  // ── 3 ───────────────────────────────────────────────────────────────────────
  describe("3. back-dated insert", () => {
    it("detects a row inserted between 46 and 47 with no chain index", async () => {
      // A unique index on (organization_id, chain_index) means an attacker
      // cannot simply claim index 47 — it is taken. Inserting with a NULL index
      // and a timestamp that falls between 46 and 47 is the cheap attack.
      const before = await getEntryAt(org.orgId, TARGET - 1);
      const after = await getEntryAt(org.orgId, TARGET);
      const midpoint = new Date(
        (new Date(before.timestamp).getTime() + new Date(after.timestamp).getTime()) / 2,
      );

      const forgedId = randomUUID();
      await db.insert(auditLog).values({
        id: forgedId,
        organizationId: org.orgId,
        userId: org.userId,
        action: "APPROVE",
        resourceType: "NOTEBOOK",
        resourceId: "forged-approval",
        metadata: { forged: true },
        ipAddress: null,
        userAgent: null,
        timestamp: midpoint,
        previousHash: null,
        entryHash: null,
        chainIndex: null,
      });

      const result = await verifyAuditChain(org.orgId);

      expect(result.valid).toBe(false);
      expect(result.breaks).toHaveLength(1);
      expect(result.breaks[0].entryId).toBe(forgedId);

      // FINDING (not a failure): the forged row is reported as UNCHAINED_ENTRY,
      // whose detail text reads "Entry predates audit chaining and carries no
      // hash." That wording is correct for a system upgraded mid-life, but it
      // is the same wording an injected row receives — an assessor reading the
      // report cannot tell a legacy entry from a forgery. The insertion IS
      // detected; only its characterisation is ambiguous.
      expect(result.breaks[0].kind).toBe("UNCHAINED_ENTRY");
      expect(result.breaks[0].chainIndex).toBeNull();
    });

    it("does NOT detect a back-dated row appended at the end of the chain", async () => {
      // Ordering and linkage are both keyed on chain_index, never on timestamp.
      // An attacker who appends at index 201 with a correctly computed hash and
      // a timestamp from last month produces a chain that verifies clean.
      const head = await getEntryAt(org.orgId, CHAIN_LENGTH);
      const backdated = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const forgedId = randomUUID();

      const entryHash = computeEntryHash(head.entryHash, {
        id: forgedId,
        organizationId: org.orgId,
        userId: org.userId,
        action: "APPROVE",
        resourceType: "NOTEBOOK",
        resourceId: "forged-approval",
        metadata: {},
        ipAddress: null,
        userAgent: null,
        timestamp: backdated,
      });

      await db.insert(auditLog).values({
        id: forgedId,
        organizationId: org.orgId,
        userId: org.userId,
        action: "APPROVE",
        resourceType: "NOTEBOOK",
        resourceId: "forged-approval",
        metadata: {},
        ipAddress: null,
        userAgent: null,
        timestamp: backdated,
        previousHash: head.entryHash,
        entryHash,
        chainIndex: CHAIN_LENGTH + 1,
      });

      const result = await verifyAuditChain(org.orgId);

      // FINDING: current behaviour, asserted as-is. The chain enforces no
      // monotonicity between chain_index and timestamp, so a record can be
      // given any date the attacker likes as long as it is appended at the
      // head. `lastEntryAt` even reports the back-dated value, making the trail
      // look like it ends a month ago.
      expect(result.valid).toBe(true);
      expect(result.breaks).toEqual([]);
      expect(result.lastEntryAt!.getTime()).toBe(backdated.getTime());
      expect(result.lastEntryAt!.getTime()).toBeLessThan(
        new Date(head.timestamp).getTime(),
      );
    });
  });

  // ── 4 ───────────────────────────────────────────────────────────────────────
  it("4. reordering: detects two adjacent entries swapped in sequence", async () => {
    const at47 = await getEntryAt(org.orgId, TARGET);
    const at48 = await getEntryAt(org.orgId, TARGET + 1);

    await swapAdjacent(org.orgId, TARGET, TARGET + 1);

    const result = await verifyAuditChain(org.orgId);

    expect(result.valid).toBe(false);

    // chain_index is not an input to the entry hash, so relabelling produces no
    // HASH_MISMATCH. It is caught purely by linkage, which breaks in three
    // places: the swapped pair, and the first honest entry after them whose
    // previousHash no longer matches the row now preceding it.
    expect(result.breaks).toHaveLength(3);
    expect(result.breaks.every((b) => b.kind === "BROKEN_LINK")).toBe(true);

    const first = result.breaks[0];
    expect(first.chainIndex).toBe(TARGET);
    expect(first.entryId).toBe(at48.id); // the entry moved into position 47
    expect(first.detail).toContain("does not link to the preceding entry");

    expect(result.breaks[1].chainIndex).toBe(TARGET + 1);
    expect(result.breaks[1].entryId).toBe(at47.id);
    expect(result.breaks[2].chainIndex).toBe(TARGET + 2);

    // Every entry still hashes to its stored value — the contents were not touched.
    expect(result.verifiedEntries).toBe(CHAIN_LENGTH);
  });

  // ── 5 ───────────────────────────────────────────────────────────────────────
  it("5. full downstream rewrite: PASSES verification — the unmitigated insider threat", async () => {
    const victim = await getEntryAt(org.orgId, TARGET);

    await rewriteDownstream(org.orgId, TARGET, () => ({
      action: "REWRITTEN_BY_INSIDER",
      metadata: { rewritten: true },
    }));

    const result = await verifyAuditChain(org.orgId);

    // ────────────────────────────────────────────────────────────────────────
    // THREAT MODEL — READ THIS BEFORE TRUSTING A GREEN INTEGRITY REPORT.
    //
    // This test asserts that verification PASSES. That is not a bug in the
    // implementation; it is the inherent limit of a self-contained hash chain.
    //
    // An attacker with (a) write access to the database and (b) knowledge of
    // the hashing scheme — which is open source, so assume it — can alter any
    // historical entry and recompute every subsequent hash. The result is
    // internally consistent and indistinguishable from an honest chain. Every
    // check in `verifyAuditChain` passes, including `head`.
    //
    // The ONLY thing that detects this is an external witness: a chain head
    // captured at time T and stored somewhere the attacker cannot reach.
    // Comparing today's head at index N against a head previously recorded for
    // index N is what makes the rewrite visible. `getChainHead` exists for
    // this, and evidence packs stamp the head — but nothing in the product
    // currently *forces* periodic head export, so a deployment that never
    // exports one has no defence against this attack at all.
    //
    // Verification proves: no accidental corruption, no careless UPDATE, no
    // DELETE, no naive insertion, no reordering.
    // Verification does NOT prove: no deliberate insider rewrite.
    // ────────────────────────────────────────────────────────────────────────
    expect(result.valid).toBe(true);
    expect(result.breaks).toEqual([]);
    expect(result.verifiedEntries).toBe(CHAIN_LENGTH);

    // The content really was altered — this is a genuine rewrite, not a no-op.
    const after = await getEntryAt(org.orgId, TARGET);
    expect(after.action).toBe("REWRITTEN_BY_INSIDER");
    expect(after.action).not.toBe(victim.action);

    // And the head moved, which is the detectable residue — but only against a
    // previously exported value.
    expect(result.head).not.toBe(null);
  });
});

// ── 8 ─────────────────────────────────────────────────────────────────────────
describe("8. cross-organization isolation", () => {
  let orgA: TestOrg;
  let orgB: TestOrg;

  beforeEach(async () => {
    orgA = await createTestOrg("iso-a");
    orgB = await createTestOrg("iso-b");
    await seedChain(orgA, 60);
    await seedChain(orgB, 60);
  });

  afterEach(async () => {
    await cleanupOrg(orgA);
    await cleanupOrg(orgB);
  });

  it("corrupting one organization's chain leaves the other verifying clean", async () => {
    await tamperField(orgA.orgId, 30, "TAMPERED");
    await deleteEntry(orgA.orgId, 45);

    const a = await verifyAuditChain(orgA.orgId);
    const b = await verifyAuditChain(orgB.orgId);

    expect(a.valid).toBe(false);
    expect(a.breaks.length).toBeGreaterThan(0);

    expect(b.valid).toBe(true);
    expect(b.breaks).toEqual([]);
    expect(b.totalEntries).toBe(60);
    expect(b.verifiedEntries).toBe(60);

    // Each organization's chain indexes start at 1 independently, and neither
    // report references the other's entries.
    expect(b.headIndex).toBe(60);
    expect(a.head).not.toBe(b.head);
  });
});

// ── 9 ─────────────────────────────────────────────────────────────────────────
describe("9. degenerate chains", () => {
  let org: TestOrg;

  beforeEach(async () => {
    org = await createTestOrg("degenerate");
  });

  afterEach(async () => {
    await cleanupOrg(org);
  });

  it("an empty chain verifies without error", async () => {
    const result = await verifyAuditChain(org.orgId);

    expect(result.valid).toBe(true);
    expect(result.breaks).toEqual([]);
    expect(result.totalEntries).toBe(0);
    expect(result.verifiedEntries).toBe(0);
    expect(result.head).toBeNull();
    expect(result.headIndex).toBeNull();
    expect(result.firstEntryAt).toBeNull();
    expect(result.lastEntryAt).toBeNull();
    expect(result.checkedAt).toBeInstanceOf(Date);
  });

  it("a single-entry chain verifies, with a null previousHash genesis link", async () => {
    const appended = await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE",
      resourceType: "PROJECT",
      resourceId: "first",
    });

    const result = await verifyAuditChain(org.orgId);

    expect(result.valid).toBe(true);
    expect(result.breaks).toEqual([]);
    expect(result.totalEntries).toBe(1);
    expect(result.verifiedEntries).toBe(1);
    expect(result.headIndex).toBe(1);
    expect(result.head).toBe(appended.entryHash);

    const row = await getEntryAt(org.orgId, 1);
    expect(row.previousHash).toBeNull();
    expect(appended.chainIndex).toBe(1);
  });

  it("a single-entry chain still detects mutation of that one entry", async () => {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE",
      resourceType: "PROJECT",
      resourceId: "first",
    });

    await tamperField(org.orgId, 1, "TAMPERED");
    const result = await verifyAuditChain(org.orgId);

    expect(result.valid).toBe(false);
    expect(result.breaks).toHaveLength(1);
    expect(result.breaks[0].kind).toBe("HASH_MISMATCH");
    expect(result.breaks[0].chainIndex).toBe(1);
  });
});
