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
const months = Number(one("months") ?? 12);
const reference = one("ref")?.trim();
const note = one("note")?.trim();
const extraFeatures = (args.feature ?? []) as Feature[];

if (!organizationId) {
  fail("--org is required. Get it from the customer's Settings → Billing page.");
}
if (!organizationName) {
  fail('--name is required, e.g. --name "Africa University Research Laboratory".');
}
if (!["free", "pro", "max"].includes(tier)) {
  fail(`--tier must be free, pro or max (got "${tier}").`);
}
if (!Number.isFinite(months) || months < 1 || months > 60) {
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
const wildcard = organizationId === "*";

console.log(`
${line}
Archon licence issued
${line}

  Laboratory   ${payload.name}
  Organization ${payload.org}${wildcard ? "   ← valid on ANY deployment" : ""}
  Tier         ${TIER_LABELS[tier]}
  Term         ${months} month${months === 1 ? "" : "s"}, expires ${expires.toDateString()}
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
