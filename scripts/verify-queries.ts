/**
 * Query execution self-check.
 *
 *     npm run verify:queries
 *
 * Type-checking proved nothing about these. Drizzle's `sql` template emits
 * interpolated columns *unqualified*, so a hand-written subquery can compile
 * cleanly, pass `tsc`, pass `next build`, and then either throw at runtime
 * ("column reference is ambiguous") or — worse — bind to the wrong table and
 * return a silently incorrect number.
 *
 * Both happened. This runs every aggregate query against the real database so
 * the failure mode is caught here rather than by a customer.
 */

import "dotenv/config";
import { eq, and, count, sql } from "drizzle-orm";
import { db } from "../src/lib/db";
import {
  organization,
  project,
  notebook,
  sample,
  sop,
  equipment,
  member,
  electronicSignature,
  competency,
  competencyRecord,
  nonconformity,
  capaAction,
  auditLog,
} from "../src/lib/db/schema";
import { assessReadiness } from "../src/lib/compliance/readiness";
import { generateEvidencePack } from "../src/lib/compliance/evidence-pack";
import { verifyAuditChain } from "../src/lib/audit/chain";

let pass = 0;
let fail = 0;

async function check(name: string, run: () => Promise<unknown>) {
  try {
    await run();
    pass++;
    console.log(`  PASS  ${name}`);
  } catch (error) {
    fail++;
    const message = error instanceof Error ? error.message : String(error);
    console.log(`  FAIL  ${name}\n        ${message.split("\n")[0]}`);
  }
}

async function main() {
  console.log("\nArchon — query execution self-check\n");

  const [org] = await db.select({ id: organization.id }).from(organization).limit(1);
  if (!org) {
    console.error("  No organization in the database. Sign up first, then re-run.\n");
    process.exit(1);
  }
  const orgId = org.id;

  const [anyMember] = await db
    .select({ userId: member.userId })
    .from(member)
    .where(eq(member.organizationId, orgId))
    .limit(1);

  // ── Onboarding guide counts ────────────────────────────────────────────────
  await check("onboarding: project count", () =>
    db.select({ n: count() }).from(project).where(eq(project.organizationId, orgId)),
  );
  await check("onboarding: notebook entries joined to project", () =>
    db
      .select({ n: count() })
      .from(notebook)
      .innerJoin(project, eq(notebook.projectId, project.id))
      .where(and(eq(project.organizationId, orgId), eq(notebook.type, "ENTRY"))),
  );
  await check("onboarding: samples joined to project", () =>
    db
      .select({ n: count() })
      .from(sample)
      .innerJoin(project, eq(sample.projectId, project.id))
      .where(eq(project.organizationId, orgId)),
  );
  await check("onboarding: signatures", () =>
    db
      .select({ n: count() })
      .from(electronicSignature)
      .where(eq(electronicSignature.organizationId, orgId)),
  );
  await check("onboarding: sops / equipment / members", async () => {
    await db.select({ n: count() }).from(sop).where(eq(sop.organizationId, orgId));
    await db.select({ n: count() }).from(equipment).where(eq(equipment.organizationId, orgId));
    await db.select({ n: count() }).from(member).where(eq(member.organizationId, orgId));
  });

  // ── Competency statistics ──────────────────────────────────────────────────
  await check("competency: filtered aggregates", () =>
    db
      .select({
        competent: sql<number>`COUNT(*) FILTER (WHERE ${competencyRecord.status} = 'COMPETENT')::int`,
        expired: sql<number>`COUNT(*) FILTER (WHERE ${competencyRecord.status} = 'EXPIRED')::int`,
      })
      .from(competencyRecord)
      .where(eq(competencyRecord.organizationId, orgId)),
  );
  await check("competency: defined count", () =>
    db.select({ n: count() }).from(competency).where(eq(competency.organizationId, orgId)),
  );

  // ── Quality register ───────────────────────────────────────────────────────
  await check("quality: nonconformity aggregates", () =>
    db
      .select({
        total: sql<number>`COUNT(*)::int`,
        open: sql<number>`COUNT(*) FILTER (WHERE ${nonconformity.status} NOT IN ('CLOSED','CANCELLED'))::int`,
      })
      .from(nonconformity)
      .where(eq(nonconformity.organizationId, orgId)),
  );

  // The join that was silently returning zero.
  await check("evidence pack: CAPA action count per nonconformity", async () => {
    const rows = await db
      .select({
        reference: nonconformity.reference,
        actionCount: sql<number>`COUNT(${capaAction.id})::int`,
      })
      .from(nonconformity)
      .leftJoin(capaAction, eq(capaAction.nonconformityId, nonconformity.id))
      .where(eq(nonconformity.organizationId, orgId))
      .groupBy(nonconformity.id);

    // Cross-check against a direct count so a wrong-but-successful query is
    // caught, not just a throwing one.
    for (const row of rows) {
      const [direct] = await db
        .select({ n: count() })
        .from(capaAction)
        .innerJoin(nonconformity, eq(capaAction.nonconformityId, nonconformity.id))
        .where(eq(nonconformity.reference, row.reference));
      if ((direct?.n ?? 0) !== row.actionCount) {
        throw new Error(
          `action count mismatch for ${row.reference}: join said ${row.actionCount}, direct count said ${direct?.n}`,
        );
      }
    }
  });

  // ── Audit ──────────────────────────────────────────────────────────────────
  await check("audit: activity chart aggregates", () =>
    db
      .select({
        date: sql<string>`DATE(${auditLog.timestamp})`,
        n: sql<number>`COUNT(*)::int`,
      })
      .from(auditLog)
      .where(eq(auditLog.organizationId, orgId))
      .groupBy(sql`DATE(${auditLog.timestamp})`),
  );
  await check("audit: chain verification", () => verifyAuditChain(orgId));

  // ── The two heavyweight consumers ──────────────────────────────────────────
  await check("readiness: full assessment", () => assessReadiness(orgId));
  await check("evidence pack: full generation", () =>
    generateEvidencePack({
      organizationId: orgId,
      frameworkCode: "ALL",
      generatedByName: "Self Check",
      generatedByUserId: anyMember?.userId ?? null,
    }),
  );
}

main()
  .then(() => {
    console.log(`\n  ${pass} passed, ${fail} failed\n`);
    process.exit(fail > 0 ? 1 : 0);
  })
  .catch((error) => {
    console.error("\nSelf-check errored:", error);
    process.exit(1);
  });
