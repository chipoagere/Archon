/**
 * Demo account health check.
 *
 *     npm run demo:check
 *
 * Confirms the demo laboratory is in a state worth showing someone: the audit
 * chain verifies, the licence resolves, and the readiness assessment produces a
 * believable score with real gaps rather than a suspicious 100%.
 *
 * Also lists every organisation in the database, so it is obvious at a glance
 * whether demo data has leaked into a real account.
 */

import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "../src/lib/db";
import { organization } from "../src/lib/db/schema";
import { verifyAuditChain } from "../src/lib/audit/chain";
import { assessReadiness, topGaps } from "../src/lib/compliance/readiness";
import { getEntitlements } from "../src/lib/licence/entitlements";

const DEMO_SLUG = "demo-lab";

async function main() {
  console.log("\nArchon — demo account check\n");

  const orgs = await db.select().from(organization);
  console.log("Organisations in this database:");
  for (const o of orgs) {
    console.log(`   ${o.slug === DEMO_SLUG ? "[demo] " : "       "}${o.name}  (/${o.slug})`);
  }

  const [demo] = await db
    .select()
    .from(organization)
    .where(eq(organization.slug, DEMO_SLUG))
    .limit(1);

  if (!demo) {
    console.log(`\nNo "${DEMO_SLUG}" organisation. Run: npm run demo:seed\n`);
    process.exit(1);
  }

  const [chain, entitlements, readiness] = await Promise.all([
    verifyAuditChain(demo.id),
    getEntitlements(demo.id),
    assessReadiness(demo.id),
  ]);

  console.log(
    `\nAudit chain    ${chain.valid ? "VERIFIED" : "BROKEN"} · ` +
      `${chain.totalEntries} entries · ${chain.breaks.length} break(s)`,
  );
  console.log(`Licence        ${entitlements.tier} · ${entitlements.features.length} capabilities`);
  console.log(`Readiness      ${readiness.overallScore}% overall\n`);

  for (const f of readiness.frameworks) {
    console.log(`   ${String(f.score).padStart(3)}%   ${f.name}`);
  }

  const gaps = topGaps(readiness, 8);
  console.log(`\nGaps the dashboard will surface (${gaps.length}):`);
  for (const g of gaps) {
    console.log(`   [${g.state === "NOT_SATISFIED" ? "missing" : "partial"}] ${g.title}`);
  }

  // A demo that scores 100% looks fabricated; one that scores near zero looks
  // broken. Flag either so the dataset stays persuasive.
  const problems: string[] = [];
  if (!chain.valid) problems.push("audit chain does not verify");
  if (readiness.overallScore >= 100) problems.push("readiness is 100% — no gaps left to demonstrate");
  if (readiness.overallScore < 40) problems.push("readiness is very low — the demo will look broken");
  if (gaps.length === 0) problems.push("no gaps for the dashboard to show");

  if (problems.length) {
    console.log("\nProblems:");
    for (const p of problems) console.log(`   - ${p}`);
    console.log("");
    process.exit(1);
  }

  console.log("\nDemo account looks good.\n");
  process.exit(0);
}

main().catch((error) => {
  console.error("\nCheck failed:", error);
  process.exit(1);
});
