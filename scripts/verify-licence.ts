/**
 * Self-check for the licensing crypto.
 *
 *     npm run licence:verify
 *
 * This is the closest thing Archon has to a security test, and it guards the
 * one thing that directly protects revenue: that a customer cannot edit their
 * own licence to grant themselves a higher tier.
 *
 * Run it after any change to `src/lib/licence/`.
 */

import "dotenv/config";
import {
  signLicence,
  verifyLicence,
  buildLicencePayload,
  licenceMatchesOrg,
} from "../src/lib/licence/sign";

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

console.log("\nArchon — licence crypto self-check\n");

if (!process.env.LICENCE_SIGNING_KEY || !process.env.LICENCE_PUBLIC_KEY) {
  console.error(
    "  LICENCE_SIGNING_KEY and LICENCE_PUBLIC_KEY must both be set to run this.\n" +
      "  Generate them with `npm run licence:keygen`.\n",
  );
  process.exit(1);
}

const ORG = "org_selfcheck_123";

// ── Happy path ───────────────────────────────────────────────────────────────
const payload = buildLicencePayload({
  organizationId: ORG,
  organizationName: "Self Check Laboratory",
  tier: "professional",
  months: 12,
  reference: "INV-SELFCHECK",
});
const token = signLicence(payload);
const verified = verifyLicence(token);

check("a valid licence verifies", verified.valid);
if (verified.valid) {
  check("tier survives the round trip", verified.payload.tier === "professional");
  check("professional grants evidence packs", verified.payload.features.includes("evidence_packs"));
  check("professional does NOT grant the validation pack", !verified.payload.features.includes("validation_pack"));
  check("licence is bound to its organization", licenceMatchesOrg(verified.payload, ORG));
  check("a different organization is rejected", !licenceMatchesOrg(verified.payload, "org_someone_else"));
}

// ── Forgery: the test that matters ───────────────────────────────────────────
const [body, sig] = token.split(".");
const tampered = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
tampered.tier = "accredited";
tampered.features = ["evidence_packs", "validation_pack", "priority_support"];
const forgedBody = Buffer.from(JSON.stringify(tampered), "utf8").toString("base64url");

check(
  "a self-upgraded licence is REJECTED",
  !verifyLicence(`${forgedBody}.${sig}`).valid,
  "-- a customer could mint their own tier!",
);

const flipped = Buffer.from(sig, "base64url");
flipped[0] ^= 0xff;
check(
  "a tampered signature is rejected",
  !verifyLicence(`${body}.${flipped.toString("base64url")}`).valid,
);

check(
  "a licence signed by a different key is rejected",
  !verifyLicence(token, "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=").valid,
);

// ── Malformed input ──────────────────────────────────────────────────────────
check("garbage is rejected", !verifyLicence("not-a-licence").valid);
check("empty input is rejected", !verifyLicence("").valid);
check("a single segment is rejected", !verifyLicence("abcdef").valid);
check("too many segments are rejected", !verifyLicence("a.b.c").valid);

// ── Expiry ───────────────────────────────────────────────────────────────────
const expiredPayload = buildLicencePayload({
  organizationId: ORG,
  organizationName: "Expired Lab",
  tier: "professional",
  months: -1,
});
const expiredVerified = verifyLicence(signLicence(expiredPayload));
check("an expired licence still verifies cryptographically", expiredVerified.valid);
if (expiredVerified.valid) {
  check("its expiry is in the past", expiredVerified.payload.exp * 1000 < Date.now());
}

// ── Wildcard and community ───────────────────────────────────────────────────
const wildcard = verifyLicence(
  signLicence(
    buildLicencePayload({
      organizationId: "*",
      organizationName: "Any Lab",
      tier: "accredited",
      months: 1,
    }),
  ),
);
check(
  "a wildcard licence matches any organization",
  wildcard.valid && licenceMatchesOrg(wildcard.payload, "org_anything_at_all"),
);

check(
  "community grants no paid capabilities",
  buildLicencePayload({
    organizationId: ORG,
    organizationName: "Free Lab",
    tier: "community",
    months: 12,
  }).features.length === 0,
);

console.log(`\n  ${pass} passed, ${fail} failed\n`);
process.exit(fail > 0 ? 1 : 0);
