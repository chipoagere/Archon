"use server";

import { db } from "@/src/lib/db";
import { auditLog, user as userTable } from "@/src/lib/db/schema";
import { getSession } from "@/src/lib/auth/get-session";
import { getOrgContext, resolveResourceOrg, type ResourceKind } from "@/src/lib/auth/access";
import { headers } from "next/headers";
import { desc, eq, and, gte, lte, inArray, type SQL } from "drizzle-orm";
import { getMember } from "../db/queries/members";
import { getOrganizationBySlug } from "../db/queries/organizations";
import { appendAuditEntry, verifyAuditChain, type ChainVerification } from "@/src/lib/audit/chain";
import { toCsv } from "@/src/lib/csv";

export type AuditAction =
  | "CREATE" | "UPDATE" | "DELETE" | "VIEW" | "DOWNLOAD" | "LOGIN" | "LOGOUT"
  | "CREATE_TEMPLATE" | "USE_TEMPLATE" | "DELETE_TEMPLATE"
  | "IMPORT_SAMPLES"
  | "ARCHIVE_NOTEBOOK" | "RESTORE_NOTEBOOK"
  | "UPLOAD_DATASET" | "DELETE_DATASET" | "DOWNLOAD_DATASET" | "GENERATE_DATASET"
  | "ADD_SUPPLIER" | "UPDATE_SUPPLIER" | "DELETE_SUPPLIER"
  | "ADD_STOCK_ITEM" | "UPDATE_STOCK_ITEM" | "ADJUST_STOCK_QUANTITY" | "DELETE_STOCK_ITEM"
  | "ISSUE_BADGE" | "REVOKE_BADGE" | "UPDATE_PURCHASE_ORDER"
  | "ADD_EQUIPMENT" | "UPDATE_EQUIPMENT" | "LOG_MAINTENANCE" | "DELETE_EQUIPMENT"
  | "CREATE_COMPLIANCE_FRAMEWORK" | "UPDATE_COMPLIANCE_FRAMEWORK" | "DELETE_COMPLIANCE_FRAMEWORK"
  | "CREATE_STORAGE_UNIT" | "UPDATE_STORAGE_UNIT" | "DELETE_STORAGE_UNIT"
  | "STORE_SPECIMEN" | "REMOVE_SPECIMEN"
  | "CREATE_MONITOR_ENVIRONMENT" | "UPDATE_MONITOR_ENVIRONMENT" | "DELETE_MONITOR_ENVIRONMENT"
  | "REGISTER_DEVICE" | "UPDATE_DEVICE" | "REVOKE_DEVICE" | "ROTATE_DEVICE_TOKEN"
  | "MONITOR_ALERT"
  | "LOG_STOCK_USAGE" | "ASSIGN_EQUIPMENT" | "END_EQUIPMENT_USAGE"
  // Governance — previously unaudited, now required.
  | "INVITE_MEMBER" | "CANCEL_INVITATION" | "ACCEPT_INVITATION"
  | "CHANGE_MEMBER_ROLE" | "REMOVE_MEMBER" | "UPDATE_MEMBER_PERMISSIONS"
  | "CREATE_API_KEY" | "REVOKE_API_KEY"
  | "CREATE_WEBHOOK" | "UPDATE_WEBHOOK" | "DELETE_WEBHOOK"
  | "CREATE_CONNECTOR" | "UPDATE_CONNECTOR" | "DELETE_CONNECTOR" | "SYNC_CONNECTOR"
  | "UPDATE_ORGANIZATION"
  // Accreditation
  | "SIGN_RECORD" | "INVALIDATE_SIGNATURE"
  | "FINALIZE_NOTEBOOK" | "ADMIN_OVERRIDE_IMMUTABLE" | "RESTORE_VERSION"
  | "CREATE_NONCONFORMITY" | "UPDATE_NONCONFORMITY" | "CLOSE_NONCONFORMITY"
  | "CREATE_CAPA_ACTION" | "UPDATE_CAPA_ACTION"
  | "CREATE_COMPETENCY" | "GRANT_COMPETENCY" | "REVOKE_COMPETENCY"
  | "LOG_CALIBRATION" | "UPDATE_CALIBRATION_SCHEDULE"
  | "GENERATE_EVIDENCE_PACK" | "VERIFY_AUDIT_CHAIN" | "ANCHOR_AUDIT_CHAIN" | "EMAIL_CHAIN_ANCHOR"
  | "DOWNLOAD_ANCHOR_BUNDLE"
  | "RUN_COMPLIANCE_SWEEP" | "ADOPT_FRAMEWORK" | "DROP_FRAMEWORK"
  | "CONNECTOR_WRITE"
  | "AI_COMPLIANCE_SCAN" | "AI_SUGGEST_CONNECTOR_CHECKS" | "APPROVE_CONNECTOR_CHECK" | "REJECT_CONNECTOR_CHECK"
  // Staff attendance
  | "CLOCK_IN" | "CLOCK_OUT" | "CREATE_TIME_ENTRY" | "UPDATE_TIME_ENTRY" | "DELETE_TIME_ENTRY"
  // Sample quality gate and reporting
  | "REJECT_SAMPLE" | "EMAIL_SAMPLE_REPORT"
  | "REQUEST_RESULT_CORRECTION" | "RESOLVE_RESULT_CORRECTION" | "CANCEL_RESULT_CORRECTION"
  | "CORRECT_AND_ESCALATE_RESULT" | "RETRACT_SAMPLE_REPORT" | "SEND_RETRACTION_NOTICE"
  // Daily instrument checks (ISO/IEC 17025 6.4.10)
  | "CREATE_INSTRUMENT_CHECK" | "UPDATE_INSTRUMENT_CHECK"
  | "RECORD_INSTRUMENT_CHECK" | "RETURN_EQUIPMENT_TO_SERVICE"
  // Dynamic LIMS configuration. Every one of these changes what the laboratory
  // collects or how it judges a result, so an assessor asking "who widened this
  // reference range, and when" must be answerable — which is the spec's open
  // question about auditing admin changes, answered yes.
  | "CREATE_LAB_FIELD" | "UPDATE_LAB_FIELD" | "REORDER_LAB_FIELDS" | "DEACTIVATE_LAB_FIELD"
  | "CREATE_LAB_ID_TEMPLATE" | "UPDATE_LAB_ID_TEMPLATE" | "ACTIVATE_LAB_ID_TEMPLATE"
  | "CREATE_SAMPLE_TYPE" | "UPDATE_SAMPLE_TYPE" | "DEACTIVATE_SAMPLE_TYPE" | "DELETE_SAMPLE_TYPE"
  | "CREATE_TEST_GROUP" | "UPDATE_TEST_GROUP" | "DELETE_TEST_GROUP"
  | "CREATE_LAB_TEST" | "UPDATE_LAB_TEST" | "DELETE_LAB_TEST"
  | "UPDATE_REFERENCE_RANGES" | "REORDER_LAB_TESTS"
  // Clinical registration and results
  | "REGISTER_PATIENT" | "UPDATE_PATIENT" | "CREATE_VISIT" | "UPDATE_VISIT"
  | "REGISTER_SAMPLES" | "ENTER_RESULTS" | "CRITICAL_RESULT"
  // Internal quality control (ISO 15189 §7.3.7.2)
  | "CREATE_CONTROL_MATERIAL" | "UPDATE_CONTROL_MATERIAL"
  | "SET_IQC_LIMITS" | "RECORD_IQC_RUN" | "EXCLUDE_IQC_RUN"
  // External quality assessment / proficiency testing (§7.3.7.3)
  | "CREATE_EQA_SCHEME" | "UPDATE_EQA_SCHEME"
  | "CREATE_EQA_ROUND" | "UPDATE_EQA_ROUND" | "ATTACH_EQA_REPORT"
  // Management review (§8.9)
  | "CREATE_MANAGEMENT_REVIEW" | "SIGN_MANAGEMENT_REVIEW" | "UPDATE_MANAGEMENT_REVIEW_ACTION";

export type AuditResourceType =
  | "PROJECT" | "NOTEBOOK" | "ORGANIZATION" | "USER" | "SAMPLE"
  | "WORKFLOW" | "SOP" | "PROTOCOL_TEMPLATE" | "PROTOCOL_EXECUTION"
  | "NOTEBOOK_TEMPLATE" | "NOTEBOOK_ARCHIVE" | "NOTEBOOK_VERSION" | "DATASET"
  | "SUPPLIER" | "STOCK_ITEM" | "EQUIPMENT"
  | "COMPLIANCE_FRAMEWORK"
  | "STORAGE_UNIT" | "SPECIMEN_LOCATION"
  | "MONITOR_ENVIRONMENT"
  | "INTEGRATION"
  | "ATTACHMENT"
  | "CONNECTOR"
  | "MEMBER" | "INVITATION" | "API_KEY" | "WEBHOOK"
  | "SIGNATURE" | "NONCONFORMITY" | "CAPA_ACTION"
  | "COMPETENCY" | "CALIBRATION" | "EVIDENCE_PACK"
  | "COMPLIANCE_SCAN"
  | "COMPLIANCE_AI_FINDING"
  | "TIME_ENTRY"
  | "INSTRUMENT_CHECK"
  | "LAB_FIELD" | "LAB_ID_TEMPLATE" | "SAMPLE_TYPE" | "TEST_GROUP" | "LAB_TEST"
  | "PATIENT" | "PATIENT_VISIT" | "SAMPLE_RESULT"
  | "AUDIT_ANCHOR"
  | "CONTROL_MATERIAL" | "IQC_ANALYTE_LIMIT" | "IQC_RUN"
  | "EQA_SCHEME" | "EQA_ROUND"
  | "MANAGEMENT_REVIEW";

/**
 * Maps an audit resource type to the ownership chain used to resolve which
 * organization the record belongs to. Types absent from this map either carry
 * their org explicitly at the call site or are the organization itself.
 */
const RESOURCE_KIND: Partial<Record<AuditResourceType, ResourceKind>> = {
  PROJECT: "project",
  NOTEBOOK: "notebook",
  NOTEBOOK_ARCHIVE: "notebook",
  SAMPLE: "sample",
  WORKFLOW: "workflow",
  SOP: "sop",
  PROTOCOL_TEMPLATE: "protocolTemplate",
  PROTOCOL_EXECUTION: "protocolExecution",
  DATASET: "dataset",
  SUPPLIER: "supplier",
  STOCK_ITEM: "stockItem",
  EQUIPMENT: "equipment",
  STORAGE_UNIT: "storageUnit",
  MONITOR_ENVIRONMENT: "monitorEnvironment",
  ATTACHMENT: "attachment",
  LAB_FIELD: "labFieldDefinition",
  LAB_ID_TEMPLATE: "labIdTemplate",
  SAMPLE_TYPE: "labSampleType",
  TEST_GROUP: "labTestGroup",
  LAB_TEST: "labTest",
  PATIENT: "patient",
  PATIENT_VISIT: "patientVisit",
  SAMPLE_RESULT: "sampleResult",
  MANAGEMENT_REVIEW: "managementReview",
};

interface LogEventParams {
  action: AuditAction;
  resourceType: AuditResourceType;
  resourceId: string;
  metadata?: Record<string, unknown>;
  /** Preferred — supply directly when the caller already knows it. */
  organizationId?: string;
  /** Alternative when only the slug is in hand. */
  orgSlug?: string;
}

/**
 * Resolve the owning organization for an audit entry.
 *
 * Order of preference: explicit id, explicit slug, the resource's own ownership
 * chain, and finally — for ORGANIZATION-typed events — the resource id itself.
 */
async function resolveOrganizationId(params: LogEventParams): Promise<string | null> {
  if (params.organizationId) return params.organizationId;

  if (params.orgSlug) {
    const org = await getOrganizationBySlug(params.orgSlug);
    if (org) return org.id;
  }

  if (params.resourceType === "ORGANIZATION") return params.resourceId;

  const kind = RESOURCE_KIND[params.resourceType];
  if (kind) return await resolveResourceOrg(kind, params.resourceId);

  return null;
}

/**
 * Write one entry to the tamper-evident audit trail.
 *
 * Never throws — a failure to log must not roll back the user's work, but it is
 * reported loudly to the server console so an operator notices. Regulated
 * actions that must not proceed unlogged should call `appendAuditEntry`
 * directly and handle the error.
 */
export async function logAuditEvent(params: LogEventParams): Promise<void> {
  try {
    const session = await getSession();
    if (!session) return;

    const organizationId = await resolveOrganizationId(params);

    if (!organizationId) {
      console.error(
        `[Archon] Audit entry could not be attributed to an organization ` +
          `(${params.action} on ${params.resourceType}:${params.resourceId}). ` +
          `Pass organizationId or orgSlug to logAuditEvent.`,
      );
      return;
    }

    // Every legitimate caller already resolved organizationId from a resource
    // or org the current user has standing in, so this is a no-op for them.
    // It exists for the caller this function cannot see: `logAuditEvent` is
    // itself an exported "use server" function, so it is directly callable
    // over the network with an arbitrary organizationId — without this check
    // anyone signed in could forge entries into another laboratory's
    // tamper-evident audit trail.
    const membership = await getMember(organizationId, session.user.id);
    if (!membership) {
      console.error(
        `[Archon] Refused an audit entry for an organization the caller does ` +
          `not belong to (user ${session.user.id}, org ${organizationId}, ` +
          `${params.action} on ${params.resourceType}:${params.resourceId}).`,
      );
      return;
    }

    const headerList = await headers();

    await appendAuditEntry({
      organizationId,
      userId: session.user.id,
      action: params.action,
      resourceType: params.resourceType,
      resourceId: params.resourceId,
      metadata: params.metadata ?? {},
      ipAddress:
        headerList.get("x-forwarded-for")?.split(",")[0].trim() ||
        headerList.get("x-real-ip") ||
        null,
      userAgent: headerList.get("user-agent") ?? null,
    });
  } catch (error) {
    console.error("[Archon] Audit log write failed:", error);
  }
}

// ──────────────────────────────────────────────────────────────────────────────
// Reading the trail
// ──────────────────────────────────────────────────────────────────────────────

export interface AuditQueryFilters {
  action?: string;
  resourceType?: string;
  userId?: string;
  from?: string;
  to?: string;
  limit?: number;
}

/**
 * Fetch audit entries for an organization. Strictly scoped by
 * `organizationId`, so an entry can never surface in another tenant's log.
 */
export async function getAuditLogsAction(orgSlug: string, filters: AuditQueryFilters = {}) {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return { error: "Unauthorized" as const };
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only owners and admins may read the audit trail" as const };
  }

  const conditions: SQL[] = [eq(auditLog.organizationId, ctx.organizationId)];
  if (filters.action) conditions.push(eq(auditLog.action, filters.action));
  if (filters.resourceType) conditions.push(eq(auditLog.resourceType, filters.resourceType));
  if (filters.userId) conditions.push(eq(auditLog.userId, filters.userId));
  if (filters.from) conditions.push(gte(auditLog.timestamp, new Date(filters.from)));
  if (filters.to) conditions.push(lte(auditLog.timestamp, new Date(filters.to)));

  const logs = await db
    .select({
      id: auditLog.id,
      chainIndex: auditLog.chainIndex,
      action: auditLog.action,
      resourceType: auditLog.resourceType,
      resourceId: auditLog.resourceId,
      metadata: auditLog.metadata,
      ipAddress: auditLog.ipAddress,
      userAgent: auditLog.userAgent,
      timestamp: auditLog.timestamp,
      entryHash: auditLog.entryHash,
      userName: userTable.name,
      userEmail: userTable.email,
    })
    .from(auditLog)
    .leftJoin(userTable, eq(auditLog.userId, userTable.id))
    .where(and(...conditions))
    .orderBy(desc(auditLog.timestamp))
    .limit(Math.min(filters.limit ?? 500, 5000));

  return { success: true as const, logs };
}

// ──────────────────────────────────────────────────────────────────────────────
// Integrity verification
// ──────────────────────────────────────────────────────────────────────────────

/**
 * Recompute the organization's entire audit chain and report whether it is
 * intact. This is the control an assessor asks to see demonstrated live.
 */
export async function verifyAuditChainAction(
  orgSlug: string,
): Promise<{ error: string } | { success: true; verification: ChainVerification }> {
  const ctx = await getOrgContext(orgSlug);
  if (!ctx) return { error: "Unauthorized" };
  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only owners and admins may verify the audit trail" };
  }

  const verification = await verifyAuditChain(ctx.organizationId);

  await logAuditEvent({
    action: "VERIFY_AUDIT_CHAIN",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: {
      valid: verification.valid,
      totalEntries: verification.totalEntries,
      breaks: verification.breaks.length,
      head: verification.head,
    },
  });

  return { success: true, verification };
}

// ──────────────────────────────────────────────────────────────────────────────
// Exports
// ──────────────────────────────────────────────────────────────────────────────

const INVENTORY_RESOURCE_TYPES = ["SUPPLIER", "STOCK_ITEM", "EQUIPMENT"] as const;

export async function exportAuditLogsAction(organizationId: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const member = await getMember(organizationId, session.user.id);
  if (member?.role !== "admin" && member?.role !== "owner") {
    return { error: "Unauthorized" };
  }

  try {
    const logs = await db
      .select({
        chainIndex: auditLog.chainIndex,
        timestamp: auditLog.timestamp,
        userName: userTable.name,
        userEmail: userTable.email,
        action: auditLog.action,
        resourceType: auditLog.resourceType,
        resourceId: auditLog.resourceId,
        ipAddress: auditLog.ipAddress,
        metadata: auditLog.metadata,
        entryHash: auditLog.entryHash,
        previousHash: auditLog.previousHash,
      })
      .from(auditLog)
      .leftJoin(userTable, eq(auditLog.userId, userTable.id))
      .where(eq(auditLog.organizationId, organizationId))
      .orderBy(desc(auditLog.timestamp));

    const csvContent = toCsv(
      [
        "Chain #", "Timestamp (UTC)", "User", "Email", "Action",
        "Resource Type", "Resource ID", "IP Address", "Details",
        "Entry Hash", "Previous Hash",
      ],
      logs.map((log) => [
        log.chainIndex,
        log.timestamp.toISOString(),
        log.userName ?? "Unknown",
        log.userEmail ?? "",
        log.action,
        log.resourceType,
        log.resourceId,
        log.ipAddress,
        JSON.stringify(log.metadata),
        log.entryHash,
        log.previousHash,
      ]),
    );

    await logAuditEvent({
      action: "DOWNLOAD",
      resourceType: "ORGANIZATION",
      resourceId: organizationId,
      organizationId,
      metadata: { type: "AUDIT_LOG_CSV", entries: logs.length },
    });

    return { success: true, data: csvContent };
  } catch (error) {
    console.error("Audit export failed:", error);
    return { error: "Failed to export logs" };
  }
}

export async function exportInventoryLogsAction(organizationId: string) {
  const session = await getSession();
  if (!session) return { error: "Unauthorized" };

  const member = await getMember(organizationId, session.user.id);
  if (member?.role !== "admin" && member?.role !== "owner") {
    return { error: "Unauthorized" };
  }

  try {
    const logs = await db
      .select({
        timestamp: auditLog.timestamp,
        userName: userTable.name,
        userEmail: userTable.email,
        action: auditLog.action,
        resourceType: auditLog.resourceType,
        resourceId: auditLog.resourceId,
        ipAddress: auditLog.ipAddress,
        metadata: auditLog.metadata,
      })
      .from(auditLog)
      .leftJoin(userTable, eq(auditLog.userId, userTable.id))
      .where(
        and(
          eq(auditLog.organizationId, organizationId),
          inArray(auditLog.resourceType, [...INVENTORY_RESOURCE_TYPES]),
        ),
      )
      .orderBy(desc(auditLog.timestamp));

    const csvContent = toCsv(
      ["Timestamp (UTC)", "User", "Email", "Action", "Resource Type", "Resource ID", "IP Address", "Details"],
      logs.map((log) => [
        log.timestamp.toISOString(),
        log.userName ?? "Unknown",
        log.userEmail ?? "",
        log.action,
        log.resourceType,
        log.resourceId,
        log.ipAddress,
        JSON.stringify(log.metadata),
      ]),
    );

    await logAuditEvent({
      action: "DOWNLOAD",
      resourceType: "ORGANIZATION",
      resourceId: organizationId,
      organizationId,
      metadata: { type: "INVENTORY_LOG_CSV", entries: logs.length },
    });

    return { success: true, data: csvContent };
  } catch (error) {
    console.error("Inventory log export failed:", error);
    return { error: "Failed to export inventory logs" };
  }
}
