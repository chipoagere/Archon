/**
 * 6. Canonicalisation.
 *
 * The chain is only meaningful if two logically identical records always hash
 * identically. JSON object key order is not stable across drivers, serialisers
 * or Postgres jsonb round-trips, so canonicalisation is what stands between the
 * product and an integrity report that cries tamper at its own database.
 *
 * The mirror requirement matters just as much: records that differ must not
 * collide. Both directions are tested here.
 */

import { describe, expect, it } from "vitest";
import {
  canonicalEntry,
  canonicalize,
  computeEntryHash,
  type AuditPayload,
} from "@/src/lib/audit/chain";

const TIMESTAMP = new Date("2026-03-11T09:14:23.456Z");

function payload(metadata: Record<string, unknown>): AuditPayload {
  return {
    id: "entry-1",
    organizationId: "org-1",
    userId: "user-1",
    action: "UPDATE",
    resourceType: "NOTEBOOK",
    resourceId: "nb-1",
    metadata,
    ipAddress: "10.0.4.17",
    userAgent: "vitest",
    timestamp: TIMESTAMP,
  };
}

describe("6. canonicalisation — identical content hashes identically", () => {
  it("flat objects with reordered keys canonicalise the same", () => {
    const a = { alpha: 1, beta: 2, gamma: 3 };
    const b = { gamma: 3, alpha: 1, beta: 2 };

    expect(canonicalize(a)).toBe(canonicalize(b));
  });

  it("nested objects with reordered keys at every depth canonicalise the same", () => {
    const a = {
      outer: { inner: { deepest: { z: 1, a: 2 }, mid: "x" }, sibling: true },
      top: "value",
    };
    const b = {
      top: "value",
      outer: { sibling: true, inner: { mid: "x", deepest: { a: 2, z: 1 } } },
    };

    expect(canonicalize(a)).toBe(canonicalize(b));
  });

  it("objects inside arrays are canonicalised element-wise", () => {
    const a = { items: [{ y: 1, x: 2 }, { b: "two", a: "one" }] };
    const b = { items: [{ x: 2, y: 1 }, { a: "one", b: "two" }] };

    expect(canonicalize(a)).toBe(canonicalize(b));
  });

  it("mixed nesting: arrays of objects containing arrays of objects", () => {
    const a = {
      runs: [
        { id: 2, steps: [{ n: 1, ok: true }, { ok: false, n: 2 }], label: "b" },
        { label: "a", id: 1, steps: [] },
      ],
      meta: { revision: 3, author: { last: "Chirwa", first: "Naledi" } },
    };
    const b = {
      meta: { author: { first: "Naledi", last: "Chirwa" }, revision: 3 },
      runs: [
        { steps: [{ ok: true, n: 1 }, { n: 2, ok: false }], label: "b", id: 2 },
        { steps: [], id: 1, label: "a" },
      ],
    };

    expect(canonicalize(a)).toBe(canonicalize(b));
  });

  it("full audit entries whose metadata keys differ in order produce one hash", () => {
    const a = payload({
      sample: { stage: "extraction", id: "MAL-2026-0873" },
      operator: "analyst1",
      readings: [{ value: 37.1, unit: "C" }, { unit: "C", value: 36.9 }],
    });
    const b = payload({
      readings: [{ unit: "C", value: 37.1 }, { value: 36.9, unit: "C" }],
      operator: "analyst1",
      sample: { id: "MAL-2026-0873", stage: "extraction" },
    });

    expect(canonicalEntry(a)).toBe(canonicalEntry(b));
    expect(computeEntryHash("prev-hash", a)).toBe(computeEntryHash("prev-hash", b));
    expect(computeEntryHash(null, a)).toBe(computeEntryHash(null, b));
  });

  it("is stable across a JSON round-trip, which is what jsonb storage amounts to", () => {
    const original = payload({ z: { b: 1, a: [3, { q: 1, p: 2 }] }, y: "s" });
    const roundTripped = payload(
      JSON.parse(JSON.stringify({ y: "s", z: { a: [3, { p: 2, q: 1 }], b: 1 } })),
    );

    expect(computeEntryHash(null, original)).toBe(computeEntryHash(null, roundTripped));
  });
});

describe("6b. canonicalisation — different content must not collide", () => {
  it("array order is significant", () => {
    expect(canonicalize({ a: [1, 2, 3] })).not.toBe(canonicalize({ a: [3, 2, 1] }));
    expect(canonicalize([{ x: 1 }, { x: 2 }])).not.toBe(canonicalize([{ x: 2 }, { x: 1 }]));
  });

  it("a null value is distinguishable from the string \"null\"", () => {
    expect(canonicalize({ a: null })).not.toBe(canonicalize({ a: "null" }));
  });

  it("an explicit null key is distinguishable from an absent one", () => {
    expect(canonicalize({ a: null })).not.toBe(canonicalize({}));
  });

  it("numbers are distinguishable from their string forms", () => {
    expect(canonicalize({ a: 1 })).not.toBe(canonicalize({ a: "1" }));
  });

  it("nesting shape is significant", () => {
    expect(canonicalize({ a: { b: 1 } })).not.toBe(canonicalize({ "a.b": 1 }));
    expect(canonicalize({ a: [1] })).not.toBe(canonicalize({ a: 1 }));
  });

  it("changing any single hashed field changes the entry hash", () => {
    const base = payload({ k: "v" });
    const fields: Array<Partial<AuditPayload>> = [
      { id: "entry-2" },
      { organizationId: "org-2" },
      { userId: "user-2" },
      { action: "DELETE" },
      { resourceType: "SAMPLE" },
      { resourceId: "nb-2" },
      { metadata: { k: "w" } },
      { ipAddress: "10.0.4.18" },
      { userAgent: "curl" },
      { timestamp: new Date(TIMESTAMP.getTime() + 1) },
    ];

    const baseHash = computeEntryHash(null, base);
    for (const patch of fields) {
      expect(computeEntryHash(null, { ...base, ...patch })).not.toBe(baseHash);
    }
  });

  it("the previous hash is bound into the entry hash", () => {
    const p = payload({ k: "v" });
    expect(computeEntryHash("a", p)).not.toBe(computeEntryHash("b", p));
  });

  it("a null previous hash collides with the literal string \"GENESIS\"", () => {
    // Current behaviour, asserted as-is. `computeEntryHash` substitutes the
    // sentinel "GENESIS" for a null previousHash, so the two are the same input.
    //
    // Assessed as NOT exploitable: a real previousHash is always 64 hex chars,
    // and setting the column to "GENESIS" on a mid-chain entry still trips the
    // BROKEN_LINK check in `verifyAuditChain`, which compares the stored value
    // against the running hash rather than against the sentinel. Recorded here
    // so the domain-separation gap is a known, tested property rather than an
    // accident — a hashed length prefix or a reserved byte would close it.
    const p = payload({ k: "v" });
    expect(computeEntryHash(null, p)).toBe(computeEntryHash("GENESIS", p));
  });

  it("undefined metadata values are dropped rather than hashed as null", () => {
    // Documents current behaviour: `{a: 1, b: undefined}` and `{a: 1}` are the
    // same record. Correct for JSON, where undefined is not representable.
    expect(canonicalize({ a: 1, b: undefined })).toBe(canonicalize({ a: 1 }));
    expect(canonicalize({ a: 1, b: undefined })).not.toBe(canonicalize({ a: 1, b: null }));
  });

  it("dates are hashed at millisecond precision in UTC", () => {
    const p1 = payload({});
    const p2 = { ...p1, timestamp: new Date(TIMESTAMP.getTime()) };
    expect(computeEntryHash(null, p1)).toBe(computeEntryHash(null, p2));
    expect(canonicalize(TIMESTAMP)).toBe('"2026-03-11T09:14:23.456Z"');
  });
});
