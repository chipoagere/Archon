/**
 * The anchor bundle download (`getAnchorBundleAction` → `buildAnchorBundleFiles`,
 * see `src/lib/audit/anchor.ts`) is only worth anything if the files it hands
 * out actually verify with a real, independent OpenSSL invocation — not just
 * Node's own Ed25519 verifier (already covered in `evidence-pack.test.ts`).
 * This test goes through the full production path: generate a pack (which
 * anchors the chain head), build the bundle the way the download action does,
 * write the files to a temp directory, and shell out to the exact documented
 * OpenSSL command.
 */

import { randomUUID } from "node:crypto";
import { mkdtemp, writeFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { afterAll, afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { auditAnchorKey } from "@/src/lib/db/schema";
import { appendAuditEntry } from "@/src/lib/audit/chain";
import { getLatestAnchor, buildAnchorBundleFiles } from "@/src/lib/audit/anchor";
import { generateEvidencePack } from "@/src/lib/compliance/evidence-pack";
import {
  adoptFramework,
  cleanupAllComplianceTestData,
  cleanupComplianceOrg,
  createComplianceTestOrg,
  type TestOrg,
} from "../helpers/compliance-fixture";

const execFileAsync = promisify(execFile);

async function openSslAvailable(): Promise<boolean> {
  try {
    await execFileAsync("openssl", ["version"]);
    return true;
  } catch {
    return false;
  }
}

describe("anchor bundle download", () => {
  let org: TestOrg;

  beforeEach(async () => {
    org = await createComplianceTestOrg("anchor-bundle");
  });

  afterEach(async () => {
    await cleanupComplianceOrg(org);
  });

  afterAll(async () => {
    await cleanupAllComplianceTestData();
  });

  it("produces a bundle that verifies with the real OpenSSL CLI", async () => {
    const hasOpenSsl = await openSslAvailable();
    if (!hasOpenSsl) {
      console.warn(
        "[anchor-bundle.test] openssl is not available in this environment — skipping the real CLI verification. " +
          "The production bundle-building code path is still exercised by the other assertions below.",
      );
    }

    await adoptFramework(org, "ISO-15189");

    // Anchors the chain head as a side effect — same production path the
    // "Download anchor bundle" button goes through.
    await appendAuditEntry({
      organizationId: org.orgId,
      userId: org.userId,
      action: "CREATE",
      resourceType: "NOTEBOOK",
      resourceId: randomUUID(),
    });

    const pack = await generateEvidencePack({
      organizationId: org.orgId,
      frameworkCode: "ALL",
      generatedByName: "Test Runner",
      generatedByUserId: org.userId,
    });
    expect(pack.summary.anchored).toBe(true);

    // Exactly what `getAnchorBundleAction` does.
    const anchor = await getLatestAnchor(org.orgId);
    expect(anchor).not.toBeNull();

    const [key] = await db
      .select({ publicKey: auditAnchorKey.publicKey })
      .from(auditAnchorKey)
      .where(eq(auditAnchorKey.organizationId, org.orgId))
      .limit(1);
    expect(key?.publicKey).toBeTruthy();

    const files = buildAnchorBundleFiles({
      message: anchor!.message,
      signature: anchor!.signature,
      publicKeyB64: key!.publicKey,
    });

    // message.txt must carry the exact signed bytes with NO trailing newline.
    expect(files["message.txt"]).toBe(anchor!.message);
    expect(files["message.txt"].endsWith("\n")).toBe(false);
    expect(files["signature.b64"]).toBe(anchor!.signature);
    expect(files["anchor_public_key.pem"]).toContain("-----BEGIN PUBLIC KEY-----");
    expect(files["VERIFY.txt"]).toContain("openssl pkeyutl -verify");

    if (!hasOpenSsl) return;

    const dir = await mkdtemp(join(tmpdir(), "archon-anchor-bundle-"));
    try {
      // Write message.txt with NO trailing newline — writeFile does not add
      // one on its own, but be explicit about the byte-exactness this test
      // is actually guarding.
      await writeFile(join(dir, "message.txt"), files["message.txt"], { encoding: "utf8" });
      await writeFile(join(dir, "signature.b64"), files["signature.b64"], { encoding: "utf8" });
      await writeFile(join(dir, "anchor_public_key.pem"), files["anchor_public_key.pem"], { encoding: "utf8" });

      // Step 1 of VERIFY.txt: decode the base64 signature to raw bytes. -A
      // tells OpenSSL's base64 decoder to treat the whole file as one blob
      // rather than expecting 64-column-wrapped lines — without it, this
      // build of OpenSSL silently writes an empty file instead of erroring.
      await execFileAsync("openssl", [
        "base64",
        "-d",
        "-A",
        "-in",
        join(dir, "signature.b64"),
        "-out",
        join(dir, "signature.bin"),
      ]);

      // Step 2: the exact documented verification command.
      const { stdout } = await execFileAsync("openssl", [
        "pkeyutl",
        "-verify",
        "-rawin",
        "-in",
        join(dir, "message.txt"),
        "-sigfile",
        join(dir, "signature.bin"),
        "-pubin",
        "-inkey",
        join(dir, "anchor_public_key.pem"),
      ]);

      expect(stdout).toContain("Signature Verified Successfully");
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
