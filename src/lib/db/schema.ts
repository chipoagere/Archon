import { relations } from "drizzle-orm";
import {
  pgTable,
  text,
  timestamp,
  boolean,
  index,
  jsonb,
  integer,
  pgEnum,
  uniqueIndex,
  unique,
} from "drizzle-orm/pg-core";

// Enums
export const notebookStatusEnum = pgEnum("notebook_status", [
  "DRAFT",
  "FINALIZED",
]);

export const notebookTypeEnum = pgEnum("notebook_type", [
  "FOLDER",
  "ENTRY",
]);

export const projectStatusEnum = pgEnum("project_status", [
  "Active",
  "Archived",
  "Completed",
]);

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at")
    .defaultNow()
    .$onUpdate(() => new Date())
    .notNull(),
});

export const session = pgTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: timestamp("expires_at").notNull(),
    token: text("token").notNull().unique(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => new Date())
      .notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    activeOrganizationId: text("active_organization_id"),
  },
  (table) => [index("session_userId_idx").on(table.userId)],
);

export const account = pgTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: timestamp("access_token_expires_at"),
    refreshTokenExpiresAt: timestamp("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("account_userId_idx").on(table.userId)],
);

export const verification = pgTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [index("verification_identifier_idx").on(table.identifier)],
);

export const organization = pgTable("organization", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  slug: text("slug").notNull().unique(),
  description: text("description"),
  logo: text("logo"),
  createdAt: timestamp("created_at").notNull(),
  updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()),
  defaultRole: text("default_role").default("member").notNull(),
  metadata: text("metadata"),
});

export const member = pgTable(
  "member",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role").default("member").notNull(),
    createdAt: timestamp("created_at").notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()),
  },
  (table) => [
    index("member_organizationId_idx").on(table.organizationId),
    index("member_userId_idx").on(table.userId),
  ],
);

export const invitation = pgTable(
  "invitation",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    role: text("role"),
    status: text("status").default("pending").notNull(),
    inviteCode: text("invite_code"),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()),
    inviterId: text("inviter_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
  },
  (table) => [
    index("invitation_organizationId_idx").on(table.organizationId),
    index("invitation_email_idx").on(table.email),
  ],
);

// ELN Tables
export const project = pgTable("project", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  color: text("color").default("#3b82f6").notNull(),
  status: projectStatusEnum("status").default("Active").notNull(),
  isStarred: boolean("is_starred").default(false).notNull(),
  organizationId: text("organization_id")
    .references(() => organization.id)
    .notNull(),
  createdBy: text("created_by").references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const notebook = pgTable("notebook", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content"),
  type: notebookTypeEnum("type").default("ENTRY").notNull(),
  parentId: text("parent_id"),
  projectId: text("project_id")
    .references(() => project.id)
    .notNull(),
  status: notebookStatusEnum("status").notNull().default("DRAFT"),
  color: text("color"),
  currentVersion: integer("current_version").notNull().default(1),
  tags: jsonb("tags").$type<string[]>().default([]),
  createdBy: text("created_by")
    .references(() => user.id)
    .notNull(),
  finalizedAt: timestamp("finalized_at"),
  finalizedBy: text("finalized_by").references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
  isTemplate: boolean("is_template").default(false).notNull(),
  templateId: text("template_id"),
  isArchived: boolean("is_archived").default(false).notNull(),
  archivedAt: timestamp("archived_at"),
  archivedBy: text("archived_by").references(() => user.id),
}, (table) => [
  index("notebook_parentId_idx").on(table.parentId),
]);

export const notebookVersion = pgTable("notebook_version", {
  id: text("id").primaryKey(),
  notebookId: text("notebook_id")
    .references(() => notebook.id)
    .notNull(),
  content: text("content").notNull(),
  versionNumber: integer("version_number").notNull(),
  createdBy: text("created_by")
    .references(() => user.id)
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const attachment = pgTable("attachment", {
  id: text("id").primaryKey(),
  notebookId: text("notebook_id")
    .references(() => notebook.id)
    .notNull(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  storagePath: text("storage_path").notNull(),
  uploadedBy: text("uploaded_by")
    .references(() => user.id)
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const auditLog = pgTable("audit_log", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .references(() => user.id)
    .notNull(),
  action: text("action").notNull(),
  resourceType: text("resource_type").notNull(),
  resourceId: text("resource_id").notNull(),
  metadata: jsonb("metadata").$type<Record<string, any>>().default({}),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
});

// =========================================
// Sample Pipeline Tables
// =========================================

export const sampleStatusEnum = pgEnum("sample_status", [
  "IN_PROGRESS",
  "COMPLETED",
  "ON_HOLD",
]);

export const sampleStageStatusEnum = pgEnum("sample_stage_status", [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "SKIPPED",
]);

export const protocolExecutionStatusEnum = pgEnum("protocol_execution_status", [
  "IN_PROGRESS",
  "COMPLETED",
  "ABORTED",
]);

// Stage field definition type for JSONB
export type StageFieldDefinition = {
  id: string;
  name: string;
  type: "text" | "number" | "select" | "date" | "image" | "file" | "document";
  unit?: string;
  options?: string[];
  required?: boolean;
};

export type StageDefinition = {
  key: string;
  name: string;
  order: number;
  fields: StageFieldDefinition[];
  skippable?: boolean;
  /** Protocol template IDs auto-assigned when a sample enters this stage */
  protocolIds?: string[];
  /** SOP IDs auto-assigned when a sample enters this stage */
  sopIds?: string[];
};

export type FrameworkRequirement = {
  key: string;
  title: string;
  description: string;
  section?: string;
};

export const workflow = pgTable(
  "workflow",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    stages: jsonb("stages").$type<StageDefinition[]>().notNull().default([]),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("workflow_organizationId_idx").on(table.organizationId)],
);

export const sample = pgTable(
  "sample",
  {
    id: text("id").primaryKey(),
    externalId: text("external_id").notNull(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    workflowId: text("workflow_id")
      .notNull()
      .references(() => workflow.id, { onDelete: "restrict" }),
    currentStage: text("current_stage").notNull(),
    status: sampleStatusEnum("status").default("IN_PROGRESS").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    assignedTo: text("assigned_to").references(() => user.id),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("sample_projectId_idx").on(table.projectId),
    index("sample_workflowId_idx").on(table.workflowId),
    uniqueIndex("sample_externalId_projectId_idx").on(
      table.externalId,
      table.projectId,
    ),
  ],
);

export const sampleStage = pgTable(
  "sample_stage",
  {
    id: text("id").primaryKey(),
    sampleId: text("sample_id")
      .notNull()
      .references(() => sample.id, { onDelete: "cascade" }),
    stageKey: text("stage_key").notNull(),
    status: sampleStageStatusEnum("status").default("PENDING").notNull(),
    data: jsonb("data").$type<Record<string, unknown>>().default({}),
    notes: text("notes"),
    startedBy: text("started_by").references(() => user.id),
    startedAt: timestamp("started_at"),
    completedBy: text("completed_by").references(() => user.id),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("sampleStage_sampleId_stageKey_idx").on(
      table.sampleId,
      table.stageKey,
    ),
  ],
);

export const sampleAttachment = pgTable(
  "sample_attachment",
  {
    id: text("id").primaryKey(),
    sampleStageId: text("sample_stage_id")
      .notNull()
      .references(() => sampleStage.id, { onDelete: "cascade" }),
    filename: text("filename").notNull(),
    originalName: text("original_name").notNull(),
    mimeType: text("mime_type").notNull(),
    size: integer("size").notNull(),
    storagePath: text("storage_path").notNull(),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("sampleAttachment_sampleStageId_idx").on(table.sampleStageId),
  ],
);

// =========================================
// Protocol & SOP Tables
// =========================================

export type SopStep = {
  id: string;
  order: number;
  title: string;
  instructions: string;
};

export const sop = pgTable(
  "sop",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    description: text("description"),
    category: text("category"),
    /** "file" = upload, "steps" = step-by-step checklist */
    sopType: text("sop_type").default("file").notNull(),
    steps: jsonb("steps").$type<SopStep[]>().default([]),
    fileUrl: text("file_url"),
    fileName: text("file_name"),
    fileMimeType: text("file_mime_type"),
    version: text("version").default("v1.0"),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("sop_organizationId_idx").on(table.organizationId)],
);

// Tracks per-member, per-sample-stage SOP completion (step-by-step checkboxes)
export type SopStepCompletion = {
  stepId: string;
  checked: boolean;
  checkedAt?: string;
};

export const sopCompletion = pgTable(
  "sop_completion",
  {
    id: text("id").primaryKey(),
    sopId: text("sop_id")
      .notNull()
      .references(() => sop.id, { onDelete: "cascade" }),
    sampleStageId: text("sample_stage_id")
      .references(() => sampleStage.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    stepData: jsonb("step_data").$type<Record<string, SopStepCompletion>>().default({}),
    status: text("status").default("pending").notNull(), // "pending" | "completed"
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("sopCompletion_sopId_idx").on(table.sopId),
    index("sopCompletion_sampleStageId_idx").on(table.sampleStageId),
    index("sopCompletion_userId_idx").on(table.userId),
  ],
);

export type ProtocolStepField = {
  id: string;
  name: string;
  type: "text" | "number" | "select" | "checkbox" | "image" | "temperature" | "volume" | "concentration";
  unit?: string;
  options?: string[];
  required?: boolean;
};

export type ProtocolStep = {
  id: string;
  order: number;
  title: string;
  instructions: string;
  fields: ProtocolStepField[];
  duration?: string;
};

export const protocolTemplate = pgTable(
  "protocol_template",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    category: text("category"),
    steps: jsonb("steps").$type<ProtocolStep[]>().notNull().default([]),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    createdBy: text("created_by").references(() => user.id),
    isGlobal: boolean("is_global").default(false).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("protocolTemplate_organizationId_idx").on(table.organizationId),
  ],
);

export type StepExecutionData = {
  status: "pending" | "completed" | "skipped";
  fieldValues: Record<string, unknown>;
  completedAt?: string;
  notes?: string;
};

export const protocolExecution = pgTable(
  "protocol_execution",
  {
    id: text("id").primaryKey(),
    templateId: text("template_id")
      .notNull()
      .references(() => protocolTemplate.id),
    sampleStageId: text("sample_stage_id").references(() => sampleStage.id),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id),
    status: protocolExecutionStatusEnum("status")
      .default("IN_PROGRESS")
      .notNull(),
    stepData: jsonb("step_data")
      .$type<Record<string, StepExecutionData>>()
      .default({}),
    executedBy: text("executed_by").references(() => user.id),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    completedAt: timestamp("completed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("protocolExecution_templateId_idx").on(table.templateId),
    index("protocolExecution_projectId_idx").on(table.projectId),
    index("protocolExecution_sampleStageId_idx").on(table.sampleStageId),
  ],
);

// =========================================
// Integrations
// =========================================

export type SlackIntegrationConfig = { webhookUrl: string; channel?: string };
export type TeamsIntegrationConfig = { webhookUrl: string };
export type WebhookIntegrationConfig = { url: string; secret?: string };
export type OrcidIntegrationConfig = { orcidId: string; displayName?: string };
export type GithubIntegrationConfig = { repoUrl: string; token?: string };
export type IntegrationConfig =
  | SlackIntegrationConfig
  | TeamsIntegrationConfig
  | WebhookIntegrationConfig
  | OrcidIntegrationConfig
  | GithubIntegrationConfig;

export const orgIntegration = pgTable(
  "org_integration",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    name: text("name").notNull(),
    config: jsonb("config").$type<IntegrationConfig>().notNull(),
    status: text("status").default("active").notNull(),
    lastTestedAt: timestamp("last_tested_at"),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [index("orgIntegration_organizationId_idx").on(table.organizationId)],
);

// =========================================
// External API Connectors
// =========================================

export type ConnectorAuthType = "bearer" | "api_key" | "basic" | "none";
export type ConnectorDirection = "inbound" | "outbound" | "bidirectional";
export type ConnectorResourceType = "samples" | "notebooks" | "inventory" | "protocols" | "custom";

export type ConnectorAuth =
  | { type: "bearer"; token: string }
  | { type: "api_key"; headerName: string; value: string }
  | { type: "basic"; username: string; password: string }
  | { type: "none" };

export const externalConnector = pgTable(
  "external_connector",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    baseUrl: text("base_url").notNull(),
    auth: jsonb("auth").$type<ConnectorAuth>().notNull(),
    defaultHeaders: jsonb("default_headers").$type<Record<string, string>>().default({}).notNull(),
    status: text("status").default("active").notNull(), // active | paused | error
    lastSyncAt: timestamp("last_sync_at"),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [index("externalConnector_organizationId_idx").on(table.organizationId)],
);

export const connectorEndpoint = pgTable(
  "connector_endpoint",
  {
    id: text("id").primaryKey(),
    connectorId: text("connector_id")
      .notNull()
      .references(() => externalConnector.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    method: text("method").notNull(), // GET | POST | PUT | PATCH | DELETE
    path: text("path").notNull(), // e.g. /api/patients or /records/{{sample_id}}
    direction: text("direction").$type<ConnectorDirection>().notNull(), // inbound | outbound | bidirectional
    resourceType: text("resource_type").$type<ConnectorResourceType>().notNull(),
    bodyTemplate: jsonb("body_template").$type<Record<string, unknown>>(), // JSON body template with {{field}} placeholders
    fieldMappings: jsonb("field_mappings").$type<Array<{ archonField: string; externalField: string; transform?: string }>>().default([]).notNull(),
    queryParams: jsonb("query_params").$type<Record<string, string>>().default({}).notNull(),
    enabled: boolean("enabled").default(true).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [index("connectorEndpoint_connectorId_idx").on(table.connectorId)],
);

export const connectorSyncLog = pgTable(
  "connector_sync_log",
  {
    id: text("id").primaryKey(),
    connectorId: text("connector_id")
      .notNull()
      .references(() => externalConnector.id, { onDelete: "cascade" }),
    endpointId: text("endpoint_id").references(() => connectorEndpoint.id, { onDelete: "set null" }),
    direction: text("direction").notNull(),
    status: text("status").notNull(), // success | error
    statusCode: integer("status_code"),
    requestUrl: text("request_url"),
    requestBody: jsonb("request_body"),
    responseBody: jsonb("response_body"),
    errorMessage: text("error_message"),
    recordsAffected: integer("records_affected").default(0),
    triggeredBy: text("triggered_by").references(() => user.id),
    executedAt: timestamp("executed_at").defaultNow().notNull(),
  },
  (table) => [index("connectorSyncLog_connectorId_idx").on(table.connectorId)],
);

// =========================================
// Compliance
// =========================================

export const complianceFramework = pgTable(
  "compliance_framework",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").references(() => organization.id, { onDelete: "cascade" }), // null = built-in global
    name: text("name").notNull(),
    code: text("code").notNull(),
    description: text("description"),
    category: text("category").notNull().default("custom"), // "data_integrity" | "lab_practice" | "quality" | "clinical" | "custom"
    version: text("version").default("1.0").notNull(),
    requirements: jsonb("requirements").$type<FrameworkRequirement[]>().default([]).notNull(),
    isBuiltIn: boolean("is_built_in").default(false).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [index("complianceFramework_organizationId_idx").on(table.organizationId)],
);

export const complianceCheck = pgTable(
  "compliance_check",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
    frameworkId: text("framework_id").notNull().references(() => complianceFramework.id, { onDelete: "cascade" }),
    overallStatus: text("overall_status").default("NOT_ASSESSED").notNull(),
    notes: text("notes"),
    reviewedBy: text("reviewed_by").references(() => user.id),
    reviewedAt: timestamp("reviewed_at"),
    nextReviewAt: timestamp("next_review_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    index("complianceCheck_organizationId_idx").on(table.organizationId),
    unique("complianceCheck_org_framework_unique").on(table.organizationId, table.frameworkId),
  ],
);

export const complianceItemStatus = pgTable(
  "compliance_item_status",
  {
    id: text("id").primaryKey(),
    checkId: text("check_id").notNull().references(() => complianceCheck.id, { onDelete: "cascade" }),
    requirementKey: text("requirement_key").notNull(),
    status: text("status").default("NOT_ASSESSED").notNull(),
    evidence: text("evidence"),
    notes: text("notes"),
    updatedBy: text("updated_by").references(() => user.id),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    index("complianceItemStatus_checkId_idx").on(table.checkId),
    unique("complianceItemStatus_check_req_unique").on(table.checkId, table.requirementKey),
  ],
);

// =========================================
// Open API Framework
// =========================================

export const apiKey = pgTable(
  "api_key",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    keyHash: text("key_hash").notNull().unique(), // SHA-256 hash of the key
    keyPrefix: text("key_prefix").notNull(), // First 8 chars for display
    scopes: jsonb("scopes").$type<string[]>().default([]).notNull(), // e.g. ["samples:read","notebooks:write"]
    status: text("status").default("active").notNull(), // "active" | "revoked"
    lastUsedAt: timestamp("last_used_at"),
    expiresAt: timestamp("expires_at"),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [index("apiKey_organizationId_idx").on(table.organizationId)],
);

export const apiWebhook = pgTable(
  "api_webhook",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    url: text("url").notNull(),
    secret: text("secret"), // HMAC signing secret
    events: jsonb("events").$type<string[]>().default([]).notNull(), // e.g. ["sample.created","notebook.finalized"]
    status: text("status").default("active").notNull(), // "active" | "paused" | "failed"
    lastTriggeredAt: timestamp("last_triggered_at"),
    failureCount: integer("failure_count").default(0).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [index("apiWebhook_organizationId_idx").on(table.organizationId)],
);

export const apiWebhookDelivery = pgTable(
  "api_webhook_delivery",
  {
    id: text("id").primaryKey(),
    webhookId: text("webhook_id")
      .notNull()
      .references(() => apiWebhook.id, { onDelete: "cascade" }),
    event: text("event").notNull(),
    payload: jsonb("payload").$type<Record<string, unknown>>().default({}).notNull(),
    statusCode: integer("status_code"),
    responseBody: text("response_body"),
    success: boolean("success").default(false).notNull(),
    attemptedAt: timestamp("attempted_at").defaultNow().notNull(),
  },
  (table) => [index("apiWebhookDelivery_webhookId_idx").on(table.webhookId)],
);

// =========================================
// Member Permissions (Granular RBAC)
// =========================================

export type MemberPermissionSet = {
  canAccessInventory: boolean;
  canManageInventory: boolean;
  canAccessResearch: boolean;
  canManageResearch: boolean;
  canAccessCompliance: boolean;
  canManageCompliance: boolean;
  canAccessAudit: boolean;
  canManageMembers: boolean;
  canManageSettings: boolean;
  canAccessProtocols: boolean;
  canManageProtocols: boolean;
  canAccessSops: boolean;
  canManageSops: boolean;
};

export const memberPermissions = pgTable(
  "member_permissions",
  {
    id: text("id").primaryKey(),
    memberId: text("member_id")
      .notNull()
      .references(() => member.id, { onDelete: "cascade" })
      .unique(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    permissions: jsonb("permissions").$type<MemberPermissionSet>().notNull(),
    updatedBy: text("updated_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    index("memberPermissions_memberId_idx").on(table.memberId),
    index("memberPermissions_organizationId_idx").on(table.organizationId),
  ],
);

// =========================================
// Specimen Archive (Virtual Physical Storage)
// =========================================

export const storageUnitTypeEnum = pgEnum("storage_unit_type", [
  "BUILDING",
  "ROOM",
  "CABINET",
  "FRIDGE",
  "FREEZER",
  "SHELF",
  "RACK",
  "BOX",
]);

export const storageUnit = pgTable(
  "storage_unit",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    type: storageUnitTypeEnum("type").notNull(),
    parentId: text("parent_id"), // Self-referential for hierarchy
    location: text("location"), // Human-readable location description
    description: text("description"),
    capacity: integer("capacity"), // Max slots/positions
    temperature: text("temperature"), // e.g. "-80°C", "4°C", "room temp"
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("storageUnit_organizationId_idx").on(table.organizationId),
    index("storageUnit_parentId_idx").on(table.parentId),
  ],
);

export const specimenLocation = pgTable(
  "specimen_location",
  {
    id: text("id").primaryKey(),
    sampleId: text("sample_id")
      .notNull()
      .references(() => sample.id, { onDelete: "cascade" }),
    storageUnitId: text("storage_unit_id")
      .notNull()
      .references(() => storageUnit.id, { onDelete: "cascade" }),
    position: text("position"), // e.g. "A1", "Slot 3", row/column
    notes: text("notes"),
    storedBy: text("stored_by").references(() => user.id),
    storedAt: timestamp("stored_at").defaultNow().notNull(),
    removedAt: timestamp("removed_at"),
    removedBy: text("removed_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("specimenLocation_sampleId_idx").on(table.sampleId),
    index("specimenLocation_storageUnitId_idx").on(table.storageUnitId),
  ],
);

// =========================================
// Environmental Monitoring
// =========================================

export type MonitorParameter = {
  name: string; // e.g. "temperature", "humidity", "CO2"
  unit: string; // e.g. "°C", "%", "ppm"
  minThreshold?: number;
  maxThreshold?: number;
  alertEnabled: boolean;
};

export const monitorEnvironment = pgTable(
  "monitor_environment",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(), // e.g. "Cell Culture Room", "Freezer #2"
    description: text("description"),
    location: text("location"),
    parameters: jsonb("parameters").$type<MonitorParameter[]>().default([]).notNull(),
    storageUnitId: text("storage_unit_id").references(() => storageUnit.id), // Link to specimen archive
    isActive: boolean("is_active").default(true).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("monitorEnvironment_organizationId_idx").on(table.organizationId)],
);

export const monitorReading = pgTable(
  "monitor_reading",
  {
    id: text("id").primaryKey(),
    environmentId: text("environment_id")
      .notNull()
      .references(() => monitorEnvironment.id, { onDelete: "cascade" }),
    parameter: text("parameter").notNull(), // e.g. "temperature"
    value: text("value").notNull(), // stored as text to handle decimals precisely
    unit: text("unit").notNull(),
    isAlert: boolean("is_alert").default(false).notNull(), // True if value exceeded threshold at time of reading
    recordedBy: text("recorded_by").references(() => user.id),
    recordedAt: timestamp("recorded_at").defaultNow().notNull(),
  },
  (table) => [
    index("monitorReading_environmentId_idx").on(table.environmentId),
    index("monitorReading_recordedAt_idx").on(table.recordedAt),
  ],
);

export const monitorAlert = pgTable(
  "monitor_alert",
  {
    id: text("id").primaryKey(),
    environmentId: text("environment_id")
      .notNull()
      .references(() => monitorEnvironment.id, { onDelete: "cascade" }),
    parameter: text("parameter").notNull(),
    readingId: text("reading_id").references(() => monitorReading.id),
    value: text("value").notNull(),
    threshold: text("threshold").notNull(),
    direction: text("direction").notNull(), // "above" | "below"
    acknowledged: boolean("acknowledged").default(false).notNull(),
    acknowledgedBy: text("acknowledged_by").references(() => user.id),
    acknowledgedAt: timestamp("acknowledged_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("monitorAlert_environmentId_idx").on(table.environmentId),
  ],
);

// =========================================
// Project-Inventory ERP Links
// =========================================

export const projectStockUsage = pgTable(
  "project_stock_usage",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    stockItemId: text("stock_item_id")
      .notNull()
      .references(() => stockItem.id, { onDelete: "cascade" }),
    quantityUsed: integer("quantity_used").notNull(),
    notes: text("notes"),
    usedBy: text("used_by").references(() => user.id),
    usedAt: timestamp("used_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("projectStockUsage_projectId_idx").on(table.projectId),
    index("projectStockUsage_stockItemId_idx").on(table.stockItemId),
  ],
);

export const projectEquipmentUsage = pgTable(
  "project_equipment_usage",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    equipmentId: text("equipment_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "cascade" }),
    startedAt: timestamp("started_at").defaultNow().notNull(),
    endedAt: timestamp("ended_at"),
    notes: text("notes"),
    assignedBy: text("assigned_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("projectEquipmentUsage_projectId_idx").on(table.projectId),
    index("projectEquipmentUsage_equipmentId_idx").on(table.equipmentId),
  ],
);

// =========================================
// Relations
// =========================================

// Relations
export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  members: many(member),
  invitations: many(invitation),
  projects: many(project),
  notebooks: many(notebook),
  auditLogs: many(auditLog),
  createdSamples: many(sample, { relationName: "sample_creator" }),
  assignedSamples: many(sample, { relationName: "sample_assignee" }),
  reviewedChecks: many(complianceCheck),
}));

export const sessionRelations = relations(session, ({ one }) => ({
  user: one(user, {
    fields: [session.userId],
    references: [user.id],
  }),
}));

export const accountRelations = relations(account, ({ one }) => ({
  user: one(user, {
    fields: [account.userId],
    references: [user.id],
  }),
}));

export const organizationRelations = relations(organization, ({ many }) => ({
  members: many(member),
  invitations: many(invitation),
  projects: many(project),
  workflows: many(workflow),
  sops: many(sop),
  protocolTemplates: many(protocolTemplate),
  suppliers: many(supplier),
  stockItems: many(stockItem),
  equipment: many(equipment),
  dataSets: many(dataSet),
  integrations: many(orgIntegration),
  complianceFrameworks: many(complianceFramework),
  complianceChecks: many(complianceCheck),
  apiKeys: many(apiKey),
  apiWebhooks: many(apiWebhook),
  storageUnits: many(storageUnit),
  monitorEnvironments: many(monitorEnvironment),
  externalConnectors: many(externalConnector),
}));

export const externalConnectorRelations = relations(externalConnector, ({ one, many }) => ({
  organization: one(organization, {
    fields: [externalConnector.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [externalConnector.createdBy],
    references: [user.id],
  }),
  endpoints: many(connectorEndpoint),
  syncLogs: many(connectorSyncLog),
}));

export const connectorEndpointRelations = relations(connectorEndpoint, ({ one }) => ({
  connector: one(externalConnector, {
    fields: [connectorEndpoint.connectorId],
    references: [externalConnector.id],
  }),
}));

export const connectorSyncLogRelations = relations(connectorSyncLog, ({ one }) => ({
  connector: one(externalConnector, {
    fields: [connectorSyncLog.connectorId],
    references: [externalConnector.id],
  }),
  endpoint: one(connectorEndpoint, {
    fields: [connectorSyncLog.endpointId],
    references: [connectorEndpoint.id],
  }),
  triggeredByUser: one(user, {
    fields: [connectorSyncLog.triggeredBy],
    references: [user.id],
  }),
}));

export const orgIntegrationRelations = relations(orgIntegration, ({ one }) => ({
  organization: one(organization, {
    fields: [orgIntegration.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [orgIntegration.createdBy],
    references: [user.id],
  }),
}));

export const memberRelations = relations(member, ({ one }) => ({
  organization: one(organization, {
    fields: [member.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [member.userId],
    references: [user.id],
  }),
}));

export const invitationRelations = relations(invitation, ({ one }) => ({
  organization: one(organization, {
    fields: [invitation.organizationId],
    references: [organization.id],
  }),
  inviter: one(user, {
    fields: [invitation.inviterId],
    references: [user.id],
  }),
}));

export const projectRelations = relations(project, ({ one, many }) => ({
  organization: one(organization, {
    fields: [project.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [project.createdBy],
    references: [user.id],
  }),
  notebooks: many(notebook),
  samples: many(sample),
  protocolExecutions: many(protocolExecution),
  dataSets: many(dataSet),
}));

export const notebookRelations = relations(notebook, ({ one, many }) => ({
  project: one(project, {
    fields: [notebook.projectId],
    references: [project.id],
  }),
  parent: one(notebook, {
    fields: [notebook.parentId],
    references: [notebook.id],
    relationName: "notebook_hierarchy",
  }),
  children: many(notebook, {
    relationName: "notebook_hierarchy",
  }),
  creator: one(user, {
    fields: [notebook.createdBy],
    references: [user.id],
    relationName: "notebook_creator",
  }),
  finalizer: one(user, {
    fields: [notebook.finalizedBy],
    references: [user.id],
    relationName: "notebook_finalizer",
  }),
  versions: many(notebookVersion),
  attachments: many(attachment),
}));

export const notebookVersionRelations = relations(
  notebookVersion,
  ({ one }) => ({
    notebook: one(notebook, {
      fields: [notebookVersion.notebookId],
      references: [notebook.id],
    }),
    creator: one(user, {
      fields: [notebookVersion.createdBy],
      references: [user.id],
    }),
  }),
);

export const attachmentRelations = relations(attachment, ({ one }) => ({
  notebook: one(notebook, {
    fields: [attachment.notebookId],
    references: [notebook.id],
  }),
  uploader: one(user, {
    fields: [attachment.uploadedBy],
    references: [user.id],
  }),
}));

export const auditLogRelations = relations(auditLog, ({ one }) => ({
  user: one(user, {
    fields: [auditLog.userId],
    references: [user.id],
  }),
}));

// Sample Pipeline Relations
export const workflowRelations = relations(workflow, ({ one, many }) => ({
  organization: one(organization, {
    fields: [workflow.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [workflow.createdBy],
    references: [user.id],
  }),
  samples: many(sample),
}));

export const sampleRelations = relations(sample, ({ one, many }) => ({
  project: one(project, {
    fields: [sample.projectId],
    references: [project.id],
  }),
  workflow: one(workflow, {
    fields: [sample.workflowId],
    references: [workflow.id],
  }),
  assignee: one(user, {
    fields: [sample.assignedTo],
    references: [user.id],
    relationName: "sample_assignee",
  }),
  creator: one(user, {
    fields: [sample.createdBy],
    references: [user.id],
    relationName: "sample_creator",
  }),
  stages: many(sampleStage),
}));

export const sampleStageRelations = relations(sampleStage, ({ one, many }) => ({
  sample: one(sample, {
    fields: [sampleStage.sampleId],
    references: [sample.id],
  }),
  starter: one(user, {
    fields: [sampleStage.startedBy],
    references: [user.id],
    relationName: "stage_starter",
  }),
  completer: one(user, {
    fields: [sampleStage.completedBy],
    references: [user.id],
    relationName: "stage_completer",
  }),
  attachments: many(sampleAttachment),
  protocolExecutions: many(protocolExecution),
  sopCompletions: many(sopCompletion),
}));

export const sampleAttachmentRelations = relations(
  sampleAttachment,
  ({ one }) => ({
    sampleStage: one(sampleStage, {
      fields: [sampleAttachment.sampleStageId],
      references: [sampleStage.id],
    }),
    uploader: one(user, {
      fields: [sampleAttachment.uploadedBy],
      references: [user.id],
    }),
  }),
);

// Protocol & SOP Relations
export const sopRelations = relations(sop, ({ one, many }) => ({
  organization: one(organization, {
    fields: [sop.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [sop.createdBy],
    references: [user.id],
  }),
  completions: many(sopCompletion),
}));

export const sopCompletionRelations = relations(sopCompletion, ({ one }) => ({
  sop: one(sop, {
    fields: [sopCompletion.sopId],
    references: [sop.id],
  }),
  user: one(user, {
    fields: [sopCompletion.userId],
    references: [user.id],
  }),
  sampleStage: one(sampleStage, {
    fields: [sopCompletion.sampleStageId],
    references: [sampleStage.id],
  }),
}));

export const protocolTemplateRelations = relations(
  protocolTemplate,
  ({ one, many }) => ({
    organization: one(organization, {
      fields: [protocolTemplate.organizationId],
      references: [organization.id],
    }),
    creator: one(user, {
      fields: [protocolTemplate.createdBy],
      references: [user.id],
    }),
    executions: many(protocolExecution),
  }),
);

export const protocolExecutionRelations = relations(
  protocolExecution,
  ({ one }) => ({
    template: one(protocolTemplate, {
      fields: [protocolExecution.templateId],
      references: [protocolTemplate.id],
    }),
    sampleStage: one(sampleStage, {
      fields: [protocolExecution.sampleStageId],
      references: [sampleStage.id],
    }),
    project: one(project, {
      fields: [protocolExecution.projectId],
      references: [project.id],
    }),
    executor: one(user, {
      fields: [protocolExecution.executedBy],
      references: [user.id],
    }),
  }),
);

// =========================================
// Inventory Tables
// =========================================

export const supplier = pgTable("supplier", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  contactName: text("contact_name"),
  email: text("email"),
  phone: text("phone"),
  website: text("website"),
  address: text("address"),
  category: text("category"),
  notes: text("notes"),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  createdBy: text("created_by").references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const stockItemStatusEnum = pgEnum("stock_item_status", [
  "IN_STOCK",
  "LOW_STOCK",
  "OUT_OF_STOCK",
  "DISCONTINUED",
]);

export const stockItem = pgTable("stock_item", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  catalogNumber: text("catalog_number"),
  category: text("category"),
  unit: text("unit").notNull(),
  quantity: integer("quantity").default(0).notNull(),
  minimumQuantity: integer("minimum_quantity").default(0).notNull(),
  status: stockItemStatusEnum("status").default("IN_STOCK").notNull(),
  location: text("location"),
  supplierId: text("supplier_id").references(() => supplier.id),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  createdBy: text("created_by").references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const stockTransaction = pgTable("stock_transaction", {
  id: text("id").primaryKey(),
  stockItemId: text("stock_item_id").notNull().references(() => stockItem.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  quantity: integer("quantity").notNull(),
  notes: text("notes"),
  performedBy: text("performed_by").references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const equipmentStatusEnum = pgEnum("equipment_status", [
  "OPERATIONAL",
  "MAINTENANCE",
  "OUT_OF_SERVICE",
  "RETIRED",
]);

export const equipment = pgTable("equipment", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  model: text("model"),
  serialNumber: text("serial_number"),
  manufacturer: text("manufacturer"),
  category: text("category"),
  location: text("location"),
  status: equipmentStatusEnum("status").default("OPERATIONAL").notNull(),
  purchaseDate: timestamp("purchase_date"),
  lastMaintenanceDate: timestamp("last_maintenance_date"),
  nextMaintenanceDate: timestamp("next_maintenance_date"),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  createdBy: text("created_by").references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const maintenanceRecord = pgTable("maintenance_record", {
  id: text("id").primaryKey(),
  equipmentId: text("equipment_id").notNull().references(() => equipment.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  notes: text("notes"),
  performedBy: text("performed_by").references(() => user.id),
  performedAt: timestamp("performed_at").defaultNow().notNull(),
  nextScheduledAt: timestamp("next_scheduled_at"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// =========================================
// Research Tables
// =========================================

export const dataSet = pgTable("data_set", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  fileName: text("file_name").notNull(),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  storagePath: text("storage_path").notNull(),
  category: text("category"),
  tags: jsonb("tags").$type<string[]>().default([]),
  projectId: text("project_id").references(() => project.id),
  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  uploadedBy: text("uploaded_by").notNull().references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// =========================================
// New Table Relations
// =========================================

export const supplierRelations = relations(supplier, ({ one, many }) => ({
  organization: one(organization, {
    fields: [supplier.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [supplier.createdBy],
    references: [user.id],
  }),
  stockItems: many(stockItem),
}));

export const stockItemRelations = relations(stockItem, ({ one, many }) => ({
  organization: one(organization, {
    fields: [stockItem.organizationId],
    references: [organization.id],
  }),
  supplier: one(supplier, {
    fields: [stockItem.supplierId],
    references: [supplier.id],
  }),
  creator: one(user, {
    fields: [stockItem.createdBy],
    references: [user.id],
  }),
  transactions: many(stockTransaction),
}));

export const stockTransactionRelations = relations(stockTransaction, ({ one }) => ({
  stockItem: one(stockItem, {
    fields: [stockTransaction.stockItemId],
    references: [stockItem.id],
  }),
  performer: one(user, {
    fields: [stockTransaction.performedBy],
    references: [user.id],
  }),
}));

export const equipmentRelations = relations(equipment, ({ one, many }) => ({
  organization: one(organization, {
    fields: [equipment.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [equipment.createdBy],
    references: [user.id],
  }),
  maintenanceRecords: many(maintenanceRecord),
}));

export const maintenanceRecordRelations = relations(maintenanceRecord, ({ one }) => ({
  equipment: one(equipment, {
    fields: [maintenanceRecord.equipmentId],
    references: [equipment.id],
  }),
  performer: one(user, {
    fields: [maintenanceRecord.performedBy],
    references: [user.id],
  }),
}));

export const dataSetRelations = relations(dataSet, ({ one }) => ({
  organization: one(organization, {
    fields: [dataSet.organizationId],
    references: [organization.id],
  }),
  project: one(project, {
    fields: [dataSet.projectId],
    references: [project.id],
  }),
  uploader: one(user, {
    fields: [dataSet.uploadedBy],
    references: [user.id],
  }),
}));

export const complianceFrameworkRelations = relations(complianceFramework, ({ one, many }) => ({
  organization: one(organization, {
    fields: [complianceFramework.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [complianceFramework.createdBy],
    references: [user.id],
  }),
  checks: many(complianceCheck),
}));

export const complianceCheckRelations = relations(complianceCheck, ({ one, many }) => ({
  organization: one(organization, {
    fields: [complianceCheck.organizationId],
    references: [organization.id],
  }),
  framework: one(complianceFramework, {
    fields: [complianceCheck.frameworkId],
    references: [complianceFramework.id],
  }),
  reviewer: one(user, {
    fields: [complianceCheck.reviewedBy],
    references: [user.id],
  }),
  items: many(complianceItemStatus),
}));

export const complianceItemStatusRelations = relations(complianceItemStatus, ({ one }) => ({
  check: one(complianceCheck, {
    fields: [complianceItemStatus.checkId],
    references: [complianceCheck.id],
  }),
  updater: one(user, {
    fields: [complianceItemStatus.updatedBy],
    references: [user.id],
  }),
}));

export const apiKeyRelations = relations(apiKey, ({ one }) => ({
  organization: one(organization, {
    fields: [apiKey.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [apiKey.createdBy],
    references: [user.id],
  }),
}));

export const apiWebhookRelations = relations(apiWebhook, ({ one, many }) => ({
  organization: one(organization, {
    fields: [apiWebhook.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [apiWebhook.createdBy],
    references: [user.id],
  }),
  deliveries: many(apiWebhookDelivery),
}));

export const apiWebhookDeliveryRelations = relations(apiWebhookDelivery, ({ one }) => ({
  webhook: one(apiWebhook, {
    fields: [apiWebhookDelivery.webhookId],
    references: [apiWebhook.id],
  }),
}));

export const memberPermissionsRelations = relations(memberPermissions, ({ one }) => ({
  member: one(member, {
    fields: [memberPermissions.memberId],
    references: [member.id],
  }),
  organization: one(organization, {
    fields: [memberPermissions.organizationId],
    references: [organization.id],
  }),
  updater: one(user, {
    fields: [memberPermissions.updatedBy],
    references: [user.id],
  }),
}));

export const storageUnitRelations = relations(storageUnit, ({ one, many }) => ({
  organization: one(organization, {
    fields: [storageUnit.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [storageUnit.createdBy],
    references: [user.id],
  }),
  parent: one(storageUnit, {
    fields: [storageUnit.parentId],
    references: [storageUnit.id],
    relationName: "storage_hierarchy",
  }),
  children: many(storageUnit, {
    relationName: "storage_hierarchy",
  }),
  specimenLocations: many(specimenLocation),
  monitorEnvironments: many(monitorEnvironment),
}));

export const specimenLocationRelations = relations(specimenLocation, ({ one }) => ({
  sample: one(sample, {
    fields: [specimenLocation.sampleId],
    references: [sample.id],
  }),
  storageUnit: one(storageUnit, {
    fields: [specimenLocation.storageUnitId],
    references: [storageUnit.id],
  }),
  storer: one(user, {
    fields: [specimenLocation.storedBy],
    references: [user.id],
  }),
}));

export const monitorEnvironmentRelations = relations(monitorEnvironment, ({ one, many }) => ({
  organization: one(organization, {
    fields: [monitorEnvironment.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [monitorEnvironment.createdBy],
    references: [user.id],
  }),
  storageUnit: one(storageUnit, {
    fields: [monitorEnvironment.storageUnitId],
    references: [storageUnit.id],
  }),
  readings: many(monitorReading),
  alerts: many(monitorAlert),
}));

export const monitorReadingRelations = relations(monitorReading, ({ one }) => ({
  environment: one(monitorEnvironment, {
    fields: [monitorReading.environmentId],
    references: [monitorEnvironment.id],
  }),
  recorder: one(user, {
    fields: [monitorReading.recordedBy],
    references: [user.id],
  }),
}));

export const monitorAlertRelations = relations(monitorAlert, ({ one }) => ({
  environment: one(monitorEnvironment, {
    fields: [monitorAlert.environmentId],
    references: [monitorEnvironment.id],
  }),
  reading: one(monitorReading, {
    fields: [monitorAlert.readingId],
    references: [monitorReading.id],
  }),
  acknowledger: one(user, {
    fields: [monitorAlert.acknowledgedBy],
    references: [user.id],
  }),
}));

export const projectStockUsageRelations = relations(projectStockUsage, ({ one }) => ({
  project: one(project, {
    fields: [projectStockUsage.projectId],
    references: [project.id],
  }),
  stockItem: one(stockItem, {
    fields: [projectStockUsage.stockItemId],
    references: [stockItem.id],
  }),
  user: one(user, {
    fields: [projectStockUsage.usedBy],
    references: [user.id],
  }),
}));

export const projectEquipmentUsageRelations = relations(projectEquipmentUsage, ({ one }) => ({
  project: one(project, {
    fields: [projectEquipmentUsage.projectId],
    references: [project.id],
  }),
  equipment: one(equipment, {
    fields: [projectEquipmentUsage.equipmentId],
    references: [equipment.id],
  }),
  assigner: one(user, {
    fields: [projectEquipmentUsage.assignedBy],
    references: [user.id],
  }),
}));
