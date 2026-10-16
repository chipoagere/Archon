/**
 * Give every unlicensed laboratory on this deployment its evaluation period.
 *
 *     npx tsx scripts/start-trials.ts            # list what would happen
 *     npx tsx scripts/start-trials.ts --apply    # do it
 *
 * ## Why this script exists
 *
 * Recording work became a licensed capability. Before that, a laboratory with
 * no licence had a complete working notebook; after it, that same laboratory is
 * read-only. Deploying the change without this script would stop work in every
 * laboratory already using an unlicensed installation, with no notice, which is
 * not a thing to do to a laboratory that keeps its records in your software.
 *
 * Running it hands each of them thirty days at the top tier and a date on the
 * billing page, which is the same offer a new laboratory gets. Nobody loses
 * anything they already wrote either way — an unlicensed laboratory keeps its
 * records, readable and exportable, indefinitely.
 *
 * Idempotent: `startTrial` refuses a laboratory that has ever held a licence,
 * so running it twice grants nothing twice, and a laboratory whose trial has
 * already expired is not quietly given a second one.
 */

import "dotenv/config";
import { isNull, eq } from "drizzle-orm";
import { db } from "../src/lib/db";
import { licence, organization } from "../src/lib/db/schema";
import { startTrial } from "../src/lib/licence/trial";
import { TRIAL_DAYS, TRIAL_TIER, TIER_LABELS } from "../src/lib/licence/types";

const APPLY = process.argv.includes("--apply");

async function main() {
  const orgs = await db
    .select({ id: organization.id, name: organization.name, slug: organization.slug })
    .from(organization)
    .leftJoin(licence, eq(licence.organizationId, organization.id))
    .where(isNull(licence.id))
    .orderBy(organization.createdAt);

  console.log(
    `\nArchon — evaluation licences\n\n` +
      `  ${orgs.length} laborator${orgs.length === 1 ? "y" : "ies"} has never held a licence.\n` +
      `  Each would get ${TRIAL_DAYS} days of ${TIER_LABELS[TRIAL_TIER]}.\n`,
  );

  if (!orgs.length) {
    console.log("  Nothing to do.\n");
    return;
  }

  for (const org of orgs) {
    if (!APPLY) {
      console.log(`  would grant   ${org.slug}  (${org.name})`);
      continue;
    }

    const result = await startTrial({
      organizationId: org.id,
      organizationName: org.name,
      userId: null,
    });

    console.log(
      result.started
        ? `  granted       ${org.slug}  until ${result.expiresAt?.toISOString().slice(0, 10)}`
        : `  skipped       ${org.slug}  (${result.reason})`,
    );
  }

  console.log(
    APPLY
      ? "\n  Done. Each laboratory's billing page now shows its end date.\n"
      : "\n  Dry run. Re-run with --apply to issue these.\n",
  );
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error("\nFailed:", error);
    process.exit(1);
  });
