import { db } from "..";
import { auditLog } from "../schema";
import { eq, desc, gte, ne, and, sql } from "drizzle-orm";
import { format, subDays } from "date-fns";

/**
 * Audit reads are scoped by `auditLog.organizationId`.
 *
 * They previously resolved scope by collecting the org's member user IDs, which
 * leaked activity across organizations for anyone belonging to more than one,
 * and silently dropped entries once a member left. Scoping on the entry's own
 * organization is both correct and index-backed.
 */

export async function getActivityChartData(organizationId: string) {
  const thirtyDaysAgo = subDays(new Date(), 30);

  const rows = await db
    .select({
      date: sql<string>`DATE(${auditLog.timestamp})`,
      resourceType: auditLog.resourceType,
      count: sql<number>`COUNT(*)::int`,
    })
    .from(auditLog)
    .where(
      and(
        eq(auditLog.organizationId, organizationId),
        gte(auditLog.timestamp, thirtyDaysAgo),
        ne(auditLog.action, "VIEW"),
      ),
    )
    .groupBy(sql`DATE(${auditLog.timestamp})`, auditLog.resourceType);

  return Array.from({ length: 30 }, (_, i) => {
    const date = format(subDays(new Date(), 29 - i), "yyyy-MM-dd");
    const dayRows = rows.filter((r) => r.date === date);
    return {
      date,
      notebooks: dayRows
        .filter((r) => ["NOTEBOOK", "NOTEBOOK_TEMPLATE", "NOTEBOOK_ARCHIVE"].includes(r.resourceType))
        .reduce((sum, r) => sum + r.count, 0),
      attachments: dayRows
        .filter((r) => ["ATTACHMENT", "DATASET"].includes(r.resourceType))
        .reduce((sum, r) => sum + r.count, 0),
    };
  });
}

export async function getAuditLogs(organizationId: string, filterUserId?: string) {
  const conditions = filterUserId
    ? and(eq(auditLog.organizationId, organizationId), eq(auditLog.userId, filterUserId))
    : eq(auditLog.organizationId, organizationId);

  return await db.query.auditLog.findMany({
    where: conditions,
    with: { user: true },
    orderBy: desc(auditLog.timestamp),
    limit: 500,
  });
}

/** Entries touching one specific record — the "history of this sample" view. */
export async function getResourceHistory(
  organizationId: string,
  resourceType: string,
  resourceId: string,
) {
  return await db.query.auditLog.findMany({
    where: and(
      eq(auditLog.organizationId, organizationId),
      eq(auditLog.resourceType, resourceType),
      eq(auditLog.resourceId, resourceId),
    ),
    with: { user: true },
    orderBy: desc(auditLog.timestamp),
    limit: 200,
  });
}

/** Counts used by the accreditation readiness scoring. */
export async function getAuditCoverageStats(organizationId: string, sinceDays = 365) {
  const since = subDays(new Date(), sinceDays);

  const [row] = await db
    .select({
      total: sql<number>`COUNT(*)::int`,
      mutations: sql<number>`COUNT(*) FILTER (WHERE ${auditLog.action} <> 'VIEW')::int`,
      chained: sql<number>`COUNT(*) FILTER (WHERE ${auditLog.entryHash} IS NOT NULL)::int`,
      distinctUsers: sql<number>`COUNT(DISTINCT ${auditLog.userId})::int`,
      // Aggregate timestamps come back as strings from node-postgres, not Dates.
      earliest: sql<string | null>`MIN(${auditLog.timestamp})`,
    })
    .from(auditLog)
    .where(and(eq(auditLog.organizationId, organizationId), gte(auditLog.timestamp, since)));

  return {
    total: row?.total ?? 0,
    mutations: row?.mutations ?? 0,
    chained: row?.chained ?? 0,
    distinctUsers: row?.distinctUsers ?? 0,
    earliest: row?.earliest ? new Date(row.earliest) : null,
  };
}
