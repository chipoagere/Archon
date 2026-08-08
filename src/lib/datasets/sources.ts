/**
 * Dataset sources — what Archon can extract into a dataset.
 *
 * Each source declares the filters it accepts and the columns it can emit, and
 * knows how to fetch its own rows. Adding a source is one entry here; the
 * builder UI, the preview, the generator and the stored provenance all read
 * from this registry, so they cannot drift apart.
 *
 * Every fetch is scoped by `organizationId` at the query level, never by
 * filtering afterwards — a dataset that quietly contained another tenant's rows
 * would be the worst possible failure in a system sold on data sovereignty.
 */

import { and, asc, desc, eq, gte, inArray, lte, type SQL } from "drizzle-orm";
import { db } from "@/src/lib/db";
import {
  auditLog,
  calibrationRecord,
  equipment,
  nonconformity,
  notebook,
  project,
  protocolExecution,
  sample,
  sampleStage,
  sop,
  sopCompletion,
  stockItem,
  user,
  workflow,
  type StageDefinition,
} from "@/src/lib/db/schema";

export type DatasetSourceId =
  | "samples"
  | "sample_stage_data"
  | "notebook_entries"
  | "protocol_executions"
  | "sop_completions"
  | "audit_log"
  | "inventory"
  | "equipment"
  | "calibrations"
  | "nonconformities";

export interface DatasetFilterDefinition {
  key: string;
  label: string;
  type:
    | "project"
    | "workflow"
    | "sample-folder"
    | "date-range"
    | "select"
    | "text"
    | "boolean";
  description?: string;
  /** Static options; dynamic ones (projects, workflows) are supplied by the UI. */
  options?: { value: string; label: string }[];
}

export interface DatasetColumnDefinition {
  key: string;
  label: string;
  /** Included when the user has not chosen columns explicitly. */
  default?: boolean;
  description?: string;
}

export interface DatasetFilters {
  projectId?: string;
  workflowId?: string;
  /**
   * A sample folder — "Blood", "Tissue". Folders belong to one research, so
   * this is only meaningful alongside `projectId`; the UI enforces that by
   * offering no folders until a research is chosen.
   */
  folderId?: string;
  from?: string;
  to?: string;
  status?: string;
  action?: string;
  category?: string;
  includeArchived?: boolean;
  [key: string]: unknown;
}

export interface DatasetRow {
  [column: string]: string | number | boolean | null;
}

export interface DatasetSource {
  id: DatasetSourceId;
  label: string;
  description: string;
  group: "Research" | "Quality" | "Operations" | "Governance";
  filters: DatasetFilterDefinition[];
  columns: DatasetColumnDefinition[];
  /**
   * Extra columns discovered from the organization's own configuration —
   * workflow stage fields, for example — appended to `columns` at runtime.
   */
  dynamicColumns?: (organizationId: string, filters: DatasetFilters) => Promise<DatasetColumnDefinition[]>;
  fetch: (organizationId: string, filters: DatasetFilters, limit: number) => Promise<DatasetRow[]>;
}

// ──────────────────────────────────────────────────────────────────────────────
// Helpers
// ──────────────────────────────────────────────────────────────────────────────

const DATE_RANGE_FILTER: DatasetFilterDefinition = {
  key: "dateRange",
  label: "Date range",
  type: "date-range",
  description: "Restrict to records created within these dates.",
};

const PROJECT_FILTER: DatasetFilterDefinition = {
  key: "projectId",
  label: "Project",
  type: "project",
};

/**
 * Cut the extraction down to one kind of specimen.
 *
 * This is the filter that makes "send me the blood results" a single action
 * rather than an export followed by manual sifting in a spreadsheet — and the
 * sifting is where the errors come from.
 */
const SAMPLE_FOLDER_FILTER: DatasetFilterDefinition = {
  key: "folderId",
  label: "Sample folder",
  type: "sample-folder",
  description: "Restrict to samples filed in one folder. Choose a research first.",
};

/** Narrow to one folder, when one was chosen. */
function folderClause(filters: DatasetFilters): SQL[] {
  return filters.folderId ? [eq(sample.folderId, filters.folderId)] : [];
}

function iso(value: Date | string | null | undefined): string | null {
  if (!value) return null;
  const d = value instanceof Date ? value : new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** Build a created-at range predicate from the shared date filters. */
function dateBounds<T extends { getSQL: () => unknown }>(
  column: T,
  filters: DatasetFilters,
): SQL[] {
  const clauses: SQL[] = [];
  if (filters.from) {
    const d = new Date(filters.from);
    if (!Number.isNaN(d.getTime())) clauses.push(gte(column as never, d));
  }
  if (filters.to) {
    const d = new Date(filters.to);
    if (!Number.isNaN(d.getTime())) {
      // Inclusive of the whole end day — a user picking "to 4 March" means the
      // 4th, not midnight at its start.
      d.setHours(23, 59, 59, 999);
      clauses.push(lte(column as never, d));
    }
  }
  return clauses;
}

/** Project ids belonging to this organization, honouring a project filter. */
async function scopedProjectIds(
  organizationId: string,
  filters: DatasetFilters,
): Promise<string[]> {
  const rows = await db
    .select({ id: project.id })
    .from(project)
    .where(eq(project.organizationId, organizationId));

  const ids = rows.map((r) => r.id);
  if (filters.projectId) {
    return ids.includes(filters.projectId) ? [filters.projectId] : [];
  }
  return ids;
}

function flatten(value: unknown): string | number | boolean | null {
  if (value === null || value === undefined) return null;
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) return value.toISOString();
  return JSON.stringify(value);
}

// ──────────────────────────────────────────────────────────────────────────────
// Sources
// ──────────────────────────────────────────────────────────────────────────────

const samplesSource: DatasetSource = {
  id: "samples",
  label: "Samples",
  description: "One row per sample, with its workflow, stage and current status.",
  group: "Research",
  filters: [
    PROJECT_FILTER,
    SAMPLE_FOLDER_FILTER,
    { key: "workflowId", label: "Workflow", type: "workflow" },
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [
        { value: "IN_PROGRESS", label: "In progress" },
        { value: "COMPLETED", label: "Completed" },
        { value: "ON_HOLD", label: "On hold" },
      ],
    },
    DATE_RANGE_FILTER,
  ],
  columns: [
    { key: "externalId", label: "Sample ID", default: true },
    { key: "projectName", label: "Project", default: true },
    { key: "folderName", label: "Folder", default: true },
    { key: "workflowName", label: "Workflow", default: true },
    { key: "currentStage", label: "Current stage", default: true },
    { key: "status", label: "Status", default: true },
    { key: "assignedToName", label: "Assigned to" },
    { key: "createdByName", label: "Created by" },
    { key: "createdAt", label: "Created at", default: true },
    { key: "updatedAt", label: "Updated at" },
    { key: "stagesCompleted", label: "Stages completed" },
    { key: "stagesTotal", label: "Stages total" },
    { key: "metadata", label: "Metadata (JSON)" },
  ],
  async fetch(organizationId, filters, limit) {
    const projectIds = await scopedProjectIds(organizationId, filters);
    if (projectIds.length === 0) return [];

    const clauses: SQL[] = [inArray(sample.projectId, projectIds)];
    if (filters.workflowId) clauses.push(eq(sample.workflowId, filters.workflowId));
    if (filters.status) clauses.push(eq(sample.status, filters.status as "IN_PROGRESS"));
    clauses.push(...folderClause(filters));
    clauses.push(...dateBounds(sample.createdAt, filters));

    const rows = await db.query.sample.findMany({
      where: and(...clauses),
      with: {
        project: { columns: { name: true } },
        folder: { columns: { name: true } },
        workflow: { columns: { name: true } },
        assignee: { columns: { name: true } },
        creator: { columns: { name: true } },
        stages: { columns: { status: true } },
      },
      orderBy: desc(sample.createdAt),
      limit,
    });

    return rows.map((r) => ({
      externalId: r.externalId,
      projectName: r.project?.name ?? null,
      folderName: r.folder?.name ?? null,
      workflowName: r.workflow?.name ?? null,
      currentStage: r.currentStage,
      status: r.status,
      assignedToName: r.assignee?.name ?? null,
      createdByName: r.creator?.name ?? null,
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
      stagesCompleted: r.stages.filter((s) => s.status === "COMPLETED").length,
      stagesTotal: r.stages.length,
      metadata: flatten(r.metadata),
    }));
  },
};

/**
 * The wide, analysis-ready shape: one row per sample with every stage field
 * flattened into its own column. This is the extraction a statistician actually
 * wants, and building it by hand from the stage table is the tedium the
 * application should be removing.
 */
const sampleStageDataSource: DatasetSource = {
  id: "sample_stage_data",
  label: "Sample results (wide)",
  description:
    "One row per sample with every workflow stage field as its own column — the shape used for analysis.",
  group: "Research",
  filters: [
    PROJECT_FILTER,
    SAMPLE_FOLDER_FILTER,
    { key: "workflowId", label: "Workflow", type: "workflow" },
    {
      key: "status",
      label: "Sample status",
      type: "select",
      options: [
        { value: "IN_PROGRESS", label: "In progress" },
        { value: "COMPLETED", label: "Completed" },
        { value: "ON_HOLD", label: "On hold" },
      ],
    },
    DATE_RANGE_FILTER,
  ],
  columns: [
    { key: "externalId", label: "Sample ID", default: true },
    { key: "projectName", label: "Project", default: true },
    { key: "folderName", label: "Folder", default: true },
    { key: "workflowName", label: "Workflow" },
    { key: "status", label: "Status", default: true },
    { key: "currentStage", label: "Current stage" },
    { key: "createdAt", label: "Created at", default: true },
  ],

  async dynamicColumns(organizationId, filters) {
    const workflows = await db.query.workflow.findMany({
      where: filters.workflowId
        ? and(eq(workflow.organizationId, organizationId), eq(workflow.id, filters.workflowId))
        : eq(workflow.organizationId, organizationId),
      columns: { id: true, name: true, stages: true },
    });

    const columns: DatasetColumnDefinition[] = [];
    const seen = new Set<string>();

    for (const wf of workflows) {
      for (const stage of (wf.stages as StageDefinition[]) ?? []) {
        for (const field of stage.fields ?? []) {
          const key = `${stage.key}.${field.id}`;
          if (seen.has(key)) continue;
          seen.add(key);
          columns.push({
            key,
            label: `${stage.name} — ${field.name}${field.unit ? ` (${field.unit})` : ""}`,
            default: true,
            description: `Recorded at the ${stage.name} stage.`,
          });
        }
      }
    }

    return columns;
  },

  async fetch(organizationId, filters, limit) {
    const projectIds = await scopedProjectIds(organizationId, filters);
    if (projectIds.length === 0) return [];

    const clauses: SQL[] = [inArray(sample.projectId, projectIds)];
    if (filters.workflowId) clauses.push(eq(sample.workflowId, filters.workflowId));
    if (filters.status) clauses.push(eq(sample.status, filters.status as "IN_PROGRESS"));
    clauses.push(...folderClause(filters));
    clauses.push(...dateBounds(sample.createdAt, filters));

    const rows = await db.query.sample.findMany({
      where: and(...clauses),
      with: {
        project: { columns: { name: true } },
        folder: { columns: { name: true } },
        workflow: { columns: { name: true } },
        stages: { columns: { stageKey: true, data: true, status: true } },
      },
      orderBy: desc(sample.createdAt),
      limit,
    });

    return rows.map((r) => {
      const row: DatasetRow = {
        externalId: r.externalId,
        projectName: r.project?.name ?? null,
        folderName: r.folder?.name ?? null,
        workflowName: r.workflow?.name ?? null,
        status: r.status,
        currentStage: r.currentStage,
        createdAt: iso(r.createdAt),
      };

      for (const stage of r.stages) {
        const data = (stage.data as Record<string, unknown> | null) ?? {};
        for (const [fieldId, value] of Object.entries(data)) {
          row[`${stage.stageKey}.${fieldId}`] = flatten(value);
        }
      }

      return row;
    });
  },
};

const notebookEntriesSource: DatasetSource = {
  id: "notebook_entries",
  label: "Notebook entries",
  description: "Notebook entries with their status, author and finalization record.",
  group: "Research",
  filters: [
    PROJECT_FILTER,
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [
        { value: "DRAFT", label: "Draft" },
        { value: "FINALIZED", label: "Finalized" },
      ],
    },
    DATE_RANGE_FILTER,
  ],
  columns: [
    { key: "title", label: "Title", default: true },
    { key: "projectName", label: "Project", default: true },
    { key: "status", label: "Status", default: true },
    { key: "version", label: "Version" },
    { key: "createdByName", label: "Author", default: true },
    { key: "createdAt", label: "Created at", default: true },
    { key: "updatedAt", label: "Updated at" },
    { key: "finalizedAt", label: "Finalized at", default: true },
    { key: "isArchived", label: "Archived" },
    { key: "tags", label: "Tags" },
  ],
  async fetch(organizationId, filters, limit) {
    const projectIds = await scopedProjectIds(organizationId, filters);
    if (projectIds.length === 0) return [];

    const clauses: SQL[] = [
      inArray(notebook.projectId, projectIds),
      eq(notebook.type, "ENTRY"),
    ];
    if (filters.status) clauses.push(eq(notebook.status, filters.status as "DRAFT"));
    clauses.push(...dateBounds(notebook.createdAt, filters));

    const rows = await db.query.notebook.findMany({
      where: and(...clauses),
      with: {
        project: { columns: { name: true } },
        creator: { columns: { name: true } },
      },
      orderBy: desc(notebook.createdAt),
      limit,
    });

    // Entry bodies are deliberately excluded: they are encrypted at rest, and a
    // dataset export is not the right place to decrypt an entire notebook.
    return rows.map((r) => ({
      title: r.title,
      projectName: r.project?.name ?? null,
      status: r.status,
      version: r.currentVersion,
      createdByName: r.creator?.name ?? null,
      createdAt: iso(r.createdAt),
      updatedAt: iso(r.updatedAt),
      finalizedAt: iso(r.finalizedAt),
      isArchived: r.isArchived,
      tags: ((r.tags as string[] | null) ?? []).join("; "),
    }));
  },
};

const protocolExecutionsSource: DatasetSource = {
  id: "protocol_executions",
  label: "Protocol executions",
  description: "Every run of a protocol, with who executed it and when it completed.",
  group: "Research",
  filters: [
    PROJECT_FILTER,
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [
        { value: "IN_PROGRESS", label: "In progress" },
        { value: "COMPLETED", label: "Completed" },
        { value: "ABORTED", label: "Aborted" },
      ],
    },
    DATE_RANGE_FILTER,
  ],
  columns: [
    { key: "protocolName", label: "Protocol", default: true },
    { key: "projectName", label: "Project", default: true },
    { key: "status", label: "Status", default: true },
    { key: "executedByName", label: "Executed by", default: true },
    { key: "startedAt", label: "Started at", default: true },
    { key: "completedAt", label: "Completed at", default: true },
    { key: "stepData", label: "Step data (JSON)" },
  ],
  async fetch(organizationId, filters, limit) {
    const projectIds = await scopedProjectIds(organizationId, filters);
    if (projectIds.length === 0) return [];

    const clauses: SQL[] = [inArray(protocolExecution.projectId, projectIds)];
    if (filters.status) clauses.push(eq(protocolExecution.status, filters.status as "COMPLETED"));
    clauses.push(...dateBounds(protocolExecution.createdAt, filters));

    const rows = await db.query.protocolExecution.findMany({
      where: and(...clauses),
      with: {
        template: { columns: { name: true } },
        project: { columns: { name: true } },
        executor: { columns: { name: true } },
      },
      orderBy: desc(protocolExecution.createdAt),
      limit,
    });

    return rows.map((r) => ({
      protocolName: r.template?.name ?? null,
      projectName: r.project?.name ?? null,
      status: r.status,
      executedByName: r.executor?.name ?? null,
      startedAt: iso(r.startedAt),
      completedAt: iso(r.completedAt),
      stepData: flatten(r.stepData),
    }));
  },
};

const sopCompletionsSource: DatasetSource = {
  id: "sop_completions",
  label: "SOP completions",
  description: "Which SOPs were completed, by whom, and against which sample stage.",
  group: "Quality",
  filters: [DATE_RANGE_FILTER],
  columns: [
    { key: "sopTitle", label: "SOP", default: true },
    { key: "sopVersion", label: "Version", default: true },
    { key: "userName", label: "Completed by", default: true },
    { key: "status", label: "Status", default: true },
    { key: "completedAt", label: "Completed at", default: true },
    { key: "createdAt", label: "Started at" },
  ],
  async fetch(organizationId, filters, limit) {
    const sopRows = await db
      .select({ id: sop.id })
      .from(sop)
      .where(eq(sop.organizationId, organizationId));

    const sopIds = sopRows.map((s) => s.id);
    if (sopIds.length === 0) return [];

    const clauses: SQL[] = [inArray(sopCompletion.sopId, sopIds)];
    clauses.push(...dateBounds(sopCompletion.createdAt, filters));

    const rows = await db.query.sopCompletion.findMany({
      where: and(...clauses),
      with: {
        sop: { columns: { title: true, version: true } },
        user: { columns: { name: true } },
      },
      orderBy: desc(sopCompletion.createdAt),
      limit,
    });

    return rows.map((r) => ({
      sopTitle: r.sop?.title ?? null,
      sopVersion: r.sop?.version ?? null,
      userName: r.user?.name ?? null,
      status: r.status,
      completedAt: iso(r.completedAt),
      createdAt: iso(r.createdAt),
    }));
  },
};

const auditLogSource: DatasetSource = {
  id: "audit_log",
  label: "Audit trail",
  description: "The tamper-evident activity log — the extraction an inspector asks for.",
  group: "Governance",
  filters: [
    DATE_RANGE_FILTER,
    { key: "action", label: "Action", type: "text", description: "Exact action name, e.g. FINALIZE_NOTEBOOK." },
    { key: "resourceType", label: "Resource type", type: "text" },
  ],
  columns: [
    { key: "timestamp", label: "Timestamp", default: true },
    { key: "userName", label: "User", default: true },
    { key: "userEmail", label: "Email" },
    { key: "action", label: "Action", default: true },
    { key: "resourceType", label: "Resource type", default: true },
    { key: "resourceId", label: "Resource ID", default: true },
    { key: "ipAddress", label: "IP address" },
    { key: "metadata", label: "Details (JSON)" },
  ],
  async fetch(organizationId, filters, limit) {
    const clauses: SQL[] = [eq(auditLog.organizationId, organizationId)];
    if (filters.action) clauses.push(eq(auditLog.action, String(filters.action)));
    if (filters.resourceType) {
      clauses.push(eq(auditLog.resourceType, String(filters.resourceType)));
    }
    clauses.push(...dateBounds(auditLog.timestamp, filters));

    const rows = await db.query.auditLog.findMany({
      where: and(...clauses),
      with: { user: { columns: { name: true, email: true } } },
      orderBy: desc(auditLog.timestamp),
      limit,
    });

    return rows.map((r) => ({
      timestamp: iso(r.timestamp),
      userName: r.user?.name ?? null,
      userEmail: r.user?.email ?? null,
      action: r.action,
      resourceType: r.resourceType,
      resourceId: r.resourceId,
      ipAddress: r.ipAddress ?? null,
      metadata: flatten(r.metadata),
    }));
  },
};

const inventorySource: DatasetSource = {
  id: "inventory",
  label: "Stock inventory",
  description: "Current stock levels, reorder points and expiry dates.",
  group: "Operations",
  filters: [
    { key: "category", label: "Category", type: "text" },
    { key: "lowStockOnly", label: "Below reorder point only", type: "boolean" },
  ],
  columns: [
    { key: "name", label: "Item", default: true },
    { key: "catalogNumber", label: "Catalogue number", default: true },
    { key: "category", label: "Category", default: true },
    { key: "quantity", label: "Quantity", default: true },
    { key: "unit", label: "Unit", default: true },
    { key: "minimumQuantity", label: "Minimum quantity", default: true },
    { key: "status", label: "Status", default: true },
    { key: "location", label: "Location" },
    { key: "supplierName", label: "Supplier" },
    { key: "description", label: "Description" },
  ],
  async fetch(organizationId, filters, limit) {
    const clauses: SQL[] = [eq(stockItem.organizationId, organizationId)];
    if (filters.category) clauses.push(eq(stockItem.category, String(filters.category)));

    const rows = await db.query.stockItem.findMany({
      where: and(...clauses),
      with: { supplier: { columns: { name: true } } },
      orderBy: asc(stockItem.name),
      limit,
    });

    const mapped = rows.map((r) => ({
      name: r.name,
      catalogNumber: r.catalogNumber ?? null,
      category: r.category ?? null,
      quantity: r.quantity,
      unit: r.unit,
      minimumQuantity: r.minimumQuantity,
      status: r.status,
      location: r.location ?? null,
      supplierName: r.supplier?.name ?? null,
      description: r.description ?? null,
    }));

    if (filters.lowStockOnly) {
      return mapped.filter((r) => r.quantity <= r.minimumQuantity);
    }

    return mapped;
  },
};

const equipmentSource: DatasetSource = {
  id: "equipment",
  label: "Equipment register",
  description: "Instruments with their status, location and next service date.",
  group: "Operations",
  filters: [
    {
      key: "status",
      label: "Status",
      type: "select",
      options: [
        { value: "OPERATIONAL", label: "Operational" },
        { value: "MAINTENANCE", label: "Under maintenance" },
        { value: "OUT_OF_SERVICE", label: "Out of service" },
        { value: "RETIRED", label: "Retired" },
      ],
    },
    { key: "requiresCalibration", label: "Requires calibration only", type: "boolean" },
  ],
  columns: [
    { key: "name", label: "Equipment", default: true },
    { key: "category", label: "Category", default: true },
    { key: "manufacturer", label: "Manufacturer" },
    { key: "model", label: "Model" },
    { key: "serialNumber", label: "Serial number", default: true },
    { key: "status", label: "Status", default: true },
    { key: "location", label: "Location", default: true },
    { key: "lastMaintenanceDate", label: "Last maintenance" },
    { key: "nextMaintenanceDate", label: "Next maintenance", default: true },
    { key: "requiresCalibration", label: "Requires calibration" },
    { key: "lastCalibrationDate", label: "Last calibration" },
    { key: "nextCalibrationDate", label: "Next calibration", default: true },
  ],
  async fetch(organizationId, filters, limit) {
    const clauses: SQL[] = [eq(equipment.organizationId, organizationId)];
    if (filters.status) {
      clauses.push(eq(equipment.status, String(filters.status) as "OPERATIONAL"));
    }
    if (filters.requiresCalibration) clauses.push(eq(equipment.requiresCalibration, true));

    const rows = await db.query.equipment.findMany({
      where: and(...clauses),
      orderBy: asc(equipment.name),
      limit,
    });

    return rows.map((r) => ({
      name: r.name,
      category: r.category ?? null,
      manufacturer: r.manufacturer ?? null,
      model: r.model ?? null,
      serialNumber: r.serialNumber ?? null,
      status: r.status,
      location: r.location ?? null,
      lastMaintenanceDate: iso(r.lastMaintenanceDate),
      nextMaintenanceDate: iso(r.nextMaintenanceDate),
      requiresCalibration: r.requiresCalibration,
      lastCalibrationDate: iso(r.lastCalibrationDate),
      nextCalibrationDate: iso(r.nextCalibrationDate),
    }));
  },
};

const calibrationsSource: DatasetSource = {
  id: "calibrations",
  label: "Calibration records",
  description: "Calibration history with results and traceability to the reference standard.",
  group: "Quality",
  filters: [
    DATE_RANGE_FILTER,
    {
      key: "result",
      label: "Result",
      type: "select",
      options: [
        { value: "PASS", label: "Pass" },
        { value: "PASS_WITH_ADJUSTMENT", label: "Pass with adjustment" },
        { value: "FAIL", label: "Fail" },
        { value: "LIMITED_USE", label: "Limited use" },
      ],
    },
  ],
  columns: [
    { key: "equipmentName", label: "Equipment", default: true },
    { key: "performedAt", label: "Performed at", default: true },
    { key: "result", label: "Result", default: true },
    { key: "performedBy", label: "Performed by", default: true },
    { key: "certificateNumber", label: "Certificate", default: true },
    { key: "traceableTo", label: "Traceable to", default: true },
    { key: "measurementUncertainty", label: "Measurement uncertainty" },
    { key: "toleranceSpec", label: "Tolerance" },
    { key: "asFoundCondition", label: "As found" },
    { key: "asLeftCondition", label: "As left" },
    { key: "nextDueAt", label: "Next due", default: true },
    { key: "notes", label: "Notes" },
  ],
  async fetch(organizationId, filters, limit) {
    const clauses: SQL[] = [eq(calibrationRecord.organizationId, organizationId)];
    if (filters.result) {
      clauses.push(eq(calibrationRecord.result, String(filters.result) as "PASS"));
    }
    clauses.push(...dateBounds(calibrationRecord.performedAt, filters));

    const rows = await db.query.calibrationRecord.findMany({
      where: and(...clauses),
      with: {
        equipment: { columns: { name: true } },
        performer: { columns: { name: true } },
      },
      orderBy: desc(calibrationRecord.performedAt),
      limit,
    });

    return rows.map((r) => ({
      equipmentName: r.equipment?.name ?? null,
      performedAt: iso(r.performedAt),
      result: r.result,
      // Calibration may be done in-house or by an external body; report
      // whichever applies rather than leaving the column blank.
      performedBy: r.performer?.name ?? r.performedByExternal ?? null,
      certificateNumber: r.certificateNumber ?? null,
      traceableTo: r.traceableTo ?? null,
      measurementUncertainty: r.measurementUncertainty ?? null,
      toleranceSpec: r.toleranceSpec ?? null,
      asFoundCondition: r.asFoundCondition ?? null,
      asLeftCondition: r.asLeftCondition ?? null,
      nextDueAt: iso(r.nextDueAt),
      notes: r.notes ?? null,
    }));
  },
};

const nonconformitiesSource: DatasetSource = {
  id: "nonconformities",
  label: "Nonconformities & CAPA",
  description: "Quality events with their severity, status and closure dates.",
  group: "Quality",
  filters: [
    DATE_RANGE_FILTER,
    {
      key: "severity",
      label: "Severity",
      type: "select",
      options: [
        { value: "OBSERVATION", label: "Observation" },
        { value: "MINOR", label: "Minor" },
        { value: "MAJOR", label: "Major" },
        { value: "CRITICAL", label: "Critical" },
      ],
    },
    { key: "status", label: "Status", type: "text" },
  ],
  columns: [
    { key: "reference", label: "Reference", default: true },
    { key: "title", label: "Title", default: true },
    { key: "description", label: "Description" },
    { key: "severity", label: "Severity", default: true },
    { key: "status", label: "Status", default: true },
    { key: "source", label: "Source", default: true },
    { key: "reportedByName", label: "Reported by", default: true },
    { key: "assignedToName", label: "Assigned to" },
    { key: "detectedAt", label: "Detected at", default: true },
    { key: "dueAt", label: "Due at" },
    { key: "closedAt", label: "Closed at", default: true },
    { key: "immediateAction", label: "Immediate action" },
    { key: "rootCause", label: "Root cause" },
    { key: "rootCauseMethod", label: "Root cause method" },
    { key: "affectedRequirements", label: "Affected requirements" },
  ],
  async fetch(organizationId, filters, limit) {
    const clauses: SQL[] = [eq(nonconformity.organizationId, organizationId)];
    if (filters.severity) {
      clauses.push(eq(nonconformity.severity, String(filters.severity) as "MINOR"));
    }
    if (filters.status) {
      clauses.push(eq(nonconformity.status, String(filters.status) as "OPEN"));
    }
    clauses.push(...dateBounds(nonconformity.detectedAt, filters));

    const rows = await db.query.nonconformity.findMany({
      where: and(...clauses),
      with: {
        reporter: { columns: { name: true } },
        assignee: { columns: { name: true } },
      },
      orderBy: desc(nonconformity.detectedAt),
      limit,
    });

    return rows.map((r) => ({
      reference: r.reference,
      title: r.title,
      description: r.description,
      severity: r.severity,
      status: r.status,
      source: r.source,
      reportedByName: r.reporter?.name ?? null,
      assignedToName: r.assignee?.name ?? null,
      detectedAt: iso(r.detectedAt),
      dueAt: iso(r.dueAt),
      closedAt: iso(r.closedAt),
      immediateAction: r.immediateAction ?? null,
      rootCause: r.rootCause ?? null,
      rootCauseMethod: r.rootCauseMethod ?? null,
      affectedRequirements: ((r.affectedRequirements as string[] | null) ?? []).join("; "),
    }));
  },
};

export const DATASET_SOURCES: DatasetSource[] = [
  samplesSource,
  sampleStageDataSource,
  notebookEntriesSource,
  protocolExecutionsSource,
  sopCompletionsSource,
  auditLogSource,
  inventorySource,
  equipmentSource,
  calibrationsSource,
  nonconformitiesSource,
];

export function getDatasetSource(id: string): DatasetSource | undefined {
  return DATASET_SOURCES.find((s) => s.id === id);
}

/** Source metadata safe to send to the browser — everything but the queries. */
export function listSourceDescriptors() {
  return DATASET_SOURCES.map((s) => ({
    id: s.id,
    label: s.label,
    description: s.description,
    group: s.group,
    filters: s.filters,
    columns: s.columns,
    hasDynamicColumns: !!s.dynamicColumns,
  }));
}

export type DatasetSourceDescriptor = ReturnType<typeof listSourceDescriptors>[number];
