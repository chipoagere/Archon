/**
 * Mint a licence key for a customer.
 *
 *     npm run licence:issue -- --org <id> --name "<laboratory>" --tier pro --months 12
 *
 * Run this on your issuing machine — the one holding `LICENCE_SIGNING_KEY` —
 * and never on a deployment a customer can reach. The key it prints is the
 * whole product: paste it to the customer, they install it under
 * Settings → Billing, and their deployment verifies it offline against the
 * public key it already ships with. No phone-home, no licence server, nothing
 * to be down on a Friday.
 *
 * The signing action `issueLicenceAction` does the same job from a web UI, but
 * only on a deployment that holds the private key. A command-line tool is the
 * safer default: it means the key that can mint an unlimited licence for every
 * customer in the field never has to exist on an internet-facing machine.
 *
 * ── Arguments ───────────────────────────────────────────────────────────────
 *   --org      The customer's organization id, from their Settings → Billing
 *              page. Pass "*" for a key valid on any deployment — useful for a
 *              demo or an evaluation, dangerous for anything else, since one
 *              leaked wildcard key licenses the entire field.
 *   --name     The laboratory's name. Shown to them on their billing page, and
 *              signed, so it cannot be edited after issue.
 *   --tier     free | pro | max          (default: pro)
 *   --months   Term length, 1–60         (default: 12)
 *   --until    Fixed end date, YYYY-MM-DD. Use instead of --months when the
 *              agreement ends on a stated day — a grant closing, a financial
 *              year end — rather than after a duration.
 *   --ref      Invoice or purchase-order number. Signed, so a dispute two
 *              years later can be settled from the key itself.
 *   --note     Free text, also signed.
 *   --feature  An extra capability beyond the tier's set. Repeatable.
 */

import "dotenv/config";
import { buildLicencePayload, signLicence, verifyLicence } from "../src/lib/licence/sign";
import { TIER_FEATURES, TIER_LABELS, FEATURES, type Tier, type Feature } from "../src/lib/licence/types";

const line = "─".repeat(74);

function fail(message: string): never {
  console.error(`\n[Archon] ${message}\n`);
  process.exit(1);
}

/** Parse `--flag value` pairs; repeated flags collect into an array. */
function parseArgs(argv: string[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (!token.startsWith("--")) continue;
    const key = token.slice(2);
    const value = argv[i + 1];
    if (value === undefined || value.startsWith("--")) {
      fail(`--${key} needs a value.`);
    }
    (out[key] ??= []).push(value);
    i++;
  }
  return out;
}

const args = parseArgs(process.argv.slice(2));
const one = (key: string): string | undefined => args[key]?.[0];

if (!process.env.LICENCE_SIGNING_KEY) {
  fail(
    "LICENCE_SIGNING_KEY is not set, so nothing can be signed.\n\n" +
      "If you have never issued a licence, run `npm run licence:keygen` once and\n" +
      "store the private key in your password manager. If you have, put it in the\n" +
      ".env of this machine only — never in a deployment.",
  );
}

const organizationId = one("org")?.trim();
const organizationName = one("name")?.trim();
const tier = (one("tier")?.trim() ?? "pro") as Tier;
const monthsArg = one("months");
const untilArg = one("until")?.trim();
const months = Number(monthsArg ?? 12);
const reference = one("ref")?.trim();
const note = one("note")?.trim();
const extraFeatures = (args.feature ?? []) as Feature[];

/**
 * Fixed expiry date, as an alternative to a term in months.
 *
 * Institutional agreements end on a date, not after a duration: a grant closes
 * on 31 March, a financial year ends on 30 June, a framework agreement runs to
 * a stated day. Issuing "12 months from whenever I ran the command" against a
 * contract like that produces a licence that expires at the wrong time, and the
 * expiry is inside the signature so it cannot be nudged afterwards.
 */
function parseUntil(value: string): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    fail(`--until must be a date in YYYY-MM-DD form (got "${value}").`);
  }

  // End of the stated day, UTC. A licence dated "to 31 March" is understood by
  // both parties to cover the whole of the 31st, not to lapse at midnight as it
  // begins.
  const date = new Date(`${value}T23:59:59Z`);
  if (Number.isNaN(date.getTime())) fail(`--until is not a real date: "${value}".`);

  if (date.getTime() <= Date.now()) {
    fail(`--until is in the past (${value}). A licence that has already expired is not useful.`);
  }

  const fiveYears = new Date();
  fiveYears.setFullYear(fiveYears.getFullYear() + 5);
  if (date.getTime() > fiveYears.getTime()) {
    fail(
      `--until is more than five years away (${value}).\n\n` +
        "Long-dated keys are a support trap: rotating the signing key invalidates\n" +
        "them, and nothing prompts a renewal conversation in the meantime.",
    );
  }

  return date;
}

if (!organizationId) {
  fail("--org is required. Get it from the customer's Settings → Billing page.");
}
if (!organizationName) {
  fail('--name is required, e.g. --name "Africa University Research Laboratory".');
}
if (!["free", "pro", "max"].includes(tier)) {
  fail(`--tier must be free, pro or max (got "${tier}").`);
}
if (monthsArg !== undefined && untilArg !== undefined) {
  fail(
    "Use either --months or --until, not both.\n\n" +
      "  --months 12            a term measured from today\n" +
      "  --until 2027-03-31     a fixed end date, to match a contract",
  );
}
if (untilArg === undefined && (!Number.isFinite(months) || months < 1 || months > 60)) {
  fail("--months must be a whole number between 1 and 60.");
}

const known = new Set<string>(Object.values(FEATURES));
for (const feature of extraFeatures) {
  if (!known.has(feature)) {
    fail(`Unknown --feature "${feature}". Known: ${Object.values(FEATURES).join(", ")}`);
  }
}

const payload = buildLicencePayload({
  organizationId,
  organizationName,
  tier,
  months,
  reference,
  note,
  extraFeatures,
});

// A fixed end date overrides the computed term. Set before signing, so the date
// the customer was sold is the date inside the signature.
if (untilArg) {
  payload.exp = Math.floor(parseUntil(untilArg).getTime() / 1000);
}

const token = signLicence(payload);

// Verify what we just signed, with the same code path a customer's deployment
// will use. A key that does not verify is worse than no key: it turns up as a
// support ticket days later, after the invoice has been paid.
const check = verifyLicence(token);
if (!check.valid) {
  fail(
    `The signed key did not verify: ${check.reason}\n\n` +
      "This usually means LICENCE_PUBLIC_KEY on this machine does not match\n" +
      "LICENCE_SIGNING_KEY. They must be the pair from one `licence:keygen` run.",
  );
}

const expires = new Date(payload.exp * 1000);
/**
 * Rendered in UTC, not local time.
 *
 * `--until 2027-03-31` stores end-of-day UTC, which in a UTC+2 office prints as
 * 1 April in local time — so a key sold against a contract ending 31 March
 * would be handed over described as expiring the following day. The date on the
 * invoice and the date in the signature have to read the same.
 */
const expiresUtc = expires.toISOString().slice(0, 10);
const wildcard = organizationId === "*";

console.log(`
${line}
Archon licence issued
${line}

  Laboratory   ${payload.name}
  Organization ${payload.org}${wildcard ? "   ← valid on ANY deployment" : ""}
  Tier         ${TIER_LABELS[tier]}
  Term         ${
    untilArg
      ? `fixed end date, expires ${expiresUtc} 23:59:59 UTC`
      : `${months} month${months === 1 ? "" : "s"}, expires ${expiresUtc} UTC`
  }
  Capabilities ${payload.features.length ? payload.features.join(", ") : "(none — free tier)"}${
    extraFeatures.length ? `\n               includes extras: ${extraFeatures.join(", ")}` : ""
  }${reference ? `\n  Reference    ${reference}` : ""}${note ? `\n  Note         ${note}` : ""}

${line}
Send this key to the customer. They install it at
Settings → Billing → Install a licence key.
${line}

${token}

${line}${
  wildcard
    ? `
WARNING — this is a wildcard key. It licenses every Archon deployment it is
pasted into, not just this customer's. Use it only for a demo you control, and
keep the term short.
${line}`
    : ""
}
Tier ${TIER_LABELS[tier]} normally grants: ${
  TIER_FEATURES[tier].length ? TIER_FEATURES[tier].join(", ") : "no paid capabilities"
}
${line}
`);
