/**
 * Entitlement resolution self-check.
 *
 *     npm run verify:entitlements
 *
 * Proves the paywall behaves correctly at the boundary that matters
 * commercially: an unlicensed organization gets Community, a licensed one gets
 * what it paid for, an expired licence degrades rather than locks anyone out,
 * and a licence row edited directly in the database is corrected from its
 * signed token rather than trusted.
 */

import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "../src/lib/db";
import { organization, licence } from "../src/lib/db/schema";
import { getEntitlements, revalidateLicence } from "../src/lib/licence/entitlements";
import { signLicence, buildLicencePayload } from "../src/lib/licence/sign";
import { FEATURES } from "../src/lib/licence/types";

let pass = 0;
let fail = 0;

function check(name: string, condition: boolean, detail = "") {
  if (condition) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fail++;
    console.log(`  FAIL  ${name}${detail ? "  " + detail : ""}`);
  }
}

const ORG = crypto.randomUUID();
const SUFFIX = Date.now();

async function cleanup() {
  await db.delete(licence).where(eq(licence.organizationId, ORG)).catch(() => {});
  await db.delete(organization).where(eq(organization.id, ORG)).catch(() => {});
}

/** getEntitlements is React-cached per request; bypass it by reading fresh. */
async function freshEntitlements(orgId: string) {
  const result = await revalidateLicence(orgId);
  return result.ok ? result.entitlements : null;
}

async function main() {
  console.log("\nArchon — entitlement resolution self-check\n");

  await db.insert(organization).values({
    id: ORG,
    name: "Entitlement Test Lab",
    slug: `ent-${SUFFIX}`,
    createdAt: new Date(),
  });

  // 1. No licence → Community.
  const none = await getEntitlements(ORG);
  check("unlicensed org is Community", none.tier === "community");
  check("unlicensed org has no paid features", none.features.length === 0);

  // 2. Valid Professional licence.
  const payload = buildLicencePayload({
    organizationId: ORG,
    organizationName: "Entitlement Test Lab",
    tier: "professional",
    months: 12,
    reference: "INV-TEST",
  });
  const token = signLicence(payload);

  await db.insert(licence).values({
    id: crypto.randomUUID(),
    organizationId: ORG,
    token,
    tier: payload.tier,
    features: payload.features,
    issuedAt: new Date(payload.iat * 1000),
    expiresAt: new Date(payload.exp * 1000),
    reference: payload.ref ?? null,
    source: "manual",
  });

  const pro = await freshEntitlements(ORG);
  check("licensed org is Professional", pro?.tier === "professional");
  check("evidence packs granted", !!pro?.features.includes(FEATURES.EVIDENCE_PACKS));
  check("quality module granted", !!pro?.features.includes(FEATURES.QUALITY));
  check("validation pack NOT granted", !pro?.features.includes(FEATURES.VALIDATION_PACK));
  check("not flagged expired", pro?.expired === false);

  // 3. Tampering with the stored row must not grant anything.
  await db
    .update(licence)
    .set({
      tier: "accredited",
      features: [FEATURES.EVIDENCE_PACKS, FEATURES.VALIDATION_PACK, FEATURES.PRIORITY_SUPPORT],
    })
    .where(eq(licence.organizationId, ORG));

  const tampered = await freshEntitlements(ORG);
  check(
    "a database-edited tier is corrected from the signed token",
    tampered?.tier === "professional",
    "-- SELF-UPGRADE VIA DATABASE POSSIBLE",
  );
  check(
    "a database-added feature is stripped",
    !tampered?.features.includes(FEATURES.VALIDATION_PACK),
    "-- SELF-UPGRADE VIA DATABASE POSSIBLE",
  );

  // 4. Expired licence degrades to Community without locking anyone out.
  const expiredPayload = buildLicencePayload({
    organizationId: ORG,
    organizationName: "Entitlement Test Lab",
    tier: "professional",
    months: -2,
  });
  await db.delete(licence).where(eq(licence.organizationId, ORG));
  await db.insert(licence).values({
    id: crypto.randomUUID(),
    organizationId: ORG,
    token: signLicence(expiredPayload),
    tier: expiredPayload.tier,
    features: expiredPayload.features,
    issuedAt: new Date(expiredPayload.iat * 1000),
    expiresAt: new Date(expiredPayload.exp * 1000),
    source: "manual",
  });

  const expired = await freshEntitlements(ORG);
  check("expired licence drops to Community", expired?.tier === "community");
  check("expired licence grants nothing", expired?.features.length === 0);
  check("expired licence is flagged as expired", expired?.expired === true);

  // 5. A licence issued for another organization is refused and revoked.
  const foreign = buildLicencePayload({
    organizationId: crypto.randomUUID(),
    organizationName: "Someone Else",
    tier: "accredited",
    months: 12,
  });
  await db.delete(licence).where(eq(licence.organizationId, ORG));
  await db.insert(licence).values({
    id: crypto.randomUUID(),
    organizationId: ORG,
    token: signLicence(foreign),
    tier: foreign.tier,
    features: foreign.features,
    issuedAt: new Date(foreign.iat * 1000),
    expiresAt: new Date(foreign.exp * 1000),
    source: "manual",
  });

  const stolen = await revalidateLicence(ORG);
  check(
    "a licence issued to another org is rejected",
    !stolen.ok,
    "-- LICENCE SHARING POSSIBLE",
  );
}

main()
  .then(async () => {
    await cleanup();
    console.log(`\n  ${pass} passed, ${fail} failed\n`);
    process.exit(fail > 0 ? 1 : 0);
  })
  .catch(async (error) => {
    console.error("\nSelf-check errored:", error);
    await cleanup();
    process.exit(1);
  });
