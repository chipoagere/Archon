/**
 * 10. Performance at realistic scale.
 *
 * `verifyAuditChain` loads every entry for an organization into memory and
 * recomputes 100k SHA-256 hashes in one pass. A laboratory running for a few
 * years reaches this volume, and the integrity report is an interactive page —
 * if it takes minutes, nobody runs it, and an integrity check nobody runs is
 * not a control.
 *
 * The budget asserted here is 30 seconds. The actual timing is printed so a
 * regression shows up as a trend, not just a pass/fail.
 */

import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifyAuditChain } from "@/src/lib/audit/chain";
import {
  bulkSeedChain,
  cleanupOrg,
  countEntries,
  createTestOrg,
  tamperField,
  type TestOrg,
} from "../helpers/audit-fixture";

const ENTRIES = 100_000;
const BUDGET_MS = 30_000;

describe("10. verification performance", () => {
  let org: TestOrg;
  let seedMs = 0;

  beforeAll(async () => {
    org = await createTestOrg("perf");
    const started = performance.now();
    await bulkSeedChain(org, ENTRIES);
    seedMs = performance.now() - started;
    console.log(`\n  [perf] seeded ${ENTRIES.toLocaleString()} entries in ${(seedMs / 1000).toFixed(1)}s`);
  }, 600_000);

  afterAll(async () => {
    if (org) await cleanupOrg(org);
  }, 300_000);

  it(`verifies ${ENTRIES.toLocaleString()} entries in under ${BUDGET_MS / 1000}s`, async () => {
    expect(await countEntries(org.orgId)).toBe(ENTRIES);

    const started = performance.now();
    const result = await verifyAuditChain(org.orgId);
    const elapsedMs = performance.now() - started;

    console.log(
      `  [perf] verified ${ENTRIES.toLocaleString()} entries in ${(elapsedMs / 1000).toFixed(2)}s ` +
        `(${Math.round(ENTRIES / (elapsedMs / 1000)).toLocaleString()} entries/sec, ` +
        `budget ${BUDGET_MS / 1000}s)\n`,
    );

    expect(result.valid).toBe(true);
    expect(result.breaks).toEqual([]);
    expect(result.totalEntries).toBe(ENTRIES);
    expect(result.verifiedEntries).toBe(ENTRIES);
    expect(result.headIndex).toBe(ENTRIES);

    expect(elapsedMs).toBeLessThan(BUDGET_MS);
  }, 120_000);

  it("still pinpoints a single mutated entry at 100k scale", async () => {
    // Detection must not degrade with volume: one tampered row in a hundred
    // thousand, found exactly, with no false positives around it.
    const victimIndex = 73_412;
    await tamperField(org.orgId, victimIndex, "TAMPERED_AT_SCALE");

    const started = performance.now();
    const result = await verifyAuditChain(org.orgId);
    const elapsedMs = performance.now() - started;

    console.log(
      `  [perf] located 1 tampered entry among ${ENTRIES.toLocaleString()} in ${(elapsedMs / 1000).toFixed(2)}s\n`,
    );

    expect(result.valid).toBe(false);
    expect(result.breaks).toHaveLength(1);
    expect(result.breaks[0].kind).toBe("HASH_MISMATCH");
    expect(result.breaks[0].chainIndex).toBe(victimIndex);
    expect(result.verifiedEntries).toBe(ENTRIES - 1);
    expect(elapsedMs).toBeLessThan(BUDGET_MS);
  }, 120_000);
});
