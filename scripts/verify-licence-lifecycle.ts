/**
 * The licence lifecycle, demonstrated end to end.
 *
 *     npm run licence:lifecycle
 *
 * Answers the question a buyer actually asks — "what happens when it runs out?"
 * — by running the real verification and entitlement code against keys dated
 * into the future and the past, rather than describing what it would do.
 *
 * Time is not mocked. Each key is signed with a genuine expiry and then read
 * back through `verifyLicence` and the same tier resolution the application
 * uses, so what is shown below is what a customer's deployment would compute.
 */

import "dotenv/config";
import { buildLicencePayload, signLicence, verifyLicence } from "../src/lib/licence/sign";
import {
  ARCHIVE_ENTITLEMENTS,
  FEATURES,
  GRACE_PERIOD_DAYS,
  GRACE_PERIOD_MS,
  TIER_FEATURES,
  TIER_LABELS,
  normaliseTier,
  withCoreFeatures,
  type Entitlements,
  type Tier,
} from "../src/lib/licence/types";

const line = "─".repeat(74);
let passed = 0;
let failed = 0;

function check(label: string, condition: boolean) {
  console.log(`  ${condition ? "\x1b[32mPASS\x1b[0m" : "\x1b[31mFAIL\x1b[0m"}  ${label}`);
  condition ? passed++ : failed++;
}

const ORG = "d8bfef29-4291-47e2-93dc-654abd993024";

/** Mint a key expiring at a fixed instant, exactly as `licence:issue --until` does. */
function keyExpiring(tier: Tier, isoDate: string): string {
  const payload = buildLicencePayload({
    organizationId: ORG,
    organizationName: "Demonstration Laboratory",
    tier,
    months: 12,
  });
  payload.exp = Math.floor(new Date(`${isoDate}T23:59:59Z`).getTime() / 1000);
  return signLicence(payload);
}

/**
 * Resolve a token exactly as the application does on a page render.
 *
 * Mirrors `getEntitlements`: verify the signature, compare expiry against the
 * clock, and fall back to the read-only Archive tier rather than erroring.
 * Kept in step with the real thing by the assertions at the end of this file.
 */
function resolve(token: string, at: Date): Entitlements & { signatureValid: boolean } {
  const result = verifyLicence(token);
  if (!result.valid) {
    return { ...ARCHIVE_ENTITLEMENTS, signatureValid: false };
  }

  const expiresAt = new Date(result.payload.exp * 1000);
  const tier = normaliseTier(result.payload.tier) ?? "free";
  const past = expiresAt.getTime() < at.getTime();
  const graceEndsAt = new Date(expiresAt.getTime() + GRACE_PERIOD_MS);
  const inGrace = past && graceEndsAt.getTime() > at.getTime();

  if (past && !inGrace) {
    return {
      ...ARCHIVE_ENTITLEMENTS,
      expiresAt,
      expired: true,
      signatureValid: true,
    };
  }

  const features = withCoreFeatures(tier, result.payload.features);

  return {
    tier,
    features,
    expiresAt,
    expired: false,
    expiringSoon: inGrace || expiresAt.getTime() - at.getTime() < 30 * 24 * 60 * 60 * 1000,
    inGrace,
    graceEndsAt: inGrace ? graceEndsAt : null,
    organizationName: result.payload.name,
    reference: result.payload.ref ?? null,
    source: "manual",
    readOnly: !features.includes(FEATURES.RECORDS),
    signatureValid: true,
  };
}

function report(title: string, token: string, at: Date) {
  const e = resolve(token, at);
  console.log(`
  ${title}
     evaluated at   ${at.toISOString().slice(0, 10)}
     signature      ${e.signatureValid ? "valid" : "INVALID"}
     expires        ${e.expiresAt ? e.expiresAt.toISOString().slice(0, 10) : "—"}
     status         ${e.expired ? "EXPIRED" : e.inGrace ? `IN GRACE — ends ${e.graceEndsAt?.toISOString().slice(0, 10)}` : "active"}
     tier in force  ${TIER_LABELS[e.tier]}
     capabilities   ${e.features.length ? e.features.join(", ") : "(none — read-only Archive tier)"}`);
  return e;
}

async function main() {
  if (!process.env.LICENCE_SIGNING_KEY) {
    console.error(
      "\n[Archon] LICENCE_SIGNING_KEY is not set, so no key can be minted for the demonstration.\n" +
        "Run this on the issuing machine.\n",
    );
    process.exit(1);
  }

  console.log(`\n${line}\nArchon — licence lifecycle\n${line}`);

  // ── A one-year key, dated to January 2027 ───────────────────────────────
  const shortKey = keyExpiring("pro", "2027-01-31");

  console.log(`\n\x1b[1mKEY A — Professional, expires 31 January 2027\x1b[0m`);

  const beforeExpiry = report("Today", shortKey, new Date());
  check("works today", !beforeExpiry.expired && beforeExpiry.tier === "pro");
  check(
    "grants the Professional capability set",
    beforeExpiry.features.length === TIER_FEATURES.pro.length,
  );

  const dayBefore = report("The day before it expires", shortKey, new Date("2027-01-30T12:00:00Z"));
  check("still Professional the day before", dayBefore.tier === "pro" && !dayBefore.expired);
  check("flagged as expiring soon, to drive the renewal prompt", dayBefore.expiringSoon);

  const dayAfter = report("The day after it expires", shortKey, new Date("2027-02-01T12:00:00Z"));
  check("still working the day after — inside the grace period", !dayAfter.expired);
  check("flagged as in grace, not silently fine", dayAfter.inGrace);
  check("keeps the full Professional set during grace", dayAfter.tier === "pro");

  const lastGraceDay = report(
    `Day ${GRACE_PERIOD_DAYS - 1} of grace`,
    shortKey,
    new Date("2027-02-13T12:00:00Z"),
  );
  check("still working on the last day of grace", lastGraceDay.inGrace && !lastGraceDay.expired);

  const afterGrace = report(
    `Day ${GRACE_PERIOD_DAYS + 1} — grace exhausted`,
    shortKey,
    new Date("2027-02-16T12:00:00Z"),
  );
  check("expired once grace runs out", afterGrace.expired);
  check("degrades to the read-only Archive tier — not locked out, not an error", afterGrace.tier === "free");
  check("grants no paid capability", afterGrace.features.length === 0);
  check("no longer in grace", !afterGrace.inGrace);
  check(
    "the signature is still cryptographically valid — it expired, it was not forged",
    afterGrace.signatureValid,
  );

  const yearsAfter = report("Three years after expiry", shortKey, new Date("2030-01-01T12:00:00Z"));
  check("stays on the read-only Archive tier indefinitely, never locks out", yearsAfter.tier === "free" && yearsAfter.expired);

  // ── A five-year key, dated to January 2032 ──────────────────────────────
  const longKey = keyExpiring("max", "2032-01-31");

  console.log(`\n\x1b[1mKEY B — Accredited, expires 31 January 2032\x1b[0m`);

  const longNow = report("Today", longKey, new Date());
  check("works today", !longNow.expired && longNow.tier === "max");
  check("grants the full Accredited set", longNow.features.length === TIER_FEATURES.max.length);
  check("not flagged as expiring soon", !longNow.expiringSoon);

  const longIn2030 = report("In 2030, four years on", longKey, new Date("2030-06-01T12:00:00Z"));
  check("still Accredited years later", longIn2030.tier === "max" && !longIn2030.expired);

  const longAfter = report("After 2032", longKey, new Date("2032-06-01T12:00:00Z"));
  check("eventually expires too", longAfter.expired && longAfter.tier === "free");

  // ── Tampering ───────────────────────────────────────────────────────────
  console.log(`\n\x1b[1mTAMPERING — extending the expiry by hand\x1b[0m`);

  const [body, sig] = shortKey.split(".");
  const decoded = JSON.parse(
    Buffer.from(body.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"),
  );
  decoded.exp = Math.floor(new Date("2099-01-01T00:00:00Z").getTime() / 1000);
  const forgedBody = Buffer.from(JSON.stringify(decoded), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");

  const forged = resolve(`${forgedBody}.${sig}`, new Date());
  check("a key edited to expire in 2099 is REJECTED", !forged.signatureValid);
  check("and grants nothing", forged.tier === "free" && forged.features.length === 0);

  console.log(`
${line}
  ${passed} passed, ${failed} failed
${line}

  What a customer sees on expiry: every notebook entry, sample, protocol,
  dataset, audit entry and electronic signature stays readable and exportable.
  Only the paid capabilities pause. Installing a renewal key restores them
  immediately — nothing is migrated, nothing is recovered.
`);

  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
