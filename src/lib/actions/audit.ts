"use server";

import { db } from "@/src/lib/db";
import { auditLog } from "@/src/lib/db/schema";
import { getSession } from "@/src/lib/auth/get-session";
import { headers } from "next/headers";
import { desc, inArray, and } from "drizzle-orm";
import { getMember } from "../db/queries/members";

export type AuditAction =
  | "CREATE" | "UPDATE" | "DELETE" | "VIEW" | "DOWNLOAD" | "LOGIN" | "LOGOUT"
  | "CREATE_TEMPLATE" | "USE_TEMPLATE" | "DELETE_TEMPLATE"
  | "ARCHIVE_NOTEBOOK" | "RESTORE_NOTEBOOK"
  | "UPLOAD_DATASET" | "DELETE_DATASET" | "DOWNLOAD_DATASET"
  | "ADD_SUPPLIER" | "UPDATE_SUPPLIER" | "DELETE_SUPPLIER"
  | "ADD_STOCK_ITEM" | "UPDATE_STOCK_ITEM" | "ADJUST_STOCK_QUANTITY" | "DELETE_STOCK_ITEM"
  | "ADD_EQUIPMENT" | "UPDATE_EQUIPMENT" | "LOG_MAINTENANCE" | "DELETE_EQUIPMENT"
  | "CREATE_COMPLIANCE_FRAMEWORK" | "UPDATE_COMPLIANCE_FRAMEWORK" | "DELETE_COMPLIANCE_FRAMEWORK"
  | "CREATE_STORAGE_UNIT" | "UPDATE_STORAGE_UNIT" | "DELETE_STORAGE_UNIT"
  | "STORE_SPECIMEN" | "REMOVE_SPECIMEN"
  | "CREATE_MONITOR_ENVIRONMENT" | "UPDATE_MONITOR_ENVIRONMENT" | "DELETE_MONITOR_ENVIRONMENT"
  | "LOG_STOCK_USAGE" | "ASSIGN_EQUIPMENT" | "END_EQUIPMENT_USAGE";

interface LogEventParams {
  action: AuditAction;
  resourceType:
    | "PROJECT" | "NOTEBOOK" | "ORGANIZATION" | "USER" | "SAMPLE"
    | "WORKFLOW" | "SOP" | "PROTOCOL_TEMPLATE" | "PROTOCOL_EXECUTION"
    | "NOTEBOOK_TEMPLATE" | "NOTEBOOK_ARCHIVE" | "DATASET"
    | "SUPPLIER" | "STOCK_ITEM" | "EQUIPMENT"
    | "COMPLIANCE_FRAMEWORK"
    | "STORAGE_UNIT" | "SPECIMEN_LOCATION"
    | "MONITOR_ENVIRONMENT"
    | "INTEGRATION"
    | "ATTACHMENT"
    | "CONNECTOR";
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

const INVENTORY_RESOURCE_TYPES = ["SUPPLIER", "STOCK_ITEM", "EQUIPMENT"] as const;

export async function exportInventoryLogsAction(organizationId: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const orgMembers = await db.query.member.findMany({
    where: (m: any, { eq }: any) => eq(m.organizationId, organizationId),
    columns: { userId: true },
  });
  const userIds = orgMembers.map((m: any) => m.userId);

  const role = (await getMember(organizationId, session.user.id))?.role;
  if (role !== "admin" && role !== "owner") {
    return { error: "Unauthorized" };
  }

  try {
    const logs = await db.query.auditLog.findMany({
      with: { user: true },
      where: and(
        inArray(auditLog.userId, userIds.length > 0 ? userIds : [""]),
        inArray(auditLog.resourceType, [...INVENTORY_RESOURCE_TYPES])
      ),
      orderBy: desc(auditLog.timestamp),
    });

    const headersList = ["Timestamp", "User", "Email", "Action", "Resource Type", "Resource ID", "IP Address", "Details"];
    const rows = logs.map((log: any) => [
      log.timestamp.toISOString(),
      log.user?.name || "Unknown",
      log.user?.email || "",
      log.action,
      log.resourceType,
      log.resourceId,
      log.ipAddress,
      JSON.stringify(log.metadata),
    ]);

    const csvContent = [
      headersList.join(","),
      ...rows.map((row: any[]) =>
        row.map((cell: any) => `"${(cell || "").toString().replace(/"/g, '""')}"`).join(",")
      ),
    ].join("\n");

    await logAuditEvent({
      action: "DOWNLOAD",
      resourceType: "ORGANIZATION",
      resourceId: organizationId,
      metadata: { type: "INVENTORY_LOG_CSV" },
    });

    return { success: true, data: csvContent };
  } catch (error) {
    console.error("Inventory log export failed:", error);
    return { error: "Failed to export inventory logs" };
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
