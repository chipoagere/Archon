import { db } from "..";
import { auditLog, user, member } from "../schema";
import { eq, desc, gte, inArray, ne, and, sql } from "drizzle-orm";
import { format, subDays } from "date-fns";

export async function getActivityChartData(organizationId: string) {
  const thirtyDaysAgo = subDays(new Date(), 30);

  const members = await db.query.member.findMany({
    where: eq(member.organizationId, organizationId),
    columns: { userId: true },
  });
  const userIds = members.map((m) => m.userId);
  if (userIds.length === 0) return [] as { date: string; notebooks: number; attachments: number }[];

  const rows = await db
    .select({
      date: sql<string>`DATE(${auditLog.timestamp})`,
      resourceType: auditLog.resourceType,
      count: sql<number>`COUNT(*)::int`,
    })
    .from(auditLog)
    .where(
      and(
        inArray(auditLog.userId, userIds),
        gte(auditLog.timestamp, thirtyDaysAgo),
        ne(auditLog.action, "VIEW"),
      )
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
  const members = await db.query.member.findMany({
    where: eq(member.organizationId, organizationId),
    columns: { userId: true },
  });
  const userIds = members.map((m) => m.userId);
  if (userIds.length === 0) return [];

  const conditions = filterUserId
    ? and(inArray(auditLog.userId, userIds), eq(auditLog.userId, filterUserId))
    : inArray(auditLog.userId, userIds);

  return await db.query.auditLog.findMany({
    where: conditions,
    with: { user: true },
    orderBy: desc(auditLog.timestamp),
    limit: 500,
  });
}
