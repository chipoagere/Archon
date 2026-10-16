/**
 * Pilot codes, local grants and payment callback authentication.
 *
 * Runs against a live database, like the other isolation checks, because the
 * redemption cap is enforced *in SQL* and a test that stubbed the database
 * would be testing the wrong thing entirely.
 *
 *     npm run verify:pilot
 */

import "dotenv/config";
import { randomUUID } from "crypto";
import { and, eq, isNull, sql } from "drizzle-orm";
import { db } from "../src/lib/db";
import {
  licence,
  licenceReminder,
  monitorAlert,
  monitorEnvironment,
  organization,
  pilotCode,
  pilotRedemption,
  user,
} from "../src/lib/db/schema";
import { issueLocalGrant, verifyStoredLicence, isLocalGrant } from "../src/lib/licence/grant";
import { buildLicencePayload } from "../src/lib/licence/sign";
import { normalisePilotCode, PILOT_CODE, PILOT_MAX_REDEMPTIONS } from "../src/lib/licence/pilot";
import { dueMilestone } from "../src/lib/licence/renewals";
import { FEATURES, GRACE_PERIOD_DAYS, TIER_FEATURES } from "../src/lib/licence/types";
import { acknowledgeAlert } from "../src/lib/db/queries/monitoring";
import { readPaynowStatus } from "../src/lib/payments/paynow";
import { verifyStripeSignature } from "../src/lib/payments/stripe";
import { createHash, createHmac } from "crypto";

let passed = 0;
let failed = 0;

function check(label: string, condition: boolean) {
  if (condition) {
    console.log(`  \x1b[32mPASS\x1b[0m  ${label}`);
    passed++;
  } else {
    console.log(`  \x1b[31mFAIL\x1b[0m  ${label}`);
    failed++;
  }
}

async function main() {
  console.log("\n\x1b[1mArchon — pilot, grant and payment self-check\x1b[0m\n");

  // ── Code normalisation ────────────────────────────────────────────────
  check(
    "a code typed without hyphens is accepted",
    normalisePilotCode(PILOT_CODE.replace(/-/g, "")) === normalisePilotCode(PILOT_CODE),
  );
  check(
    "a code typed in lower case with spaces is accepted",
    normalisePilotCode(` ${PILOT_CODE.toLowerCase()} `) === normalisePilotCode(PILOT_CODE),
  );
  check(
    "a different code does not normalise to the pilot code",
    normalisePilotCode("ARCHON-PILOT-XXXX-YYYY") !== normalisePilotCode(PILOT_CODE),
  );

  // ── Local grants ──────────────────────────────────────────────────────
  const orgId = `verify-org-${randomUUID()}`;
  const payload = buildLicencePayload({
    organizationId: orgId,
    organizationName: "Verification Laboratory",
    tier: "max",
    months: 2,
  });

  // Force the HMAC path regardless of whether this machine holds the issuing key.
  const savedSigningKey = process.env.LICENCE_SIGNING_KEY;
  delete process.env.LICENCE_SIGNING_KEY;

  const grant = issueLocalGrant(payload);
  check("a locally-issued grant is recognised as local", isLocalGrant(grant));

  const verified = verifyStoredLicence(grant);
  check("a locally-issued grant verifies", verified.valid);
  check(
    "the grant round-trips its tier",
    verified.valid && verified.payload.tier === "max",
  );
  check(
    "the grant round-trips its organization",
    verified.valid && verified.payload.org === orgId,
  );

  // Tamper with the payload, keeping the MAC.
  const [body, mac] = grant.slice("arcg1.".length).split(".");
  const decoded = JSON.parse(
    Buffer.from(body.replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"),
  );
  decoded.exp = decoded.exp + 60 * 60 * 24 * 3650;
  const forgedBody = Buffer.from(JSON.stringify(decoded), "utf8")
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const forged = `arcg1.${forgedBody}.${mac}`;

  check(
    "a grant with an extended expiry is REJECTED",
    verifyStoredLicence(forged).valid === false,
  );

  // A grant minted under a different deployment secret must not verify here.
  const otherSecret = "a-completely-different-deployment-secret-value";
  const otherMac = createHmac("sha256", `archon.licence.grant.v1:${otherSecret}`)
    .update(Buffer.from(JSON.stringify(payload), "utf8"))
    .digest()
    .toString("base64")
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  check(
    "a grant from another deployment is REJECTED",
    verifyStoredLicence(`arcg1.${body}.${otherMac}`).valid === false,
  );

  check("garbage in the grant slot is rejected", verifyStoredLicence("arcg1.nonsense").valid === false);

  if (savedSigningKey) process.env.LICENCE_SIGNING_KEY = savedSigningKey;

  // ── Stripe webhook signature ──────────────────────────────────────────
  //
  // Both payment endpoints are public and unauthenticated at the transport
  // level — neither provider can hold a session — so in each case the
  // signature or hash *is* the authentication, and it is the only thing
  // standing between the endpoint and somebody asserting that an order was
  // paid. Both get checked here.
  const secret = "whsec_verification_secret";
  const rawBody = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
  const now = Math.floor(Date.now() / 1000);
  const goodSig = createHmac("sha256", secret).update(`${now}.${rawBody}`).digest("hex");

  check(
    "a correctly signed Stripe event is accepted",
    verifyStripeSignature(rawBody, `t=${now},v1=${goodSig}`, secret).ok,
  );
  check(
    "a Stripe event with a wrong signature is REJECTED",
    !verifyStripeSignature(rawBody, `t=${now},v1=${"0".repeat(64)}`, secret).ok,
  );
  check(
    "a Stripe event with a missing header is REJECTED",
    !verifyStripeSignature(rawBody, null, secret).ok,
  );

  const stale = now - 4000;
  const staleSig = createHmac("sha256", secret).update(`${stale}.${rawBody}`).digest("hex");
  check(
    "a replayed Stripe event outside the tolerance window is REJECTED",
    !verifyStripeSignature(rawBody, `t=${stale},v1=${staleSig}`, secret).ok,
  );

  check(
    "a Stripe event whose body was altered is REJECTED",
    !verifyStripeSignature(rawBody.replace("evt_1", "evt_2"), `t=${now},v1=${goodSig}`, secret).ok,
  );

  // ── Paynow callback authentication ────────────────────────────────────
  const paynowKey = "verification-integration-key";
  process.env.PAYNOW_INTEGRATION_KEY = paynowKey;

  const callbackFields = (status: string): Array<[string, string]> => [
    ["reference", "order-under-test"],
    ["paynowreference", "PN-12345"],
    ["amount", "9000.00"],
    ["status", status],
    ["pollurl", "https://www.paynow.co.zw/interface/pollstatus/abc"],
  ];

  const paynowBody = (
    fields: Array<[string, string]>,
    opts: { key?: string; omitHash?: boolean } = {},
  ) => {
    const hash = createHash("sha512")
      .update(fields.map(([, v]) => v).join("") + (opts.key ?? paynowKey), "utf8")
      .digest("hex")
      .toUpperCase();
    const parts = fields.map(([k, v]) => `${k}=${encodeURIComponent(v)}`);
    if (!opts.omitHash) parts.push(`hash=${hash}`);
    return parts.join("&");
  };

  const paid = readPaynowStatus(paynowBody(callbackFields("Paid")));
  check("a correctly hashed Paynow 'Paid' callback is accepted", paid.status === "paid");
  check(
    "the order reference is read from the callback",
    paid.reference === "order-under-test",
  );

  check(
    "a Paynow callback with no hash is REJECTED",
    readPaynowStatus(paynowBody(callbackFields("Paid"), { omitHash: true })).status === "failed",
  );

  check(
    "a Paynow callback hashed with another integration key is REJECTED",
    readPaynowStatus(paynowBody(callbackFields("Paid"), { key: "some-other-key" })).status ===
      "failed",
  );

  // The attack that matters: take a genuine "still pending" callback and edit
  // the status to Paid without being able to recompute the hash.
  const forgedStatus = paynowBody(callbackFields("Created")).replace("status=Created", "status=Paid");
  const forgedResult = readPaynowStatus(forgedStatus);
  check(
    "a Paynow callback whose status was altered to Paid is REJECTED",
    forgedResult.status === "failed" && !forgedResult.reference,
  );

  check(
    "a cancelled Paynow payment does not grant a licence",
    readPaynowStatus(paynowBody(callbackFields("Cancelled"))).status === "failed",
  );
  check(
    "an in-flight Paynow payment reports pending rather than paid",
    readPaynowStatus(paynowBody(callbackFields("Sent"))).status === "pending",
  );
  check(
    "'Awaiting Delivery' counts as paid",
    readPaynowStatus(paynowBody(callbackFields("Awaiting Delivery"))).status === "paid",
  );

  // ── Redemption cap, against the real database ─────────────────────────
  const codeValue = `VERIFYCAP${Date.now()}`;
  const codeId = randomUUID();
  const cap = 3;

  await db.insert(pilotCode).values({
    id: codeId,
    code: codeValue,
    displayCode: codeValue,
    maxRedemptions: cap,
    tier: "max",
    durationDays: 60,
    note: "verification",
  });

  // The conditional UPDATE is the whole cap mechanism. Run it more times than
  // the cap allows and count how many actually claimed a slot.
  let claims = 0;
  for (let i = 0; i < cap + 4; i++) {
    const [claimed] = await db
      .update(pilotCode)
      .set({ redemptionCount: sql`${pilotCode.redemptionCount} + 1` })
      .where(
        and(
          eq(pilotCode.code, codeValue),
          isNull(pilotCode.disabledAt),
          sql`${pilotCode.redemptionCount} < ${pilotCode.maxRedemptions}`,
        ),
      )
      .returning();
    if (claimed) claims++;
  }

  check(`the cap stops redemption at exactly ${cap}`, claims === cap);

  const [afterCap] = await db.select().from(pilotCode).where(eq(pilotCode.code, codeValue)).limit(1);
  check(
    "the counter never exceeds the maximum",
    !!afterCap && afterCap.redemptionCount === cap,
  );

  // Concurrent claims must not oversell the last slot.
  await db.update(pilotCode).set({ redemptionCount: cap - 1 }).where(eq(pilotCode.code, codeValue));

  const racers = await Promise.all(
    Array.from({ length: 8 }, () =>
      db
        .update(pilotCode)
        .set({ redemptionCount: sql`${pilotCode.redemptionCount} + 1` })
        .where(
          and(
            eq(pilotCode.code, codeValue),
            sql`${pilotCode.redemptionCount} < ${pilotCode.maxRedemptions}`,
          ),
        )
        .returning(),
    ),
  );
  check(
    "eight simultaneous claims for one remaining place yield exactly one winner",
    racers.filter((r) => r.length > 0).length === 1,
  );

  // ── One pilot per laboratory ──────────────────────────────────────────
  const [anyUser] = await db.select({ id: user.id }).from(user).limit(1);
  const [anyOrg] = await db.select({ id: organization.id }).from(organization).limit(1);

  if (anyOrg) {
    const first = randomUUID();
    await db.insert(pilotRedemption).values({
      id: first,
      pilotCodeId: codeId,
      organizationId: anyOrg.id,
      redeemedBy: anyUser?.id ?? null,
    });

    let secondRejected = false;
    try {
      await db.insert(pilotRedemption).values({
        id: randomUUID(),
        pilotCodeId: codeId,
        organizationId: anyOrg.id,
        redeemedBy: anyUser?.id ?? null,
      });
    } catch {
      secondRejected = true;
    }
    check("a laboratory cannot redeem a second pilot code", secondRejected);

    await db.delete(pilotRedemption).where(eq(pilotRedemption.id, first));
  } else {
    console.log("  \x1b[33mSKIP\x1b[0m  one-pilot-per-laboratory (no organization in the database)");
  }

  // ── What each tier unlocks ────────────────────────────────────────────
  //
  // Compliance and live monitoring are paid. Asserted here rather than trusted
  // to the map, because moving a capability between tiers is a one-line change
  // that silently gives away — or silently withdraws — a whole feature.
  check(
    "the read-only Archive tier grants no compliance/accreditation",
    !TIER_FEATURES.free.includes(FEATURES.ACCREDITATION),
  );
  check(
    "the read-only Archive tier grants no real-time monitoring",
    !TIER_FEATURES.free.includes(FEATURES.MONITORING),
  );
  check(
    "Professional grants compliance/accreditation",
    TIER_FEATURES.pro.includes(FEATURES.ACCREDITATION),
  );
  check(
    "Professional grants real-time monitoring",
    TIER_FEATURES.pro.includes(FEATURES.MONITORING),
  );
  check(
    "Accredited inherits both",
    TIER_FEATURES.max.includes(FEATURES.ACCREDITATION) &&
      TIER_FEATURES.max.includes(FEATURES.MONITORING),
  );
  check(
    "audit chain and e-signatures are still gated by nothing",
    TIER_FEATURES.free.length === 0 &&
      !Object.values(FEATURES).some((f) => String(f).includes("signature")),
  );

  // ── Alert acknowledgement is org-scoped ───────────────────────────────
  //
  // This updated on alert id alone, so any signed-in user could acknowledge any
  // laboratory's alert — silencing a freezer excursion warning in somebody
  // else's building. Possession of an id is never authorization.
  if (anyOrg) {
    // Build the fixture rather than hoping one exists — a security regression
    // test that quietly no-ops is worse than none, because it reports green.
    const envId = randomUUID();
    const alertId = randomUUID();

    await db.insert(monitorEnvironment).values({
      id: envId,
      organizationId: anyOrg.id,
      name: "Verification freezer",
      parameters: [],
    });

    await db.insert(monitorAlert).values({
      id: alertId,
      environmentId: envId,
      parameter: "temperature",
      value: "-12",
      threshold: "-20",
      direction: "above",
      kind: "threshold",
    });

    const foreign = await acknowledgeAlert(alertId, "verification-user", randomUUID());
    check("acknowledging another organization's alert is REFUSED", foreign === undefined);

    const [stillUnacknowledged] = await db
      .select({ acknowledged: monitorAlert.acknowledged })
      .from(monitorAlert)
      .where(eq(monitorAlert.id, alertId))
      .limit(1);
    check(
      "the foreign attempt left the alert untouched",
      stillUnacknowledged?.acknowledged === false,
    );

    // Needs a real user id — `acknowledged_by` is a foreign key. The refusal
    // above never reaches the write, so it is unaffected by this.
    if (anyUser) {
      const own = await acknowledgeAlert(alertId, anyUser.id, anyOrg.id);
      check("the owning organization can still acknowledge it", !!own);
    }

    await db.delete(monitorAlert).where(eq(monitorAlert.id, alertId));
    await db.delete(monitorEnvironment).where(eq(monitorEnvironment.id, envId));
  }

  // ── Grace period ──────────────────────────────────────────────────────
  //
  // Grace is applied when a licence is read, not baked into the signature, so
  // these assertions guard the boundary a customer actually experiences.
  const daysAgo = (n: number) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

  check("a licence 1 day past expiry is in grace, not expired", dueMilestone(daysAgo(1)) === "EXPIRED");
  check(
    `a licence ${GRACE_PERIOD_DAYS - 1} days past expiry is still in grace`,
    dueMilestone(daysAgo(GRACE_PERIOD_DAYS - 1)) === "EXPIRED",
  );
  check(
    `grace ends exactly at day ${GRACE_PERIOD_DAYS}`,
    dueMilestone(daysAgo(GRACE_PERIOD_DAYS)) === "GRACE_ENDED",
  );
  check(
    "well past grace stays ended",
    dueMilestone(daysAgo(400)) === "GRACE_ENDED",
  );
  // A pilot has no invoice in flight, so it gets no grace — it would otherwise
  // silently become a 74-day evaluation instead of the 60 it was offered as.
  check(
    "a pilot gets no grace — it stops the day it expires",
    dueMilestone(daysAgo(1), false) === "GRACE_ENDED",
  );

  // ── Renewal reminders ─────────────────────────────────────────────────
  //
  // The milestone must be the *closest* one not yet passed. A licence first
  // seen 45 days out must get the 30-day reminder when it reaches 30, not an
  // immediate 60-day one for a deadline that has already gone by — a reminder
  // describing the wrong horizon reads as a system not paying attention.
  const inDays = (n: number) => new Date(Date.now() + n * 24 * 60 * 60 * 1000);

  check("a licence 90 days out is due no reminder", dueMilestone(inDays(90)) === null);
  check("a licence 61 days out is due no reminder", dueMilestone(inDays(61)) === null);
  check("a licence 59 days out is due the 60-day reminder", dueMilestone(inDays(59)) === "T_60");
  check("a licence 45 days out is still the 60-day reminder", dueMilestone(inDays(45)) === "T_60");
  check("a licence 29 days out is due the 30-day reminder", dueMilestone(inDays(29)) === "T_30");
  check("a licence 6 days out is due the 7-day reminder", dueMilestone(inDays(6)) === "T_7");
  check("a lapsed licence is due the expiry notice", dueMilestone(inDays(-3)) === "EXPIRED");

  // Duplicate suppression is a database constraint, not application logic —
  // the sweep runs every thirty minutes and would otherwise mail on every pass.
  if (anyOrg) {
    // Create our own licence row rather than depending on one happening to
    // exist — a concurrency check that silently skips is a check that is not
    // running in exactly the environments where it matters most.
    const tempLicenceId = randomUUID();
    await db.insert(licence).values({
      id: tempLicenceId,
      organizationId: anyOrg.id,
      token: "verify-only-not-a-real-token",
      tier: "pro",
      features: [],
      issuedAt: new Date(),
      expiresAt: new Date(Date.now() + 40 * 24 * 60 * 60 * 1000),
      reference: "VERIFY-TEMP",
      source: "manual",
      revokedAt: new Date(), // revoked, so it can never affect real entitlements
      revokedReason: "Verification fixture.",
    });

    const anyLicence = { id: tempLicenceId };

    {
      const claim = {
        licenceId: anyLicence.id,
        organizationId: anyOrg.id,
        milestone: "VERIFY_T_60",
        sentTo: [],
      };

      const [first] = await db
        .insert(licenceReminder)
        .values({ id: randomUUID(), ...claim })
        .onConflictDoNothing({
          target: [licenceReminder.licenceId, licenceReminder.milestone],
        })
        .returning();

      const [second] = await db
        .insert(licenceReminder)
        .values({ id: randomUUID(), ...claim })
        .onConflictDoNothing({
          target: [licenceReminder.licenceId, licenceReminder.milestone],
        })
        .returning();

      check("the first sweep claims the reminder milestone", !!first);
      check("a second sweep claims nothing — no duplicate email", !second);

      // Eight concurrent sweeps must produce exactly one sender.
      await db
        .delete(licenceReminder)
        .where(
          and(
            eq(licenceReminder.licenceId, anyLicence.id),
            eq(licenceReminder.milestone, "VERIFY_T_60"),
          ),
        );

      const racers = await Promise.all(
        Array.from({ length: 8 }, () =>
          db
            .insert(licenceReminder)
            .values({ id: randomUUID(), ...claim })
            .onConflictDoNothing({
              target: [licenceReminder.licenceId, licenceReminder.milestone],
            })
            .returning(),
        ),
      );
      check(
        "eight simultaneous sweeps produce exactly one reminder",
        racers.filter((r) => r.length > 0).length === 1,
      );

      await db
        .delete(licenceReminder)
        .where(
          and(
            eq(licenceReminder.licenceId, anyLicence.id),
            eq(licenceReminder.milestone, "VERIFY_T_60"),
          ),
        );
    }

    await db.delete(licence).where(eq(licence.id, tempLicenceId));
  }

  // ── Expiry degrades rather than locks out ─────────────────────────────
  const expiredPayload = buildLicencePayload({
    organizationId: orgId,
    organizationName: "Verification Laboratory",
    tier: "max",
    months: 1,
  });
  expiredPayload.exp = Math.floor(Date.now() / 1000) - 60;
  const expiredGrant = issueLocalGrant(expiredPayload);
  const expiredVerified = verifyStoredLicence(expiredGrant);
  check(
    "an expired pilot grant still verifies cryptographically",
    expiredVerified.valid,
  );
  check(
    "its expiry is in the past, so entitlements fall back to the read-only Archive tier",
    expiredVerified.valid && expiredVerified.payload.exp * 1000 < Date.now(),
  );

  // Clean up.
  await db.delete(pilotRedemption).where(eq(pilotRedemption.pilotCodeId, codeId));
  await db.delete(pilotCode).where(eq(pilotCode.id, codeId));
  await db.delete(licence).where(eq(licence.organizationId, orgId));

  console.log(
    `\n  ${passed} passed, ${failed} failed\n`,
  );
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
