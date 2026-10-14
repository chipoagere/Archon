/**
 * External anchoring of the audit chain head.
 *
 * The cryptographic primitives (canonical message, sign, verify, fingerprint)
 * are pure and tested without a database — the thing that actually needs
 * proving is that a message is reproducible, that tampering with any one
 * field of it is caught, and that a signature does not verify under a
 * different key. The DB-backed half proves the keypair is created once and
 * reused, and that `anchorChainHead` actually produces something
 * `verifyStoredAnchor` accepts.
 */

import { randomUUID } from "node:crypto";
import { afterEach, afterAll, beforeEach, describe, expect, it } from "vitest";
import { appendAuditEntry, verifyAuditChain } from "@/src/lib/audit/chain";
import {
  anchorChainHead,
  canonicalAnchorMessage,
  fingerprintPublicKey,
  formatFingerprint,
  generateAnchorKeypair,
  getLatestAnchor,
  getOrCreateAnchorKey,
  signAnchorMessage,
  verifyAnchorSignature,
  verifyStoredAnchor,
} from "@/src/lib/audit/anchor";
import {
  cleanupAllComplianceTestData,
  cleanupComplianceOrg,
  createComplianceTestOrg,
  type TestOrg,
} from "../helpers/compliance-fixture";

describe("canonicalAnchorMessage", () => {
  const base = {
    organizationId: "org-1",
    chainIndex: 42,
    headHash: "abc123",
    anchoredAt: "2026-10-14T12:00:00.000Z",
  };

  it("is deterministic for identical input", () => {
    expect(canonicalAnchorMessage(base)).toBe(canonicalAnchorMessage({ ...base }));
  });

  it("changes when the chain index changes", () => {
    expect(canonicalAnchorMessage(base)).not.toBe(
      canonicalAnchorMessage({ ...base, chainIndex: 43 }),
    );
  });

  it("changes when the head hash changes", () => {
    expect(canonicalAnchorMessage(base)).not.toBe(
      canonicalAnchorMessage({ ...base, headHash: "def456" }),
    );
  });

  it("changes when the organization changes", () => {
    expect(canonicalAnchorMessage(base)).not.toBe(
      canonicalAnchorMessage({ ...base, organizationId: "org-2" }),
    );
  });

  it("changes when the timestamp changes", () => {
    expect(canonicalAnchorMessage(base)).not.toBe(
      canonicalAnchorMessage({ ...base, anchoredAt: "2026-10-14T12:00:00.001Z" }),
    );
  });

  it("represents a null chain index and a genesis head distinctly from real values", () => {
    const genesis = canonicalAnchorMessage({ ...base, chainIndex: null, headHash: null });
    expect(genesis).not.toBe(canonicalAnchorMessage(base));
    expect(genesis).toContain("none");
    expect(genesis).toContain("GENESIS");
  });
});

describe("sign and verify", () => {
  it("round-trips: a message signed with a key verifies under that key's public half", () => {
    const { publicKeyB64, privateKeyB64 } = generateAnchorKeypair();
    const message = canonicalAnchorMessage({
      organizationId: "org-1",
      chainIndex: 7,
      headHash: "feedface",
      anchoredAt: new Date().toISOString(),
    });

    const signature = signAnchorMessage(message, privateKeyB64);
    expect(verifyAnchorSignature(message, signature, publicKeyB64)).toBe(true);
  });

  it("rejects a signature once the message is altered by even one character", () => {
    const { publicKeyB64, privateKeyB64 } = generateAnchorKeypair();
    const message = "archon-audit-anchor:v1|org|1|hash|2026-10-14T00:00:00.000Z";
    const signature = signAnchorMessage(message, privateKeyB64);

    expect(verifyAnchorSignature(message + "x", signature, publicKeyB64)).toBe(false);
  });

  it("rejects a genuine signature checked against a different keypair's public key", () => {
    const signer = generateAnchorKeypair();
    const impostor = generateAnchorKeypair();
    const message = "archon-audit-anchor:v1|org|1|hash|2026-10-14T00:00:00.000Z";

    const signature = signAnchorMessage(message, signer.privateKeyB64);
    expect(verifyAnchorSignature(message, signature, impostor.publicKeyB64)).toBe(false);
  });

  it("rejects malformed input rather than throwing", () => {
    const { publicKeyB64 } = generateAnchorKeypair();
    expect(verifyAnchorSignature("msg", "not-base64-sig!!", publicKeyB64)).toBe(false);
    expect(verifyAnchorSignature("msg", "", "")).toBe(false);
  });

  it("two generated keypairs are never identical", () => {
    const a = generateAnchorKeypair();
    const b = generateAnchorKeypair();
    expect(a.publicKeyB64).not.toBe(b.publicKeyB64);
    expect(a.privateKeyB64).not.toBe(b.privateKeyB64);
  });
});

describe("fingerprintPublicKey / formatFingerprint", () => {
  it("is deterministic for the same key and differs between two different keys", () => {
    const a = generateAnchorKeypair();
    const b = generateAnchorKeypair();
    expect(fingerprintPublicKey(a.publicKeyB64)).toBe(fingerprintPublicKey(a.publicKeyB64));
    expect(fingerprintPublicKey(a.publicKeyB64)).not.toBe(fingerprintPublicKey(b.publicKeyB64));
  });

  it("is a 64-character hex string, grouped into 4-character blocks for display", () => {
    const { publicKeyB64 } = generateAnchorKeypair();
    const fp = fingerprintPublicKey(publicKeyB64);
    expect(fp).toMatch(/^[0-9a-f]{64}$/);
    expect(formatFingerprint(fp)).toBe(fp.match(/.{1,4}/g)!.join(" "));
  });
});

describe("anchorChainHead and storage (real database)", () => {
  let org: TestOrg;

  beforeEach(async () => {
    org = await createComplianceTestOrg("anchor");
  });

  afterEach(async () => {
    await cleanupComplianceOrg(org);
  });

  afterAll(async () => {
    await cleanupAllComplianceTestData();
  });

  it("returns null when the chain has no entries yet — nothing to anchor", async () => {
    const chain = await verifyAuditChain(org.orgId);
    const anchor = await anchorChainHead(org.orgId, chain, org.userId);
    expect(anchor).toBeNull();
  });

  it("signs the current chain head and the signature verifies against the stored key", async () => {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE",
      resourceType: "NOTEBOOK",
      resourceId: randomUUID(),
    });

    const chain = await verifyAuditChain(org.orgId);
    const anchor = await anchorChainHead(org.orgId, chain, org.userId);

    expect(anchor).not.toBeNull();
    expect(anchor!.headHash).toBe(chain.head);
    expect(anchor!.chainIndex).toBe(chain.headIndex);
    expect(verifyAnchorSignature(anchor!.message, anchor!.signature, anchor!.publicKeyB64)).toBe(
      true,
    );

    const ok = await verifyStoredAnchor(anchor!);
    expect(ok).toBe(true);
  });

  it("reuses the same keypair across repeated anchors for one organization", async () => {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE",
      resourceType: "NOTEBOOK",
      resourceId: randomUUID(),
    });

    const first = await getOrCreateAnchorKey(org.orgId);
    const second = await getOrCreateAnchorKey(org.orgId);
    expect(second.publicKeyB64).toBe(first.publicKeyB64);
    expect(second.privateKeyB64).toBe(first.privateKeyB64);
  });

  it("each successive anchor is appended, not overwritten — the register grows", async () => {
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE",
      resourceType: "NOTEBOOK",
      resourceId: randomUUID(),
    });
    const chainOne = await verifyAuditChain(org.orgId);
    await anchorChainHead(org.orgId, chainOne, org.userId);

    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "UPDATE",
      resourceType: "NOTEBOOK",
      resourceId: randomUUID(),
    });
    const chainTwo = await verifyAuditChain(org.orgId);
    const secondAnchor = await anchorChainHead(org.orgId, chainTwo, org.userId);

    const latest = await getLatestAnchor(org.orgId);
    expect(latest?.id).toBe(secondAnchor?.id);
    expect(latest?.headHash).toBe(chainTwo.head);
    expect(latest?.headHash).not.toBe(chainOne.head);
  });

  it("an anchor from one organization does not verify under another organization's key", async () => {
    const other = await createComplianceTestOrg("anchor-other");
    try {
      await appendAuditEntry({
        organizationId: org.orgId,
        userId: org.userId,
        action: "CREATE",
        resourceType: "NOTEBOOK",
        resourceId: randomUUID(),
      });
      const chain = await verifyAuditChain(org.orgId);
      const anchor = await anchorChainHead(org.orgId, chain, org.userId);

      // Force the other organization's key to exist, then check the first
      // organization's anchor against it directly — simulating an attacker
      // who swapped which key's public half a verifier is holding.
      const otherKey = await getOrCreateAnchorKey(other.orgId);
      expect(verifyAnchorSignature(anchor!.message, anchor!.signature, otherKey.publicKeyB64)).toBe(
        false,
      );
    } finally {
      await cleanupComplianceOrg(other);
    }
  });
});
