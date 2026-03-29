"use server";

import { db } from "@/src/lib/db";
import { auditLog } from "@/src/lib/db/schema";
import { getSession } from "@/src/lib/auth/get-session";
import { headers } from "next/headers";
import { desc } from "drizzle-orm";
import { getMember } from "../db/queries/members";

export type AuditAction =
  | "CREATE" | "UPDATE" | "DELETE" | "VIEW" | "DOWNLOAD" | "LOGIN" | "LOGOUT"
  | "CREATE_TEMPLATE" | "USE_TEMPLATE" | "DELETE_TEMPLATE"
  | "ARCHIVE_NOTEBOOK" | "RESTORE_NOTEBOOK"
  | "UPLOAD_DATASET" | "DELETE_DATASET" | "DOWNLOAD_DATASET"
  | "ADD_SUPPLIER" | "UPDATE_SUPPLIER" | "DELETE_SUPPLIER"
  | "ADD_STOCK_ITEM" | "UPDATE_STOCK_ITEM" | "ADJUST_STOCK_QUANTITY" | "DELETE_STOCK_ITEM"
  | "ADD_EQUIPMENT" | "UPDATE_EQUIPMENT" | "LOG_MAINTENANCE" | "DELETE_EQUIPMENT"
  | "CREATE_COMPLIANCE_FRAMEWORK" | "UPDATE_COMPLIANCE_FRAMEWORK" | "DELETE_COMPLIANCE_FRAMEWORK";

interface LogEventParams {
  action: AuditAction;
  resourceType:
    | "PROJECT" | "NOTEBOOK" | "ORGANIZATION" | "USER" | "SAMPLE"
    | "WORKFLOW" | "SOP" | "PROTOCOL_TEMPLATE" | "PROTOCOL_EXECUTION"
    | "NOTEBOOK_TEMPLATE" | "NOTEBOOK_ARCHIVE" | "DATASET"
    | "SUPPLIER" | "STOCK_ITEM" | "EQUIPMENT"
    | "COMPLIANCE_FRAMEWORK";
  resourceId: string;
  metadata?: Record<string, unknown>;
}

export async function logAuditEvent({ action, resourceType, resourceId, metadata = {} }: LogEventParams) {
  try {
    const session = await getSession();
    if (!session) return;

    const headerList = await headers();
    const ip = headerList.get("x-forwarded-for") || "unknown";
    const userAgent = headerList.get("user-agent") || "unknown";

    await db.insert(auditLog).values({
      id: crypto.randomUUID(),
      userId: session.user.id,
      action,
      resourceType,
      resourceId,
      metadata,
      ipAddress: ip,
      userAgent: userAgent,
      timestamp: new Date(),
    });
  } catch (error) {
    console.error("Audit log failed:", error);
  }
}

export async function exportAuditLogsAction(organizationId: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const member = await getMember(organizationId, session.user.id);
  const role = member?.role;

  if (role !== "admin" && role !== "owner") {
    return { error: "Unauthorized" };
  }

  try {
    const logs = await db.query.auditLog.findMany({
      with: {
        user: true,
      },
      orderBy: desc(auditLog.timestamp),
    });

    const headersList = ["Timestamp", "User", "Action", "Resource Type", "Resource ID", "IP Address", "Metadata"];
    const rows = logs.map(log => [
      log.timestamp.toISOString(),
      log.user?.name || "Unknown",
      log.action,
      log.resourceType,
      log.resourceId,
      log.ipAddress,
      JSON.stringify(log.metadata)
    ]);

    const csvContent = [
      headersList.join(","),
      ...rows.map(row => row.map(cell => `"${(cell || "").toString().replace(/"/g, '""')}"`).join(','))
    ].join("\n");

    await logAuditEvent({
      action: "DOWNLOAD",
      resourceType: "ORGANIZATION",
      resourceId: organizationId,
      metadata: { type: "AUDIT_LOG_CSV" }
    });

    return { success: true, data: csvContent };
  } catch (error) {
    console.error("Export failed:", error);
    return { error: "Failed to export logs" };
  }
}
