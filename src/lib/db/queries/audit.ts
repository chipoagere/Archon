import { db } from "..";
import { auditLog, user } from "../schema";
import { eq, desc } from "drizzle-orm";

export async function getAuditLogs(organizationId: string) {
  // In a more complex setup, we might need to filter by projects belonging to the org
  // For now, let's fetch all logs and potentially join with user for names
  return await db.query.auditLog.findMany({
    with: {
      user: true,
    },
    orderBy: desc(auditLog.timestamp),
    limit: 100, // Limit for performance, pagination can be added later
  });
}
