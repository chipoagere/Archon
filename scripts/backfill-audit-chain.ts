/**
 * One-off migration helper: attribute historical audit entries to an
 * organization and seal them into the hash chain.
 *
 *     npx tsx scripts/backfill-audit-chain.ts [--dry-run]
 *
 * Run this once, immediately after applying migration 0006, on any deployment
 * that already holds audit data.
 *
 * ── An honest statement about what this does and does not prove ──────────────
 *
 * Chaining entries retrospectively proves nothing about the period *before* the
 * chain existed: the hashes are computed from whatever the rows say now. If a
 * row was altered last year, this script will faithfully seal the altered
 * version.
 *
 * What it does achieve is that from the moment it runs, every historical entry
 * is covered by the chain, so any *future* alteration of them is detectable.
 * The evidence pack states the date chaining began, and an assessor should be
 * told plainly that integrity is provable from that date forward. Do not claim
 * otherwise.
 */

import "dotenv/config";
import { asc, eq, isNull, sql } from "drizzle-orm";
import { db } from "../src/lib/db";
import { auditLog, member, project, notebook, sample } from "../src/lib/db/schema";
import { computeEntryHash, type AuditPayload } from "../src/lib/audit/chain";

const DRY_RUN = process.argv.includes("--dry-run");

/** Resolve the owning organization for a historical entry, best effort. */
async function resolveOrganization(entry: {
  userId: string;
  resourceType: string;
  resourceId: string;
}): Promise<string | null> {
  // ORGANIZATION-typed entries name the organization directly.
  if (entry.resourceType === "ORGANIZATION") return entry.resourceId;

  // Resources that carry organizationId, or reach it through a project.
  const direct: Record<string, string> = {
    SOP: "sop",
    PROTOCOL_TEMPLATE: "protocol_template",
    DATASET: "data_set",
    SUPPLIER: "supplier",
    STOCK_ITEM: "stock_item",
    EQUIPMENT: "equipment",
    STORAGE_UNIT: "storage_unit",
    MONITOR_ENVIRONMENT: "monitor_environment",
    WORKFLOW: "workflow",
  };

  if (direct[entry.resourceType]) {
    const table = direct[entry.resourceType];
    const rows = await db.execute<{ organization_id: string }>(
      sql`SELECT organization_id FROM ${sql.identifier(table)} WHERE id = ${entry.resourceId} LIMIT 1`,
    );
    const found = rows.rows?.[0]?.organization_id;
    if (found) return found;
  }

  if (entry.resourceType === "PROJECT") {
    const [row] = await db
      .select({ orgId: project.organizationId })
      .from(project)
      .where(eq(project.id, entry.resourceId))
      .limit(1);
    if (row) return row.orgId;
  }

  if (entry.resourceType === "NOTEBOOK" || entry.resourceType === "NOTEBOOK_ARCHIVE") {
    const [row] = await db
      .select({ orgId: project.organizationId })
      .from(notebook)
      .innerJoin(project, eq(notebook.projectId, project.id))
      .where(eq(notebook.id, entry.resourceId))
      .limit(1);
    if (row) return row.orgId;
  }

  if (entry.resourceType === "SAMPLE") {
    const [row] = await db
      .select({ orgId: project.organizationId })
      .from(sample)
      .innerJoin(project, eq(sample.projectId, project.id))
      .where(eq(sample.id, entry.resourceId))
      .limit(1);
    if (row) return row.orgId;
  }

  // Last resort: if the actor belongs to exactly one organization, the entry
  // can only have been made there. Ambiguous cases are left unattributed
  // rather than guessed — a wrongly attributed audit entry is worse than none.
  const memberships = await db
    .select({ orgId: member.organizationId })
    .from(member)
    .where(eq(member.userId, entry.userId));

  if (memberships.length === 1) return memberships[0].orgId;

  return null;
}

async function main() {
  console.log(`\nArchon — audit chain backfill${DRY_RUN ? " (dry run)" : ""}\n`);

  const unattributed = await db
    .select({
      id: auditLog.id,
      userId: auditLog.userId,
      resourceType: auditLog.resourceType,
      resourceId: auditLog.resourceId,
    })
    .from(auditLog)
    .where(isNull(auditLog.organizationId));

  console.log(`Entries needing attribution: ${unattributed.length.toLocaleString()}`);

  let attributed = 0;
  let orphaned = 0;

  for (const entry of unattributed) {
    const orgId = await resolveOrganization(entry);
    if (!orgId) {
      orphaned++;
      continue;
    }
    if (!DRY_RUN) {
      await db
        .update(auditLog)
        .set({ organizationId: orgId })
        .where(eq(auditLog.id, entry.id));
    }
    attributed++;

    if (attributed % 500 === 0) {
      console.log(`  attributed ${attributed.toLocaleString()}…`);
    }
  }

  console.log(`Attributed: ${attributed.toLocaleString()}`);
  if (orphaned > 0) {
    console.log(
      `Unattributable: ${orphaned.toLocaleString()} — these reference deleted resources ` +
        `and remain readable but outside any organization's chain.`,
    );
  }

  // ── Seal each organization's chain ────────────────────────────────────────
  const orgs = await db
    .selectDistinct({ orgId: auditLog.organizationId })
    .from(auditLog)
    .where(sql`${auditLog.organizationId} IS NOT NULL`);

  console.log(`\nSealing chains for ${orgs.length} organization(s)…`);

  for (const { orgId } of orgs) {
    if (!orgId) continue;

    const entries = await db
      .select({
        id: auditLog.id,
        organizationId: auditLog.organizationId,
        userId: auditLog.userId,
        action: auditLog.action,
        resourceType: auditLog.resourceType,
        resourceId: auditLog.resourceId,
        metadata: auditLog.metadata,
        ipAddress: auditLog.ipAddress,
        userAgent: auditLog.userAgent,
        timestamp: auditLog.timestamp,
        entryHash: auditLog.entryHash,
      })
      .from(auditLog)
      .where(eq(auditLog.organizationId, orgId))
      // Deterministic order: time first, id as a stable tiebreak.
      .orderBy(asc(auditLog.timestamp), asc(auditLog.id));

    let previousHash: string | null = null;
    let index = 0;
    let sealed = 0;

    for (const entry of entries) {
      index++;

      // Already chained — adopt its hash and continue, so re-running is safe.
      if (entry.entryHash) {
        previousHash = entry.entryHash;
        continue;
      }

      const payload: AuditPayload = {
        id: entry.id,
        organizationId: entry.organizationId!,
        userId: entry.userId,
        action: entry.action,
        resourceType: entry.resourceType,
        resourceId: entry.resourceId,
        metadata: (entry.metadata ?? {}) as Record<string, unknown>,
        ipAddress: entry.ipAddress,
        userAgent: entry.userAgent,
        timestamp: entry.timestamp,
      };

      const hash = computeEntryHash(previousHash, payload);

      if (!DRY_RUN) {
        await db
          .update(auditLog)
          .set({ previousHash, entryHash: hash, chainIndex: index })
          .where(eq(auditLog.id, entry.id));
      }

      previousHash = hash;
      sealed++;
    }

    console.log(
      `  ${orgId}: ${entries.length.toLocaleString()} entries, ${sealed.toLocaleString()} newly sealed` +
        (previousHash ? `, head ${previousHash.slice(0, 16)}…` : ""),
    );
  }

  console.log(
    DRY_RUN
      ? "\nDry run complete — nothing was written.\n"
      : "\nBackfill complete.\n\n" +
          "Note for your quality manual: integrity is cryptographically provable from\n" +
          "today forward. Entries written before this backfill are now covered by the\n" +
          "chain, but their state prior to it cannot be proven. Record today's date as\n" +
          "the date audit-trail chaining was introduced.\n",
  );

  process.exit(0);
}

main().catch((error) => {
  console.error("\nBackfill failed:", error);
  process.exit(1);
});
