import { relations } from "drizzle-orm";
import {
  pgTable,
  text,
  timestamp,
  date,
  boolean,
  index,
  jsonb,
  integer,
  pgEnum,
  uniqueIndex,
  unique,
  bigserial,
  real,
  numeric,
  customType,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

/**
 * Raw bytes. Drizzle has no built-in `bytea`, and node-postgres hands them back
 * as a Buffer, so the mapping is the identity in both directions.
 */
const bytea = customType<{ data: Buffer; driverData: Buffer }>({
  dataType() {
    return "bytea";
  },
});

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

/**
 * What somebody may do on one research.
 *
 *   lead        — accountable for the research; manages its membership
 *   contributor — records work: notebooks, samples, protocol runs
 *   viewer      — reads, and signs nothing
 *
 * Declared up here rather than beside `researchMember` because `invitation`
 * uses it too, and an invitation is defined before the research tables are.
 */
export const researchRoleEnum = pgEnum("research_role", ["lead", "contributor", "viewer"]);

export const user = pgTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").default(false).notNull(),
  image: text("image"),
  /**
   * Authority over the whole deployment rather than one laboratory.
   *
   * Null for everybody normally — a laboratory's own owner is powerful inside
   * their lab and invisible outside it. "super_admin" is the operator of the
   * installation: the ministry or university IT function that runs Archon for
   * many laboratories and needs to see across them.
   *
   * This is the only field in the schema that grants anything across tenant
   * boundaries, so it is deliberately a single column in one place rather than
   * a role encoded in a membership row. Everything it unlocks goes through
   * `src/lib/auth/platform.ts`, is read-only, and is written to the audit
   * trail of the laboratory being looked at — see the note there.
   */
  platformRole: text("platform_role").$type<"super_admin" | null>(),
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
    // defaultNow() is load-bearing, not decoration: $onUpdate only fires on
    // UPDATE, so without a column default an INSERT that omits this field
    // violates the not-null constraint and fails the whole sign-in.
    updatedAt: timestamp("updated_at")
      .defaultNow()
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
    // See the note on session.updatedAt — same constraint, same failure.
    updatedAt: timestamp("updated_at")
      .defaultNow()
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
  /** Better-Auth's own column (organization plugin). Not ours to repurpose. */
  metadata: text("metadata"),
  /**
   * The laboratory's own declared contact details — shown on assessor-facing
   * documents (the evidence pack cover page) in place of whichever staff
   * member happened to generate the document that day. A pack is a record of
   * the laboratory, not of the individual who clicked the button; printing a
   * personal account email there is both a minor privacy leak and the wrong
   * fact to put on an institutional document.
   */
  contactEmail: text("contact_email"),
  contactAddress: text("contact_address"),
  /**
   * When true, entering a result against an instrument that is overdue for
   * calibration or its daily check is refused rather than merely warned.
   * Off (warn) by default — most laboratories want to know, not be stopped,
   * since an instrument's own quarantine status already withdraws it from
   * service through the equipment/instrument-check modules.
   */
  blockOnInstrumentIssue: boolean("block_on_instrument_issue").default(false).notNull(),
  /**
   * What happens at result release when the latest IQC run for that
   * analyte+instrument is rejected or missing. Only consulted where the
   * result being released has both an analyte (labTest) and an instrument
   * — see `saveResultsAction`.
   */
  iqcReleaseGate: text("iqc_release_gate").default("warn").notNull(),
  /** The controlled document register's procedure for internal QC, if linked. */
  iqcSopId: text("iqc_sop_id").references((): AnyPgColumn => sop.id, { onDelete: "set null" }),
  /** The controlled document register's procedure for EQA/PT, if linked. */
  eqaSopId: text("eqa_sop_id").references((): AnyPgColumn => sop.id, { onDelete: "set null" }),
  /** Months between management reviews — ISO 15189 §8.9. Default matches common accreditation practice. */
  managementReviewIntervalMonths: integer("management_review_interval_months").default(12).notNull(),
  /** The controlled document register's procedure for management review, if linked — ISO 15189 §8.9 (requirement iso15189_14). */
  managementReviewSopId: text("management_review_sop_id").references((): AnyPgColumn => sop.id, { onDelete: "set null" }),
  /** Marks a demo/sandbox organization created by a seed script. Never set true on a real customer org. */
  isDemo: boolean("is_demo").default(false).notNull(),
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
    /**
     * Standing in the laboratory as a whole.
     *
     *   owner        — the laboratory is theirs
     *   admin        — runs it day to day; sees every research in it
     *   member       — staff; sees the laboratory's shared record
     *   collaborator — here for named studies only
     *
     * The fourth is the one that needs explaining. A laboratory frequently
     * needs a person inside one study without giving them the institution: a
     * student on a six-month attachment, a statistician from a partner site,
     * a technician hired for one trial. Making them a `member` would hand them
     * the stock ledger, the audit trail, the accreditation file and every other
     * study in the building — none of which is theirs to see.
     *
     * So a collaborator belongs to the laboratory *only through* the researches
     * they are named on. Remove them from their last research and they can
     * still sign in, but there is nothing here for them to open. See
     * `isResearchScoped` in src/lib/auth/access.ts, which is where this is
     * enforced rather than merely displayed.
     */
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

    /**
     * Set when the invitation is into one research rather than the laboratory.
     *
     * A research lead has to be able to bring their own people in — a study
     * whose lead must ask an administrator every time they need a technician is
     * a study the administrator is really running. But the lead's authority
     * stops at the edge of their study, so what they send is an invitation to
     * *this* research, and accepting it grants exactly that.
     *
     * Null means the older thing: an invitation to the laboratory itself, which
     * only its owner and admins may send.
     */
    projectId: text("project_id").references(() => project.id, { onDelete: "cascade" }),
    /** Which role they take up on that research. Null for laboratory invitations. */
    researchRole: researchRoleEnum("research_role"),
  },
  (table) => [
    index("invitation_organizationId_idx").on(table.organizationId),
    index("invitation_email_idx").on(table.email),
    index("invitation_projectId_idx").on(table.projectId),
  ],
);

// ELN Tables
/**
 * A research — a body of work with its own people, its own lead, and an end.
 *
 * Called `project` in the database because that is what the table has always
 * been and renaming it would rewrite every foreign key in the schema for no
 * behavioural gain. Everywhere a person can see it, it is a *research*: "the
 * malaria vector study", not "project 4".
 *
 * The distinction that matters is that a research is not a folder. It has a
 * named lead who is accountable for it, a membership that is narrower than the
 * laboratory's, and a life that ends — at which point it is archived, keeping
 * its records readable forever while releasing the capacity it occupied.
 */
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

  /**
   * When the work finished and the research was closed.
   *
   * Archiving is not deletion and not a lesser state: the records stay whole,
   * readable and citable, because a study whose data becomes harder to reach
   * the moment it concludes is useless to the assessor who arrives two years
   * later. What archiving releases is *capacity* — an archived research no
   * longer counts against the number a plan may run at once.
   */
  archivedAt: timestamp("archived_at"),
  archivedBy: text("archived_by").references(() => user.id),
  /** Why it closed: "Published", "Funding ended", "Superseded by X". */
  archiveNote: text("archive_note"),

  createdBy: text("created_by").references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * Who may work on one research, and what they may do there.
 *
 * Laboratory membership says a person belongs to the institution. It does not
 * say they belong to a particular study — and in a laboratory running several
 * at once, those are genuinely different questions. A technician on the TB
 * surveillance work has no business in the malaria study's raw data, and an
 * assessor looking at either one expects the access list to reflect that.
 *
 * So a research carries its own list. The laboratory's owner assigns a lead;
 * that lead admits the people who need to be there. Both facts are recorded
 * with who decided and when.
 */
export const researchMember = pgTable(
  "research_member",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /**
     * lead        — accountable for the research; manages its membership
     * contributor — records work: notebooks, samples, protocol runs
     * viewer      — reads, and signs nothing
     */
    role: researchRoleEnum("role").default("contributor").notNull(),
    addedBy: text("added_by").references(() => user.id),
    addedAt: timestamp("added_at").defaultNow().notNull(),
  },
  (table) => [
    index("researchMember_projectId_idx").on(table.projectId),
    index("researchMember_userId_idx").on(table.userId),
    unique("researchMember_project_user_unique").on(table.projectId, table.userId),
  ],
);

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
  /** Title as it stood at this version — a rename is part of the history. */
  title: text("title"),
  /** Why this snapshot exists: "Saved", "Finalized", "Restored from v3". */
  label: text("label"),
  createdBy: text("created_by")
    .references(() => user.id)
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
  index("notebook_version_notebookId_idx").on(table.notebookId),
]);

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

/**
 * Tamper-evident audit trail.
 *
 * Each row is chained to the previous row *for the same organization* via
 * SHA-256: `hash = SHA256(prevHash || canonical(record))`. Altering or deleting
 * any historical row breaks every subsequent hash, which the verification
 * endpoint detects and reports.
 *
 * Required by FDA 21 CFR Part 11 §11.10(e) (secure, computer-generated,
 * time-stamped audit trails) and ISO/IEC 17025 §7.5 (technical records).
 *
 * `seq` gives a global total order that does not depend on clock accuracy.
 */
export const auditLog = pgTable(
  "audit_log",
  {
    id: text("id").primaryKey(),
    seq: bigserial("seq", { mode: "number" }).notNull(),
    organizationId: text("organization_id").references(() => organization.id, {
      onDelete: "restrict",
    }),
    userId: text("user_id")
      .references(() => user.id)
      .notNull(),
    action: text("action").notNull(),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id").notNull(),
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    timestamp: timestamp("timestamp").defaultNow().notNull(),

    /** Hash of the preceding entry for this organization. Null for the first. */
    previousHash: text("previous_hash"),
    /** SHA-256 over the canonical serialization of this entry. */
    entryHash: text("entry_hash"),
    /** Position of this entry within its organization's chain, from 1. */
    chainIndex: integer("chain_index"),
  },
  (table) => [
    index("auditLog_organizationId_idx").on(table.organizationId),
    index("auditLog_userId_idx").on(table.userId),
    index("auditLog_timestamp_idx").on(table.timestamp),
    index("auditLog_resource_idx").on(table.resourceType, table.resourceId),
    uniqueIndex("auditLog_org_chainIndex_idx").on(table.organizationId, table.chainIndex),
  ],
);

// =========================================
// Sample Pipeline Tables
// =========================================

export const sampleStatusEnum = pgEnum("sample_status", [
  "IN_PROGRESS",
  "COMPLETED",
  "ON_HOLD",
  /**
   * Failed a quality gate (e.g. accept/reject on receipt) and stopped there —
   * see `rejectSampleAction`. Terminal, like COMPLETED: the sample does not
   * advance further, but unlike COMPLETED nothing downstream was produced.
   */
  "REJECTED",
]);

export const sampleStageStatusEnum = pgEnum("sample_stage_status", [
  "PENDING",
  "IN_PROGRESS",
  "COMPLETED",
  "SKIPPED",
  /** This is the stage a quality-gate rejection happened at; see sample.status. */
  "REJECTED",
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
  /**
   * A quality gate: this stage can be rejected instead of completed, which
   * stops the sample here (`sample.status` → REJECTED) rather than advancing
   * it. Off by default — most stages are not a pass/fail decision point.
   */
  allowReject?: boolean;
};

export type FrameworkRequirement = {
  key: string;
  title: string;
  description: string;
  /** Plain-English theme — "Personnel", "Equipment" — not a clause number. */
  section?: string;
  /**
   * The standard's own numbered clause, where one is confidently known —
   * e.g. "§6.2.2" for ISO 15189:2022. Absent for frameworks (or individual
   * requirements) where the grouping is thematic rather than a single
   * citable clause; the evidence pack labels those "Theme summary" rather
   * than inventing a citation.
   */
  clause?: string;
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

/**
 * A named grouping of samples within one research — usually by specimen type.
 *
 * A study that handles blood, tissue and water is running three different
 * things: different collection, different storage, different handling, often
 * different people. Presenting them as one undifferentiated list of samples
 * makes the technician who only deals with blood scroll past everything else,
 * and makes "export the blood results" a manual filtering exercise every time
 * somebody is asked for it.
 *
 * So a folder is not decoration. It is the unit a dataset can be cut along —
 * see the `folderId` filter on the sample dataset sources — which is what turns
 * "the blood samples" from a thing you know into a thing you can hand over.
 *
 * Folders live inside a research, not inside the laboratory: two studies may
 * both have a "Blood" folder and they are not the same folder, because they are
 * not the same samples or the same access list.
 */
export const sampleFolder = pgTable(
  "sample_folder",
  {
    id: text("id").primaryKey(),
    name: text("name").notNull(),
    description: text("description"),
    color: text("color").default("#64748b").notNull(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Orders the folders in the UI; ties broken by name. */
    position: integer("position").default(0).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("sampleFolder_projectId_idx").on(table.projectId),
    index("sampleFolder_organizationId_idx").on(table.organizationId),
    // Two folders called "Blood" in one study would make every reference to
    // "the blood samples" ambiguous, including the dataset filter.
    unique("sampleFolder_project_name_unique").on(table.projectId, table.name),
  ],
);

export const sample = pgTable(
  "sample",
  {
    id: text("id").primaryKey(),
    externalId: text("external_id").notNull(),
    projectId: text("project_id")
      .notNull()
      .references(() => project.id, { onDelete: "cascade" }),
    /**
     * Which folder it sits in. Null means unfiled, which is deliberately a
     * legitimate state: a laboratory that has not adopted folders must keep
     * working exactly as before, and every sample recorded before folders
     * existed is unfiled by definition.
     *
     * Deleting a folder sets this null rather than cascading. A folder is a way
     * of arranging samples; destroying the arrangement must never destroy the
     * specimens' records.
     */
    folderId: text("folder_id").references(() => sampleFolder.id, { onDelete: "set null" }),
    /**
     * The patient attendance this specimen came from, for a clinical
     * laboratory. Null for every research sample, which is most of them — a
     * water sample or a cell line has no visit, and requiring one would have
     * made the clinical feature a fork of the module rather than an addition
     * to it.
     */
    visitId: text("visit_id").references(() => patientVisit.id, { onDelete: "set null" }),
    /**
     * Which lab-defined sample type it is — see `labSampleType`. This is what
     * the test entry page is assembled from, so a sample carrying it gets a
     * worksheet built from the admin's decision tree, and a sample without one
     * behaves exactly as samples did before.
     */
    sampleTypeId: text("sample_type_id").references(() => labSampleType.id, {
      onDelete: "set null",
    }),
    /** When the specimen was taken, as distinct from when it was received. */
    collectedAt: timestamp("collected_at"),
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
    index("sample_folderId_idx").on(table.folderId),
    index("sample_workflowId_idx").on(table.workflowId),
    index("sample_visitId_idx").on(table.visitId),
    index("sample_sampleTypeId_idx").on(table.sampleTypeId),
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

/**
 * The expected range for one analyte's result, so a value can be flagged
 * normal/abnormal (or in-range/out-of-range) the moment it is entered rather
 * than left for a reader to work out by eye.
 *
 * Two shapes because "normal" means different things for a number (pH between
 * 4.5 and 8) and a category (glucose is "Negative"; any other option on the
 * list is a positive result). A field carries whichever one fits its type.
 */
export type ProtocolFieldReferenceRange = {
  /** For number / temperature / volume / concentration fields. */
  min?: number;
  max?: number;
  /** For select fields: which option value(s) count as normal/negative. */
  normalValues?: string[];
};

export type ProtocolStepField = {
  id: string;
  name: string;
  type: "text" | "number" | "select" | "checkbox" | "image" | "temperature" | "volume" | "concentration";
  unit?: string;
  options?: string[];
  required?: boolean;
  /** Optional — most fields (instrument settings, notes) have no "normal" value. */
  referenceRange?: ProtocolFieldReferenceRange;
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
    /**
     * The credential for the far system, encrypted at rest.
     *
     * Stored as `{ "__enc": "<blob>" }` — see `src/lib/connectors/credentials.ts`.
     * Never read this column directly; go through `openAuth`, which handles both
     * the encrypted shape and legacy plaintext rows.
     */
    auth: jsonb("auth").$type<ConnectorAuth>().notNull(),
    defaultHeaders: jsonb("default_headers").$type<Record<string, string>>().default({}).notNull(),
    status: text("status").default("active").notNull(), // active | paused | error

    /**
     * Which catalogue entry this system was created from, e.g. "redcap".
     * Null for a hand-configured connector, which can still sync but has no
     * compliance checks — Archon does not know what to ask a system it has
     * never been told about.
     */
    catalogueId: text("catalogue_id"),
    /** Whether this system is interrogated during a compliance sweep. */
    complianceEnabled: boolean("compliance_enabled").default(true).notNull(),
    /**
     * Whether Archon may change anything in this system.
     *
     * Off by default and granted per connection, because the blast radius is
     * somebody else's laboratory data. Compliance probing never needs it — every
     * check is a read — so a connection added purely to be monitored stays
     * incapable of writing, and only a connection deliberately built to move
     * records is given the power to do so. Every write that does happen is
     * recorded in the audit chain.
     */
    writeEnabled: boolean("write_enabled").default(false).notNull(),
    /**
     * Permit private / loopback addresses for this connector only.
     *
     * The bench-network LIMS at 192.168.1.40 is the normal case for a
     * self-hosted laboratory, so this cannot be globally forbidden — but it
     * widens what Archon's server can reach, so it is granted one system at a
     * time and recorded here where an assessor can see who granted it.
     */
    allowPrivateNetwork: boolean("allow_private_network").default(false).notNull(),

    lastSyncAt: timestamp("last_sync_at"),
    /** When the compliance checks last ran against this system. */
    lastProbedAt: timestamp("last_probed_at"),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [index("externalConnector_organizationId_idx").on(table.organizationId)],
);

/**
 * The result of one compliance check against one connected system.
 *
 * Kept as its own table rather than folded into `compliance_item_status`
 * because these are findings *about somebody else's system*. They inform
 * Archon's requirement states but they are not the same kind of fact, and an
 * assessor asking "where did this come from" deserves a row that names the
 * system, the endpoint, and the moment it was measured.
 *
 * One row per system per check, overwritten each sweep; the sweep history in
 * `compliance_scan` carries the record of what changed over time.
 */
export const connectorProbeResult = pgTable(
  "connector_probe_result",
  {
    id: text("id").primaryKey(),
    connectorId: text("connector_id")
      .notNull()
      .references(() => externalConnector.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    /** Catalogue check key, e.g. "keycloak_mfa". */
    checkKey: text("check_key").notNull(),
    /** The compliance property this speaks to, e.g. "access_control". */
    capability: text("capability").notNull(),
    /** PASS | PARTIAL | FAIL | UNKNOWN | ERROR */
    status: text("status").notNull(),
    /** One sentence naming what was actually found. */
    detail: text("detail").notNull(),

    statusCode: integer("status_code"),
    durationMs: integer("duration_ms"),
    measuredAt: timestamp("measured_at").defaultNow().notNull(),
  },
  (table) => [
    index("connectorProbeResult_connectorId_idx").on(table.connectorId),
    index("connectorProbeResult_organizationId_idx").on(table.organizationId),
    unique("connectorProbeResult_connector_check_unique").on(table.connectorId, table.checkKey),
  ],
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

/**
 * A compliance check proposed for a connector that has no catalogue entry — or
 * that needs a check the catalogue does not cover.
 *
 * `catalogue.ts` checks are hand-written TypeScript, vetted once and trusted
 * forever. Nothing here runs AI-generated code: a proposal is a handful of
 * declarative fields — a path, a method, which of the three existing evaluator
 * functions applies — validated against the same enums the catalogue uses.
 * The verdict at sweep time is still computed by Archon's own evaluator, never
 * by the model. AI only helps fill in the form; it never gets to grade its own
 * homework.
 *
 * `approved` gates whether `probeSystem` ever runs this. A proposal an
 * administrator has not looked at must not silently start affecting the
 * readiness score.
 */
export const connectorCustomCheck = pgTable(
  "connector_custom_check",
  {
    id: text("id").primaryKey(),
    connectorId: text("connector_id")
      .notNull()
      .references(() => externalConnector.id, { onDelete: "cascade" }),
    key: text("key").notNull(),
    title: text("title").notNull(),
    /** One of the `Capability` values in connectors/catalogue.ts. */
    capability: text("capability").notNull(),
    description: text("description").notNull(),
    path: text("path").notNull(),
    /** GET or POST only — never a method that can change the far system. */
    method: text("method").default("GET").notNull(),
    query: jsonb("query").$type<Record<string, string>>().default({}).notNull(),
    /** Which built-in evaluator interprets the response: presence | reachability | transport. */
    evaluatorKind: text("evaluator_kind").notNull(),
    /** Templates for the presence evaluator; unused by the other two. */
    presentText: text("present_text"),
    emptyText: text("empty_text"),
    absentText: text("absent_text"),
    proposedBy: text("proposed_by").default("ai").notNull(), // ai | human
    approved: boolean("approved").default(false).notNull(),
    approvedBy: text("approved_by").references(() => user.id),
    approvedAt: timestamp("approved_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    index("connectorCustomCheck_connectorId_idx").on(table.connectorId),
    unique("connectorCustomCheck_connector_key_unique").on(table.connectorId, table.key),
  ],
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

/**
 * A framework this laboratory has chosen to be held to.
 *
 * Nothing is assessed until it is adopted. Previously every built-in framework
 * was inserted into every organization, so a water-testing laboratory seeking
 * ISO/IEC 17025 was also scored against Good Clinical Practice and FAIR data
 * principles — standards it has no obligation to and no intention of meeting.
 * That made the overall score meaningless: it averaged real obligations
 * together with irrelevant ones, and the fastest way to raise it was to satisfy
 * a standard nobody had asked for.
 *
 * Adoption is therefore an explicit act, and a recorded one. Which standards a
 * laboratory holds itself to is exactly the kind of scope decision an assessor
 * asks about, so it carries who decided and when.
 */
export const organizationFramework = pgTable(
  "organization_framework",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Framework code, e.g. "ISO-17025". Matches a built-in or a custom row. */
    frameworkCode: text("framework_code").notNull(),

    /** Why this laboratory is subject to it — useful at assessment. */
    rationale: text("rationale"),

    adoptedBy: text("adopted_by").references(() => user.id),
    adoptedAt: timestamp("adopted_at").defaultNow().notNull(),
  },
  (table) => [
    index("organizationFramework_organizationId_idx").on(table.organizationId),
    unique("organizationFramework_org_code_unique").on(
      table.organizationId,
      table.frameworkCode,
    ),
  ],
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

/**
 * One automated compliance sweep.
 *
 * Kept as history rather than only a current score, because the question an
 * assessor asks is not "are you compliant now" but "were you compliant
 * throughout, and did you notice when you were not". A row per sweep answers
 * the second half.
 */
export const complianceScan = pgTable(
  "compliance_scan",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    /** Weighted mean across every adopted framework, 0–100. */
    overallScore: integer("overall_score").notNull(),
    frameworkCount: integer("framework_count").notNull(),
    requirementCount: integer("requirement_count").notNull(),
    satisfiedCount: integer("satisfied_count").notNull(),
    partialCount: integer("partial_count").notNull(),
    notSatisfiedCount: integer("not_satisfied_count").notNull(),
    manualCount: integer("manual_count").notNull(),

    /**
     * Requirements whose state changed since the previous sweep. This is the
     * part worth reading — a score that has not moved needs no attention.
     */
    drift: jsonb("drift")
      .$type<
        {
          framework: string;
          key: string;
          title: string;
          from: string;
          to: string;
          evidence: string;
        }[]
      >()
      .default([])
      .notNull(),

    /** "scheduled" for the periodic sweep, "manual" when someone asked. */
    trigger: text("trigger").default("scheduled").notNull(),
    /** Connected systems interrogated during this sweep, and what they said. */
    systemsProbed: integer("systems_probed").default(0).notNull(),
    systemsUnreachable: integer("systems_unreachable").default(0).notNull(),
    externalFailures: integer("external_failures").default(0).notNull(),
    durationMs: integer("duration_ms"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("complianceScan_organizationId_idx").on(table.organizationId),
    index("complianceScan_createdAt_idx").on(table.createdAt),
  ],
);

/**
 * An AI-generated compliance concern, surfaced advisory-only.
 *
 * `readiness.ts` deliberately never asks a model to render a verdict — see the
 * comment in `compliance/monitor.ts` about why an earlier version that did was
 * removed. Findings here are the same content the assistant reads (SOPs,
 * protocols, nonconformity narratives, MANUAL attestation notes) reviewed for
 * things worth a human's attention, but they carry no weight of their own:
 * nothing in `readiness.ts` reads this table, no score changes because of a row
 * here, and a requirement's SATISFIED/PARTIAL/MANUAL state is never derived
 * from it. It is a second pair of eyes, not a second scorer.
 */
export const complianceAiFinding = pgTable(
  "compliance_ai_finding",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    /** What was reviewed: sop | protocol | nonconformity | attestation. */
    sourceType: text("source_type").notNull(),
    sourceId: text("source_id").notNull(),
    /** Human-readable label for the source, e.g. the SOP's title. */
    sourceLabel: text("source_label").notNull(),

    severity: text("severity").notNull(), // info | low | medium | high
    title: text("title").notNull(),
    summary: text("summary").notNull(),
    /** Framework codes this concern plausibly bears on, e.g. ["iso17025"]. */
    frameworkCodes: jsonb("framework_codes").$type<string[]>().default([]).notNull(),
    /** Which model produced this, so an assessor's question has an answer. */
    model: text("model").notNull(),

    status: text("status").default("open").notNull(), // open | dismissed
    dismissedBy: text("dismissed_by").references(() => user.id),
    dismissedAt: timestamp("dismissed_at"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    index("complianceAiFinding_organizationId_idx").on(table.organizationId),
    unique("complianceAiFinding_org_source_title_unique").on(
      table.organizationId,
      table.sourceType,
      table.sourceId,
      table.title,
    ),
  ],
);

export const complianceAiFindingRelations = relations(complianceAiFinding, ({ one }) => ({
  organization: one(organization, {
    fields: [complianceAiFinding.organizationId],
    references: [organization.id],
  }),
  dismisser: one(user, {
    fields: [complianceAiFinding.dismissedBy],
    references: [user.id],
  }),
}));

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
    /**
     * Physical layout of a box, so the archive can be drawn rather than
     * described. A 9×9 box renders as a grid whose A1 is the same A1 the
     * person is looking at, which is the difference between finding a vial in
     * seconds and opening every box on the rack.
     */
    gridRows: integer("grid_rows"),
    gridColumns: integer("grid_columns"),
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

/**
 * A physical sensor reporting into an environment.
 *
 * Devices authenticate with their own bearer token rather than a user session
 * or a shared API key: a sensor bolted inside a freezer cannot hold a person's
 * credentials, and a compromised device must be revocable on its own without
 * disturbing any other integration. Only the SHA-256 of the token is stored —
 * the token itself is shown once, at registration, and is unrecoverable after.
 */
export const monitorDevice = pgTable(
  "monitor_device",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /**
     * The environment this device reports into.
     *
     * Nullable on purpose. A sensor is registered before it has anything to
     * say, and requiring somebody to describe an environment by hand first
     * gets the order backwards — you plug the thing in, it tells you what it
     * measures, and the environment is built from that. Archon fills this in
     * automatically the first time the device reports.
     */
    environmentId: text("environment_id").references(() => monitorEnvironment.id, {
      onDelete: "set null",
    }),

    name: text("name").notNull(),
    /** Free text: "ESP32 + DHT22", "Raspberry Pi", a logger model number. */
    hardware: text("hardware"),
    location: text("location"),

    tokenHash: text("token_hash").notNull().unique(),
    /** First characters, so a device is identifiable in the UI and in logs. */
    tokenPrefix: text("token_prefix").notNull(),
    status: text("status").default("active").notNull(), // "active" | "revoked"

    // ── Configuration the device polls for ──────────────────────────────────
    /** How often the device should sample and report. */
    sampleIntervalSeconds: integer("sample_interval_seconds").default(300).notNull(),
    /**
     * Silence after which the device counts as offline. Generous by default
     * relative to the sample interval, so one dropped reading over flaky WiFi
     * does not page somebody at 3am.
     */
    offlineAfterSeconds: integer("offline_after_seconds").default(1800).notNull(),
    enabled: boolean("enabled").default(true).notNull(),

    // ── Health, reported by the device ──────────────────────────────────────
    lastSeenAt: timestamp("last_seen_at"),
    lastReadingAt: timestamp("last_reading_at"),
    firmwareVersion: text("firmware_version"),
    ipAddress: text("ip_address"),
    /** WiFi signal strength in dBm, for diagnosing dropouts. */
    signalStrength: integer("signal_strength"),
    batteryPercent: integer("battery_percent"),
    /** Set when an offline alert has been raised, so it is raised only once. */
    offlineAlertedAt: timestamp("offline_alerted_at"),

    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("monitorDevice_organizationId_idx").on(table.organizationId),
    index("monitorDevice_environmentId_idx").on(table.environmentId),
  ],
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
    /** Set when a sensor produced the reading; null for a manual entry. */
    deviceId: text("device_id").references(() => monitorDevice.id, { onDelete: "set null" }),
    recordedBy: text("recorded_by").references(() => user.id),
    recordedAt: timestamp("recorded_at").defaultNow().notNull(),
  },
  (table) => [
    index("monitorReading_environmentId_idx").on(table.environmentId),
    index("monitorReading_recordedAt_idx").on(table.recordedAt),
    index("monitorReading_deviceId_idx").on(table.deviceId),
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
    direction: text("direction").notNull(), // "above" | "below" | "offline"
    /**
     * "threshold" for an out-of-range reading, "offline" for a device that
     * stopped reporting. A freezer whose sensor has gone silent is at least as
     * urgent as one reading too warm, and the two need telling apart.
     */
    kind: text("kind").default("threshold").notNull(),
    deviceId: text("device_id").references(() => monitorDevice.id, { onDelete: "set null" }),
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
  complianceAiFindings: many(complianceAiFinding),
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
  probeResults: many(connectorProbeResult),
  customChecks: many(connectorCustomCheck),
}));

export const connectorCustomCheckRelations = relations(connectorCustomCheck, ({ one }) => ({
  connector: one(externalConnector, {
    fields: [connectorCustomCheck.connectorId],
    references: [externalConnector.id],
  }),
  approver: one(user, {
    fields: [connectorCustomCheck.approvedBy],
    references: [user.id],
  }),
}));

export const connectorProbeResultRelations = relations(connectorProbeResult, ({ one }) => ({
  connector: one(externalConnector, {
    fields: [connectorProbeResult.connectorId],
    references: [externalConnector.id],
  }),
  organization: one(organization, {
    fields: [connectorProbeResult.organizationId],
    references: [organization.id],
  }),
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
  /** The research this invitation is into, when it is not a laboratory-wide one. */
  research: one(project, {
    fields: [invitation.projectId],
    references: [project.id],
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
  members: many(researchMember),
}));

export const researchMemberRelations = relations(researchMember, ({ one }) => ({
  research: one(project, {
    fields: [researchMember.projectId],
    references: [project.id],
  }),
  user: one(user, {
    fields: [researchMember.userId],
    references: [user.id],
  }),
  addedByUser: one(user, {
    fields: [researchMember.addedBy],
    references: [user.id],
  }),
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

export const sampleFolderRelations = relations(sampleFolder, ({ one, many }) => ({
  project: one(project, {
    fields: [sampleFolder.projectId],
    references: [project.id],
  }),
  organization: one(organization, {
    fields: [sampleFolder.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [sampleFolder.createdBy],
    references: [user.id],
  }),
  samples: many(sample),
}));

export const sampleRelations = relations(sample, ({ one, many }) => ({
  project: one(project, {
    fields: [sample.projectId],
    references: [project.id],
  }),
  folder: one(sampleFolder, {
    fields: [sample.folderId],
    references: [sampleFolder.id],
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
  /** Both null for a research sample — see the columns on `sample`. */
  visit: one(patientVisit, {
    fields: [sample.visitId],
    references: [patientVisit.id],
  }),
  sampleType: one(labSampleType, {
    fields: [sample.sampleTypeId],
    references: [labSampleType.id],
  }),
  results: many(sampleResult),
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

  /**
   * When this batch expires. Null for supplies that don't — a centrifuge
   * tube rack has no expiry date, and requiring one would just train people
   * to enter a meaningless far-future date.
   */
  expiryDate: timestamp("expiry_date"),
  /**
   * How many days before `expiryDate` counts as "approaching" for alerting.
   * Per item rather than a global constant: a slow-moving frozen reagent and
   * a same-week reactive both live in this table, and one warning window does
   * not fit both.
   */
  expiryAlertDays: integer("expiry_alert_days").default(30).notNull(),

  /**
   * The barcode printed on the manufacturer's packaging, read on arrival.
   * Not globally unique — two organizations stock the same catalogue item —
   * so uniqueness is enforced per organization by the index below.
   */
  barcode: text("barcode"),

  /**
   * Token behind the item's printed QR label.
   *
   * Distinct from the barcode: the barcode is the manufacturer's, shared by
   * every laboratory that buys the product, and is read on arrival. This is
   * ours, unique to this item in this organization, and is what somebody scans
   * with their phone when taking stock off the shelf.
   */
  qrToken: text("qr_token").unique(),

  // ── Automatic reordering ────────────────────────────────────────────────
  /**
   * Off by default, deliberately. Crossing a threshold sends a purchase order
   * to a supplier, which commits money without a person in the loop; that is
   * something a laboratory opts into per item, not something that starts
   * happening to existing stock the day the feature ships.
   */
  autoReorder: boolean("auto_reorder").default(false).notNull(),
  /** How much to order when the reorder point is reached. */
  reorderQuantity: integer("reorder_quantity"),
  /** Guards against re-ordering the same item repeatedly while stock is low. */
  lastReorderedAt: timestamp("last_reordered_at"),

  organizationId: text("organization_id").notNull().references(() => organization.id, { onDelete: "cascade" }),
  createdBy: text("created_by").references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
  index("stockItem_organizationId_idx").on(table.organizationId),
  uniqueIndex("stockItem_org_barcode_idx").on(table.organizationId, table.barcode),
]);

export const purchaseOrderStatusEnum = pgEnum("purchase_order_status", [
  "DRAFT",
  "SENT",
  "ACKNOWLEDGED",
  "RECEIVED",
  "CANCELLED",
]);

/**
 * A reorder raised against a supplier.
 *
 * Kept as a record even when it was generated automatically: an order placed
 * by a threshold rather than by a person still has to be answerable for at
 * audit, and "who ordered this" must have an answer other than silence.
 */
export const purchaseOrder = pgTable(
  "purchase_order",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Human-readable register number, e.g. "PO-2026-0007". */
    reference: text("reference").notNull(),
    stockItemId: text("stock_item_id")
      .notNull()
      .references(() => stockItem.id, { onDelete: "cascade" }),
    supplierId: text("supplier_id").references(() => supplier.id),

    quantity: integer("quantity").notNull(),
    unit: text("unit").notNull(),
    status: purchaseOrderStatusEnum("status").default("DRAFT").notNull(),

    /** True when a threshold raised this rather than a person. */
    automatic: boolean("automatic").default(false).notNull(),
    /** Stock level that triggered it, for the audit trail. */
    triggeredAtQuantity: integer("triggered_at_quantity"),

    sentTo: text("sent_to"),
    sentAt: timestamp("sent_at"),
    /** Set when sending failed, so a silent failure is visible in the UI. */
    sendError: text("send_error"),

    receivedAt: timestamp("received_at"),
    receivedBy: text("received_by").references(() => user.id),
    notes: text("notes"),

    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("purchaseOrder_organizationId_idx").on(table.organizationId),
    index("purchaseOrder_stockItemId_idx").on(table.stockItemId),
  ],
);

// Stockroom badges were removed: identity now comes from the signed-in session
// on the phone that scans an item's shelf label, so there is nothing to print,
// issue, lose or revoke.

export const stockTransaction = pgTable("stock_transaction", {
  id: text("id").primaryKey(),
  stockItemId: text("stock_item_id").notNull().references(() => stockItem.id, { onDelete: "cascade" }),
  type: text("type").notNull(),
  quantity: integer("quantity").notNull(),
  notes: text("notes"),
  performedBy: text("performed_by").references(() => user.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

/**
 * Stock alerts — low stock and expiry.
 *
 * Deliberately the same shape as `monitorAlert`: a `kind` distinguishing what
 * triggered it, `value`/`threshold`/`direction` describing the breach, and an
 * acknowledge trail. A laboratory that already knows how to work an
 * environmental-monitoring alert should not have to learn a second UI for a
 * stockroom one. One open (unacknowledged) alert per item per kind, exactly
 * like a threshold breach — see `raiseLowStockAlert` / `runExpiryWatchdog`.
 */
export const stockAlert = pgTable(
  "stock_alert",
  {
    id: text("id").primaryKey(),
    stockItemId: text("stock_item_id").notNull().references(() => stockItem.id, { onDelete: "cascade" }),
    kind: text("kind").notNull(), // "low_stock" | "expiry"
    value: text("value").notNull(),
    threshold: text("threshold").notNull(),
    direction: text("direction").notNull(), // "below" | "approaching" | "passed"
    acknowledged: boolean("acknowledged").default(false).notNull(),
    acknowledgedBy: text("acknowledged_by").references(() => user.id),
    acknowledgedAt: timestamp("acknowledged_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("stockAlert_stockItemId_idx").on(table.stockItemId)],
);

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

  // Calibration — ISO/IEC 17025 section 6.4.
  // Equipment whose measurements affect reported results must be calibrated on
  // a defined interval, with traceability to a reference standard.
  requiresCalibration: boolean("requires_calibration").default(false).notNull(),
  calibrationIntervalMonths: integer("calibration_interval_months"),
  lastCalibrationDate: timestamp("last_calibration_date"),
  nextCalibrationDate: timestamp("next_calibration_date"),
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

/**
 * A dataset generated from Archon's own records, or uploaded from outside.
 *
 * Generated datasets keep the query that produced them — source, filters and
 * selected columns — so a result quoted in a paper can be regenerated and shown
 * to be the same extraction, which a bare CSV on disk can never demonstrate.
 */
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

  /** "upload" for an imported file, "generated" for an extraction. */
  origin: text("origin").default("upload").notNull(),
  /** Source registry key the rows were extracted from. */
  source: text("source"),
  /** Filters applied at generation time, for reproducibility. */
  filters: jsonb("filters").$type<Record<string, unknown>>(),
  /** Column keys included, in order. */
  columns: jsonb("columns").$type<string[]>(),
  /** Rows written, so the size is known without reading the file. */
  rowCount: integer("row_count"),
  format: text("format"),
  generatedAt: timestamp("generated_at"),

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

export const purchaseOrderRelations = relations(purchaseOrder, ({ one }) => ({
  organization: one(organization, {
    fields: [purchaseOrder.organizationId],
    references: [organization.id],
  }),
  stockItem: one(stockItem, {
    fields: [purchaseOrder.stockItemId],
    references: [stockItem.id],
  }),
  supplier: one(supplier, {
    fields: [purchaseOrder.supplierId],
    references: [supplier.id],
  }),
  creator: one(user, {
    fields: [purchaseOrder.createdBy],
    references: [user.id],
  }),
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
  alerts: many(stockAlert),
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

export const stockAlertRelations = relations(stockAlert, ({ one }) => ({
  stockItem: one(stockItem, {
    fields: [stockAlert.stockItemId],
    references: [stockItem.id],
  }),
  acknowledger: one(user, {
    fields: [stockAlert.acknowledgedBy],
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

export const organizationFrameworkRelations = relations(organizationFramework, ({ one }) => ({
  organization: one(organization, {
    fields: [organizationFramework.organizationId],
    references: [organization.id],
  }),
  adopter: one(user, {
    fields: [organizationFramework.adoptedBy],
    references: [user.id],
  }),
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
  devices: many(monitorDevice),
}));

export const monitorDeviceRelations = relations(monitorDevice, ({ one, many }) => ({
  organization: one(organization, {
    fields: [monitorDevice.organizationId],
    references: [organization.id],
  }),
  environment: one(monitorEnvironment, {
    fields: [monitorDevice.environmentId],
    references: [monitorEnvironment.id],
  }),
  creator: one(user, {
    fields: [monitorDevice.createdBy],
    references: [user.id],
  }),
  readings: many(monitorReading),
}));

export const monitorReadingRelations = relations(monitorReading, ({ one }) => ({
  environment: one(monitorEnvironment, {
    fields: [monitorReading.environmentId],
    references: [monitorEnvironment.id],
  }),
  device: one(monitorDevice, {
    fields: [monitorReading.deviceId],
    references: [monitorDevice.id],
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
  device: one(monitorDevice, {
    fields: [monitorAlert.deviceId],
    references: [monitorDevice.id],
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

// =========================================
// Accreditation & Data Integrity
//
// These tables implement the controls that regulated laboratories are audited
// against. Clause references are to ISO/IEC 17025:2017 and FDA 21 CFR Part 11.
// =========================================

export const signatureMeaningEnum = pgEnum("signature_meaning", [
  "AUTHORSHIP",
  "REVIEW",
  "APPROVAL",
  "VERIFICATION",
  "RESPONSIBILITY",
  "WITNESS",
]);

/**
 * Electronic signature — 21 CFR Part 11 sections 11.50 and 11.70.
 *
 * A compliant signature binds four things to the record: who signed, what the
 * signature means, when it was executed, and a cryptographic digest of the
 * exact record content at signing time. `contentHash` is what allows the
 * signature to detect later modification of the signed record.
 *
 * Re-authentication is mandatory: `signingMethod` records how identity was
 * re-established at the moment of signing, never merely "had a session".
 */
export const electronicSignature = pgTable(
  "electronic_signature",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    resourceType: text("resource_type").notNull(),
    resourceId: text("resource_id").notNull(),

    userId: text("user_id").notNull().references(() => user.id),
    // Denormalised so the signature stays legible if the user is later renamed.
    signerName: text("signer_name").notNull(),
    signerEmail: text("signer_email").notNull(),
    signerRole: text("signer_role").notNull(),

    meaning: signatureMeaningEnum("meaning").notNull(),
    // Free-text statement the signer affirmed, shown verbatim in the audit pack.
    statement: text("statement").notNull(),
    reason: text("reason"),

    // SHA-256 of the record content as it existed when signed.
    contentHash: text("content_hash").notNull(),
    signingMethod: text("signing_method").default("password").notNull(),

    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    signedAt: timestamp("signed_at").defaultNow().notNull(),

    // Signatures are never deleted; they are invalidated with an explicit reason.
    invalidatedAt: timestamp("invalidated_at"),
    invalidatedBy: text("invalidated_by").references(() => user.id),
    invalidationReason: text("invalidation_reason"),
  },
  (table) => [
    index("electronicSignature_organizationId_idx").on(table.organizationId),
    index("electronicSignature_resource_idx").on(table.resourceType, table.resourceId),
    index("electronicSignature_userId_idx").on(table.userId),
  ],
);

// Nonconformity and CAPA — ISO/IEC 17025 section 7.10 (nonconforming work) and
// section 8.7 (corrective action). Assessors examine this register first; an
// empty CAPA register is itself a finding.

export const nonconformitySeverityEnum = pgEnum("nonconformity_severity", [
  "OBSERVATION",
  "MINOR",
  "MAJOR",
  "CRITICAL",
]);

export const nonconformityStatusEnum = pgEnum("nonconformity_status", [
  "OPEN",
  "INVESTIGATING",
  "ACTION_PLANNED",
  "ACTION_IN_PROGRESS",
  "PENDING_VERIFICATION",
  "CLOSED",
  "CANCELLED",
]);

export const nonconformitySourceEnum = pgEnum("nonconformity_source", [
  "INTERNAL_AUDIT",
  "EXTERNAL_AUDIT",
  "CUSTOMER_COMPLAINT",
  "STAFF_REPORT",
  "EQUIPMENT_FAILURE",
  "PROFICIENCY_TESTING",
  "MANAGEMENT_REVIEW",
  "DEVIATION",
  "OTHER",
  /** A Westgard reject on an internal QC run — see `iqcRun`. */
  "IQC_REJECTION",
  /** An unacceptable performance result on an EQA/PT round — see `eqaRound`. */
  "EQA_UNACCEPTABLE",
]);

export const nonconformity = pgTable(
  "nonconformity",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    // Human-readable register number, e.g. "NC-2026-014".
    reference: text("reference").notNull(),
    title: text("title").notNull(),
    description: text("description").notNull(),

    severity: nonconformitySeverityEnum("severity").default("MINOR").notNull(),
    status: nonconformityStatusEnum("status").default("OPEN").notNull(),
    source: nonconformitySourceEnum("source").default("STAFF_REPORT").notNull(),

    // Optional link to the thing that went wrong.
    relatedResourceType: text("related_resource_type"),
    relatedResourceId: text("related_resource_id"),
    // Clause keys this nonconformity breaches, e.g. ["17025-6.4", "17025-7.7"].
    affectedRequirements: jsonb("affected_requirements").$type<string[]>().default([]).notNull(),

    immediateAction: text("immediate_action"),
    rootCause: text("root_cause"),
    rootCauseMethod: text("root_cause_method"),

    detectedAt: timestamp("detected_at").defaultNow().notNull(),
    dueAt: timestamp("due_at"),
    closedAt: timestamp("closed_at"),

    reportedBy: text("reported_by").references(() => user.id),
    assignedTo: text("assigned_to").references(() => user.id),

    // Effectiveness review — section 8.7.3 requires verifying the action worked.
    effectivenessVerified: boolean("effectiveness_verified").default(false).notNull(),
    effectivenessNotes: text("effectiveness_notes"),
    verifiedBy: text("verified_by").references(() => user.id),
    verifiedAt: timestamp("verified_at"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    index("nonconformity_organizationId_idx").on(table.organizationId),
    index("nonconformity_status_idx").on(table.status),
    unique("nonconformity_org_reference_unique").on(table.organizationId, table.reference),
  ],
);

export const capaActionStatusEnum = pgEnum("capa_action_status", [
  "PLANNED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
]);

export const capaAction = pgTable(
  "capa_action",
  {
    id: text("id").primaryKey(),
    nonconformityId: text("nonconformity_id")
      .notNull()
      .references(() => nonconformity.id, { onDelete: "cascade" }),
    // "CORRECTION" fixes this instance; "CORRECTIVE" prevents recurrence.
    actionType: text("action_type").default("CORRECTIVE").notNull(),
    description: text("description").notNull(),
    status: capaActionStatusEnum("status").default("PLANNED").notNull(),
    assignedTo: text("assigned_to").references(() => user.id),
    dueAt: timestamp("due_at"),
    completedAt: timestamp("completed_at"),
    completionNotes: text("completion_notes"),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [index("capaAction_nonconformityId_idx").on(table.nonconformityId)],
);

// Personnel competency — ISO/IEC 17025 section 6.2. The lab must demonstrate
// that each person performing a given activity is authorised and competent.

export const competencyStatusEnum = pgEnum("competency_status", [
  "NOT_STARTED",
  "IN_TRAINING",
  "COMPETENT",
  "EXPIRED",
  "SUSPENDED",
]);

// A named capability the lab authorises people to perform.
export const competency = pgTable(
  "competency",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description"),
    category: text("category"),
    // Linked SOPs that define the method for this competency.
    requiredSopIds: jsonb("required_sop_ids").$type<string[]>().default([]).notNull(),
    // Months until a granted competency expires. Null means it does not expire.
    revalidationMonths: integer("revalidation_months"),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [index("competency_organizationId_idx").on(table.organizationId)],
);

// One person's authorisation status against one competency.
export const competencyRecord = pgTable(
  "competency_record",
  {
    id: text("id").primaryKey(),
    competencyId: text("competency_id")
      .notNull()
      .references(() => competency.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    status: competencyStatusEnum("status").default("NOT_STARTED").notNull(),

    trainingCompletedAt: timestamp("training_completed_at"),
    assessedAt: timestamp("assessed_at"),
    // Who signed off that this person is competent — must not be the person.
    assessedBy: text("assessed_by").references(() => user.id),
    assessmentNotes: text("assessment_notes"),
    evidenceUrl: text("evidence_url"),

    validUntil: timestamp("valid_until"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    index("competencyRecord_organizationId_idx").on(table.organizationId),
    index("competencyRecord_userId_idx").on(table.userId),
    unique("competencyRecord_competency_user_unique").on(table.competencyId, table.userId),
  ],
);

// Equipment calibration — ISO/IEC 17025 section 6.4. Distinct from maintenance:
// calibration establishes metrological traceability to a reference standard.

export const calibrationResultEnum = pgEnum("calibration_result", [
  "PASS",
  "PASS_WITH_ADJUSTMENT",
  "FAIL",
  "LIMITED_USE",
]);

export const calibrationRecord = pgTable(
  "calibration_record",
  {
    id: text("id").primaryKey(),
    equipmentId: text("equipment_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    performedAt: timestamp("performed_at").defaultNow().notNull(),
    nextDueAt: timestamp("next_due_at"),
    result: calibrationResultEnum("result").default("PASS").notNull(),

    // Who performed it — an external body, or an internal user.
    performedByUserId: text("performed_by_user_id").references(() => user.id),
    performedByExternal: text("performed_by_external"),
    // Accreditation number of the calibrating body — the traceability link.
    certificateNumber: text("certificate_number"),
    certificateUrl: text("certificate_url"),
    // Reference standard used, establishing traceability to SI units.
    traceableTo: text("traceable_to"),

    measurementUncertainty: text("measurement_uncertainty"),
    toleranceSpec: text("tolerance_spec"),
    asFoundCondition: text("as_found_condition"),
    asLeftCondition: text("as_left_condition"),
    notes: text("notes"),

    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("calibrationRecord_equipmentId_idx").on(table.equipmentId),
    index("calibrationRecord_organizationId_idx").on(table.organizationId),
    index("calibrationRecord_nextDueAt_idx").on(table.nextDueAt),
  ],
);

/**
 * Daily instrument checks — ISO/IEC 17025 §6.4.10, GLP §4.
 *
 * The annual calibration in `calibration_record` establishes traceability once
 * a year. It says nothing about whether the balance was reading true this
 * morning. §6.4.10 covers exactly that gap: "when intermediate checks are
 * necessary to maintain confidence in the performance of the equipment, these
 * checks shall be carried out according to a procedure."
 *
 * So a check is a standing definition — the 200 g class E2 weight, the pH 7.00
 * buffer, the reference thermometer — and each day's reading is a result
 * against it. The tolerance lives on the definition rather than in the
 * operator's head, which is what lets the system, not the operator, decide
 * whether a reading passed.
 */

export const instrumentCheckFrequencyEnum = pgEnum("instrument_check_frequency", [
  "DAILY",
  "WEEKDAYS",
  "WEEKLY",
  "MONTHLY",
]);

export const instrumentCheckKindEnum = pgEnum("instrument_check_kind", [
  // A reading compared against a target and tolerance.
  "NUMERIC",
  // An observation with no number attached — a seal intact, a lamp lit.
  "PASS_FAIL",
]);

export const instrumentCheckOutcomeEnum = pgEnum("instrument_check_outcome", [
  "PASS",
  // Inside tolerance but in its outer band: a drift warning, not a failure.
  "MARGINAL",
  "FAIL",
]);

export const instrumentCheck = pgTable(
  "instrument_check",
  {
    id: text("id").primaryKey(),
    equipmentId: text("equipment_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    name: text("name").notNull(),
    kind: instrumentCheckKindEnum("kind").default("NUMERIC").notNull(),
    frequency: instrumentCheckFrequencyEnum("frequency").default("DAILY").notNull(),

    // Acceptance criteria for a NUMERIC check: target ± tolerance, in `unit`.
    unit: text("unit"),
    targetValue: real("target_value"),
    tolerance: real("tolerance"),

    // The artefact the instrument is checked against. Without it the reading
    // means nothing — an assessor asks which weight, which buffer, which lot.
    referenceStandard: text("reference_standard"),
    instructions: text("instructions"),

    // A failed check withdraws the instrument from service. True for anything
    // whose reading affects a reported result; false for advisory checks.
    quarantineOnFail: boolean("quarantine_on_fail").default(true).notNull(),

    // Retired checks stop appearing on the board but keep their results.
    active: boolean("active").default(true).notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),

    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("instrumentCheck_equipmentId_idx").on(table.equipmentId),
    index("instrumentCheck_organizationId_idx").on(table.organizationId),
  ],
);

export const instrumentCheckResult = pgTable(
  "instrument_check_result",
  {
    id: text("id").primaryKey(),
    checkId: text("check_id")
      .notNull()
      .references(() => instrumentCheck.id, { onDelete: "cascade" }),
    // Denormalised so the board and the evidence pack can filter by instrument
    // without a join through the definition.
    equipmentId: text("equipment_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    // The day the reading counts for, as the laboratory reckons days. Distinct
    // from `performedAt`, so a check done at 07:00 and entered at 16:00 still
    // sits on the right day.
    checkDate: date("check_date").notNull(),
    performedAt: timestamp("performed_at").defaultNow().notNull(),

    value: real("value"),
    // value − target, stored so trends can be read without recomputing against
    // a tolerance that may since have been retuned.
    deviation: real("deviation"),
    outcome: instrumentCheckOutcomeEnum("outcome").notNull(),

    observation: text("observation"),
    // Mandatory on a failure: what was done about it.
    correctiveAction: text("corrective_action"),
    notes: text("notes"),

    // Set when this result took the instrument out of service.
    quarantined: boolean("quarantined").default(false).notNull(),
    nonconformityId: text("nonconformity_id").references(() => nonconformity.id, {
      onDelete: "set null",
    }),

    performedBy: text("performed_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("instrumentCheckResult_checkId_idx").on(table.checkId),
    index("instrumentCheckResult_equipmentId_idx").on(table.equipmentId),
    index("instrumentCheckResult_org_date_idx").on(table.organizationId, table.checkDate),
  ],
);

// Accreditation evidence packs — the export an assessor is handed.

export const evidencePack = pgTable(
  "evidence_pack",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    frameworkId: text("framework_id").references(() => complianceFramework.id, {
      onDelete: "set null",
    }),
    frameworkName: text("framework_name").notNull(),
    title: text("title").notNull(),

    periodStart: timestamp("period_start"),
    periodEnd: timestamp("period_end"),

    // Readiness percentage at time of generation.
    readinessScore: real("readiness_score"),
    // Denormalised counts so the pack stays meaningful after data changes.
    summary: jsonb("summary").$type<Record<string, unknown>>().default({}).notNull(),
    // SHA-256 of the generated document, so the pack is verifiable later.
    contentHash: text("content_hash").notNull(),
    // Audit chain head at generation time — proves what the trail looked like.
    auditChainHead: text("audit_chain_head"),
    auditChainIndex: integer("audit_chain_index"),

    generatedBy: text("generated_by").references(() => user.id),
    generatedAt: timestamp("generated_at").defaultNow().notNull(),
  },
  (table) => [index("evidencePack_organizationId_idx").on(table.organizationId)],
);

/**
 * The keypair that externally anchors one organization's audit chain.
 *
 * Generated on first use, one row per organization. The private key is
 * encrypted at rest with the application's own field encryption — but that is
 * not what makes the anchor "external": the point is that the *public* key is
 * meant to leave the system. A laboratory that copies this public key out to
 * its own QA file, a printed record, or its accreditation body can later
 * confirm that a signature claiming to be this laboratory's really was
 * produced by this keypair, even if an attacker had since gained full database
 * access and rewritten history, hashes and all — rewriting history would still
 * not let them forge a new signature under the old anchored head without this
 * private key, and the laboratory's externally-held public key is what makes
 * that forgery detectable instead of merely theoretical.
 */
export const auditAnchorKey = pgTable(
  "audit_anchor_key",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .unique()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** Raw 32-byte Ed25519 public key, base64. Meant to be copied out and kept. */
    publicKey: text("public_key").notNull(),
    /** Raw 32-byte Ed25519 private key, encrypted at rest. Never leaves this table. */
    privateKeyEncrypted: text("private_key_encrypted").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
);

/**
 * One signed attestation of the audit chain's state at a point in time.
 *
 * Append-only — nothing ever updates or deletes a row here. Each anchor signs
 * exactly `{organizationId, chainIndex, headHash, anchoredAt}` (see
 * `canonicalAnchorMessage` in `src/lib/audit/anchor.ts`), so a later dispute
 * about whether the trail was altered *before* this anchor was produced can be
 * settled by anyone holding the public key: recompute the chain head as it
 * stands now, and if an earlier anchor names a `headIndex` the current chain
 * still agrees with at that index, nothing between those two points was
 * rewritten.
 */
export const auditAnchor = pgTable(
  "audit_anchor",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    chainIndex: integer("chain_index"),
    headHash: text("head_hash"),
    /** The exact canonical string that was signed — kept for independent reverification. */
    message: text("message").notNull(),
    /** Ed25519 signature over `message`, base64. */
    signature: text("signature").notNull(),
    /** SHA-256 of the public key that produced this signature, hex, for display. */
    publicKeyFingerprint: text("public_key_fingerprint").notNull(),
    anchoredAt: timestamp("anchored_at").defaultNow().notNull(),
    anchoredBy: text("anchored_by").references(() => user.id),
  },
  (table) => [
    index("auditAnchor_organizationId_idx").on(table.organizationId),
    index("auditAnchor_org_anchoredAt_idx").on(table.organizationId, table.anchoredAt),
  ],
);

export const auditAnchorKeyRelations = relations(auditAnchorKey, ({ one }) => ({
  organization: one(organization, {
    fields: [auditAnchorKey.organizationId],
    references: [organization.id],
  }),
}));

export const auditAnchorRelations = relations(auditAnchor, ({ one }) => ({
  organization: one(organization, {
    fields: [auditAnchor.organizationId],
    references: [organization.id],
  }),
  signer: one(user, {
    fields: [auditAnchor.anchoredBy],
    references: [user.id],
  }),
}));

export type AuditAnchorKey = typeof auditAnchorKey.$inferSelect;
export type AuditAnchor = typeof auditAnchor.$inferSelect;


export const electronicSignatureRelations = relations(electronicSignature, ({ one }) => ({
  organization: one(organization, {
    fields: [electronicSignature.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [electronicSignature.userId],
    references: [user.id],
  }),
}));

export const nonconformityRelations = relations(nonconformity, ({ one, many }) => ({
  organization: one(organization, {
    fields: [nonconformity.organizationId],
    references: [organization.id],
  }),
  reporter: one(user, {
    fields: [nonconformity.reportedBy],
    references: [user.id],
    relationName: "nonconformityReporter",
  }),
  assignee: one(user, {
    fields: [nonconformity.assignedTo],
    references: [user.id],
    relationName: "nonconformityAssignee",
  }),
  verifier: one(user, {
    fields: [nonconformity.verifiedBy],
    references: [user.id],
    relationName: "nonconformityVerifier",
  }),
  actions: many(capaAction),
}));

export const capaActionRelations = relations(capaAction, ({ one }) => ({
  nonconformity: one(nonconformity, {
    fields: [capaAction.nonconformityId],
    references: [nonconformity.id],
  }),
  assignee: one(user, {
    fields: [capaAction.assignedTo],
    references: [user.id],
  }),
}));

export const competencyRelations = relations(competency, ({ one, many }) => ({
  organization: one(organization, {
    fields: [competency.organizationId],
    references: [organization.id],
  }),
  records: many(competencyRecord),
}));

export const competencyRecordRelations = relations(competencyRecord, ({ one }) => ({
  competency: one(competency, {
    fields: [competencyRecord.competencyId],
    references: [competency.id],
  }),
  user: one(user, {
    fields: [competencyRecord.userId],
    references: [user.id],
    relationName: "competencyHolder",
  }),
  assessor: one(user, {
    fields: [competencyRecord.assessedBy],
    references: [user.id],
    relationName: "competencyAssessor",
  }),
}));

export const calibrationRecordRelations = relations(calibrationRecord, ({ one }) => ({
  equipment: one(equipment, {
    fields: [calibrationRecord.equipmentId],
    references: [equipment.id],
  }),
  performer: one(user, {
    fields: [calibrationRecord.performedByUserId],
    references: [user.id],
  }),
}));

export const instrumentCheckRelations = relations(instrumentCheck, ({ one, many }) => ({
  equipment: one(equipment, {
    fields: [instrumentCheck.equipmentId],
    references: [equipment.id],
  }),
  results: many(instrumentCheckResult),
}));

export const instrumentCheckResultRelations = relations(instrumentCheckResult, ({ one }) => ({
  check: one(instrumentCheck, {
    fields: [instrumentCheckResult.checkId],
    references: [instrumentCheck.id],
  }),
  equipment: one(equipment, {
    fields: [instrumentCheckResult.equipmentId],
    references: [equipment.id],
  }),
  performer: one(user, {
    fields: [instrumentCheckResult.performedBy],
    references: [user.id],
  }),
}));

export const evidencePackRelations = relations(evidencePack, ({ one }) => ({
  organization: one(organization, {
    fields: [evidencePack.organizationId],
    references: [organization.id],
  }),
  generator: one(user, {
    fields: [evidencePack.generatedBy],
    references: [user.id],
  }),
}));

// =========================================
// Licensing
// =========================================

/**
 * The licence installed on this deployment for a given organization.
 *
 * The token itself is the source of truth — the denormalised columns beside it
 * exist so the billing page and entitlement checks do not have to verify a
 * signature on every request. They are refreshed from the token whenever it is
 * installed, and the token is re-verified on a cache miss.
 */
export const licence = pgTable(
  "licence",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    /** The signed Ed25519 token, exactly as issued. */
    token: text("token").notNull(),

    // Denormalised from the verified payload.
    tier: text("tier").notNull(),
    features: jsonb("features").$type<string[]>().default([]).notNull(),
    issuedAt: timestamp("issued_at").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    /** Invoice number, purchase order, or provider subscription id. */
    reference: text("reference"),
    note: text("note"),

    /** How this licence arrived: "manual" | "pilot" | "stripe" | "paynow". */
    source: text("source").default("manual").notNull(),

    installedBy: text("installed_by").references(() => user.id),
    installedAt: timestamp("installed_at").defaultNow().notNull(),
    revokedAt: timestamp("revoked_at"),
    revokedReason: text("revoked_reason"),
  },
  (table) => [
    index("licence_organizationId_idx").on(table.organizationId),
    index("licence_expiresAt_idx").on(table.expiresAt),
  ],
);

/**
 * Billing subscription, when payment came through a provider rather than an
 * invoice. Kept separate from `licence` because a licence outlives the
 * subscription that produced it — a customer who cancels keeps their licence
 * until it expires.
 */
export const subscription = pgTable(
  "subscription",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    provider: text("provider").notNull(), // "stripe" | "paynow"
    providerCustomerId: text("provider_customer_id"),
    providerSubscriptionId: text("provider_subscription_id").notNull(),

    tier: text("tier").notNull(),
    status: text("status").notNull(), // active | past_due | cancelled | paused
    currency: text("currency"),
    amountCents: integer("amount_cents"),
    interval: text("interval"), // month | year

    currentPeriodEnd: timestamp("current_period_end"),
    cancelAtPeriodEnd: boolean("cancel_at_period_end").default(false).notNull(),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    index("subscription_organizationId_idx").on(table.organizationId),
    unique("subscription_provider_id_unique").on(table.provider, table.providerSubscriptionId),
  ],
);

/**
 * Somebody asking to be sold something.
 *
 * Every paid plan is quotation-only, so this table is the top of the sales
 * funnel and the only durable record that a prospect ever made contact.
 *
 * It is written *before* any notification is attempted, and the notification is
 * allowed to fail without failing the request. A `mailto:` link — which this
 * replaced — depended on the visitor having a mail client configured, silently
 * did nothing on the machines that do not, and left no trace either way. A lead
 * lost to a misconfigured mail handler is indistinguishable from no interest at
 * all, which is the worst possible failure for the only revenue path there is.
 *
 * `organizationId` is set only when the request came from inside a deployment,
 * where we know which laboratory is asking. A visitor on the public pricing
 * page has no account yet, which is the ordinary case.
 */
export const quoteRequest = pgTable(
  "quote_request",
  {
    id: text("id").primaryKey(),

    /** Plan identifier as sold: free | pro | max | network. */
    plan: text("plan").notNull(),

    contactName: text("contact_name").notNull(),
    email: text("email").notNull(),
    laboratory: text("laboratory").notNull(),
    country: text("country"),
    /** Free text — sites, timelines, accreditation target, procurement notes. */
    message: text("message"),

    /** Present when the request came from a signed-in deployment. */
    organizationId: text("organization_id").references(() => organization.id, {
      onDelete: "set null",
    }),

    /** new | contacted | quoted | won | lost */
    status: text("status").default("new").notNull(),
    /** Whether the notification email actually went out. */
    notified: boolean("notified").default(false).notNull(),
    /** Internal note added while working the lead. */
    note: text("note"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    index("quoteRequest_status_idx").on(table.status),
    index("quoteRequest_createdAt_idx").on(table.createdAt),
  ],
);

/**
 * A renewal reminder that has been sent, so it is never sent twice.
 *
 * The unique constraint on (licence, milestone) is the whole mechanism. A
 * reminder sweep runs repeatedly — every thirty minutes on the same schedule as
 * compliance monitoring — and without this it would email the same laboratory
 * on every pass. Claiming the milestone with an INSERT before sending means the
 * database decides who sends, not the application, and two workers racing the
 * same sweep cannot both win.
 *
 * A row that is claimed but whose send then fails is deleted again, so the next
 * sweep retries it. Erring towards a missed reminder over a duplicated one is
 * deliberate: one is a lapsed renewal you can still chase, the other is a
 * customer being emailed every half hour.
 */
export const licenceReminder = pgTable(
  "licence_reminder",
  {
    id: text("id").primaryKey(),
    licenceId: text("licence_id")
      .notNull()
      .references(() => licence.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    /** How far out this reminder was: "T_60" | "T_30" | "T_7" | "EXPIRED". */
    milestone: text("milestone").notNull(),
    /** Who it actually reached, for answering "we were never told". */
    sentTo: jsonb("sent_to").$type<string[]>().default([]).notNull(),

    sentAt: timestamp("sent_at").defaultNow().notNull(),
  },
  (table) => [
    unique("licenceReminder_licence_milestone_unique").on(table.licenceId, table.milestone),
    index("licenceReminder_organizationId_idx").on(table.organizationId),
  ],
);

/**
 * An attempt to buy a licence through a payment provider.
 *
 * Written before the customer is sent to the provider, and looked up again when
 * the provider calls back. It exists because a webhook arrives with a payment
 * reference and nothing else — without a local record there is no trustworthy
 * way to know which organization and which tier a payment was for. Taking that
 * from the callback body instead would let anyone who can reach the endpoint
 * name their own tier.
 *
 * It also leaves a trail of abandoned and failed checkouts, which is the first
 * thing worth looking at when somebody says they tried to pay and nothing
 * happened.
 */
export const paymentOrder = pgTable(
  "payment_order",
  {
    /** Also the reference sent to the provider. */
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    provider: text("provider").notNull(), // "stripe" | "paynow"
    /** The tier this purchase grants on success. Never read from the callback. */
    tier: text("tier").notNull(),
    /** Licence term in months. */
    months: integer("months").default(12).notNull(),

    amountCents: integer("amount_cents").notNull(),
    currency: text("currency").default("USD").notNull(),

    /** pending | paid | failed | cancelled */
    status: text("status").default("pending").notNull(),

    /** Provider-side identifier: Stripe session id, or Paynow poll URL. */
    providerReference: text("provider_reference"),
    /** Paynow requires polling its status URL to confirm a payment. */
    pollUrl: text("poll_url"),

    /** The licence minted when this order was fulfilled. */
    licenceId: text("licence_id"),

    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    paidAt: timestamp("paid_at"),
    failureReason: text("failure_reason"),
  },
  (table) => [
    index("paymentOrder_organizationId_idx").on(table.organizationId),
    index("paymentOrder_status_idx").on(table.status),
  ],
);

/**
 * A published pilot code and how many times it has been taken up.
 *
 * The row is the counter. Redemption increments it in a single conditional
 * UPDATE guarded by `redemption_count < max_redemptions`, so two laboratories
 * racing for the last slot cannot both win — the check and the increment are
 * the same statement, which is the only way to get this right under
 * concurrency.
 */
export const pilotCode = pgTable(
  "pilot_code",
  {
    id: text("id").primaryKey(),
    /** Normalised (upper case, separators stripped) so lookup is exact. */
    code: text("code").notNull().unique(),
    /** Shown to people; the punctuated form of the same code. */
    displayCode: text("display_code").notNull(),

    maxRedemptions: integer("max_redemptions").notNull(),
    redemptionCount: integer("redemption_count").default(0).notNull(),

    /** Tier and term the redeemed licence carries. */
    tier: text("tier").notNull(),
    durationDays: integer("duration_days").notNull(),

    note: text("note"),
    /** Set to withdraw the code without deleting the redemption history. */
    disabledAt: timestamp("disabled_at"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("pilotCode_code_idx").on(table.code)],
);

/**
 * A single laboratory's use of a pilot code.
 *
 * `organizationId` is unique across the whole table, not just per code: one
 * pilot per laboratory. Without that, codes could be chained to extend an
 * evaluation indefinitely, and the cap would count redemptions rather than
 * laboratories.
 */
export const pilotRedemption = pgTable(
  "pilot_code_redemption",
  {
    id: text("id").primaryKey(),
    pilotCodeId: text("pilot_code_id")
      .notNull()
      .references(() => pilotCode.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** The licence this redemption minted. */
    licenceId: text("licence_id"),
    redeemedBy: text("redeemed_by").references(() => user.id),
    redeemedAt: timestamp("redeemed_at").defaultNow().notNull(),
  },
  (table) => [
    unique("pilotRedemption_organization_unique").on(table.organizationId),
    index("pilotRedemption_pilotCodeId_idx").on(table.pilotCodeId),
  ],
);

/**
 * First-run onboarding progress, per user per organization.
 *
 * Held server-side rather than in localStorage so that a user who signs in on a
 * second machine is not shown the tour again, and so completion rates are
 * measurable.
 */
export const onboardingProgress = pgTable(
  "onboarding_progress",
  {
    id: text("id").primaryKey(),
    userId: text("user_id").notNull().references(() => user.id, { onDelete: "cascade" }),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),

    /** Step keys the user has completed, e.g. ["create_project", "first_entry"]. */
    completedSteps: jsonb("completed_steps").$type<string[]>().default([]).notNull(),
    /** Set when the user finishes or explicitly dismisses the guide. */
    dismissedAt: timestamp("dismissed_at"),
    completedAt: timestamp("completed_at"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    unique("onboardingProgress_user_org_unique").on(table.userId, table.organizationId),
  ],
);

export const licenceRelations = relations(licence, ({ one }) => ({
  organization: one(organization, {
    fields: [licence.organizationId],
    references: [organization.id],
  }),
  installer: one(user, {
    fields: [licence.installedBy],
    references: [user.id],
  }),
}));

export const subscriptionRelations = relations(subscription, ({ one }) => ({
  organization: one(organization, {
    fields: [subscription.organizationId],
    references: [organization.id],
  }),
}));

export const quoteRequestRelations = relations(quoteRequest, ({ one }) => ({
  organization: one(organization, {
    fields: [quoteRequest.organizationId],
    references: [organization.id],
  }),
}));

export const licenceReminderRelations = relations(licenceReminder, ({ one }) => ({
  licence: one(licence, {
    fields: [licenceReminder.licenceId],
    references: [licence.id],
  }),
  organization: one(organization, {
    fields: [licenceReminder.organizationId],
    references: [organization.id],
  }),
}));

export const paymentOrderRelations = relations(paymentOrder, ({ one }) => ({
  organization: one(organization, {
    fields: [paymentOrder.organizationId],
    references: [organization.id],
  }),
}));

export const pilotCodeRelations = relations(pilotCode, ({ many }) => ({
  redemptions: many(pilotRedemption),
}));

export const pilotRedemptionRelations = relations(pilotRedemption, ({ one }) => ({
  pilotCode: one(pilotCode, {
    fields: [pilotRedemption.pilotCodeId],
    references: [pilotCode.id],
  }),
  organization: one(organization, {
    fields: [pilotRedemption.organizationId],
    references: [organization.id],
  }),
  redeemer: one(user, { fields: [pilotRedemption.redeemedBy], references: [user.id] }),
}));

export const onboardingProgressRelations = relations(onboardingProgress, ({ one }) => ({
  user: one(user, { fields: [onboardingProgress.userId], references: [user.id] }),
  organization: one(organization, {
    fields: [onboardingProgress.organizationId],
    references: [organization.id],
  }),
}));

// =========================================
// Staff Attendance
// =========================================

/**
 * One staff clock-in for one working day.
 *
 * `clockOutAt` null means the person is currently on the clock. Only one such
 * open row per person is meaningful, but that is enforced where the entry is
 * created — a schema-level partial unique index would need raw SQL this
 * codebase's migration flow does not otherwise use — rather than here.
 *
 * `durationMinutes` is filled in at clock-out and never recomputed afterwards,
 * so a correction to how "minutes worked" is derived later does not silently
 * rewrite every past timesheet.
 */
export const timeEntry = pgTable(
  "time_entry",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),

    clockInAt: timestamp("clock_in_at").notNull(),
    clockOutAt: timestamp("clock_out_at"),
    durationMinutes: integer("duration_minutes"),

    clockInNote: text("clock_in_note"),
    clockOutNote: text("clock_out_note"),

    /** Set when an owner/admin corrected this entry rather than the person who logged it. */
    editedBy: text("edited_by").references(() => user.id),

    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().$onUpdate(() => new Date()).notNull(),
  },
  (table) => [
    index("timeEntry_organizationId_idx").on(table.organizationId),
    index("timeEntry_userId_idx").on(table.userId),
    index("timeEntry_clockInAt_idx").on(table.clockInAt),
  ],
);

export const timeEntryRelations = relations(timeEntry, ({ one }) => ({
  organization: one(organization, {
    fields: [timeEntry.organizationId],
    references: [organization.id],
  }),
  user: one(user, {
    fields: [timeEntry.userId],
    references: [user.id],
    relationName: "timeEntry_user",
  }),
  editor: one(user, {
    fields: [timeEntry.editedBy],
    references: [user.id],
    relationName: "timeEntry_editor",
  }),
}));

/**
 * Files, when there is nowhere else to put them.
 *
 * The fallback backend behind `src/lib/storage` — see `storageBackend()`. It
 * exists because the two other backends each assume something a deployment may
 * not have: object storage assumes a configured store, and the filesystem
 * assumes a writable disk, which a serverless host does not provide. Between
 * them they leave a gap where the application runs perfectly and then refuses
 * the first file somebody tries to save, which is the worst moment to discover
 * a missing piece of infrastructure.
 *
 * Keyed by the same `storagePath` string the other two backends use and that
 * every referencing record already stores, so a file's identity does not depend
 * on where its bytes happen to live.
 *
 * Deliberately not the preferred home for bytes. A database is a poor object
 * store: the rows count against a Postgres quota that is usually smaller and
 * dearer than object storage, backups grow by the size of every attachment, and
 * large values are slower to stream than a purpose-built store. It is here so
 * that no environment fails at save time — not so that a laboratory should run
 * this way on purpose.
 */
export const storedObject = pgTable("stored_object", {
  /** The file's identity, shared across all three backends. */
  storagePath: text("storage_path").primaryKey(),
  bytes: bytea("bytes").notNull(),
  contentType: text("content_type").notNull(),
  /** Denormalised so a size listing never has to read the bytes themselves. */
  size: integer("size").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export type StoredObject = typeof storedObject.$inferSelect;

export type Licence = typeof licence.$inferSelect;
export type Subscription = typeof subscription.$inferSelect;
export type LicenceReminder = typeof licenceReminder.$inferSelect;
export type QuoteRequest = typeof quoteRequest.$inferSelect;
export type PaymentOrder = typeof paymentOrder.$inferSelect;
export type PilotCode = typeof pilotCode.$inferSelect;
export type PilotRedemption = typeof pilotRedemption.$inferSelect;
export type OnboardingProgress = typeof onboardingProgress.$inferSelect;

// Convenience type exports for the accreditation layer.
export type ElectronicSignature = typeof electronicSignature.$inferSelect;
export type Nonconformity = typeof nonconformity.$inferSelect;
export type CapaAction = typeof capaAction.$inferSelect;
export type Competency = typeof competency.$inferSelect;
export type CompetencyRecord = typeof competencyRecord.$inferSelect;
export type CalibrationRecord = typeof calibrationRecord.$inferSelect;
export type InstrumentCheck = typeof instrumentCheck.$inferSelect;
export type InstrumentCheckResult = typeof instrumentCheckResult.$inferSelect;
export type EvidencePack = typeof evidencePack.$inferSelect;

// =========================================
// Dynamic LIMS configuration
//
// Everything in this section exists so that a laboratory can describe its own
// practice without a developer. Three things are configurable:
//
//   1. the fields it collects           — `labFieldDefinition`
//   2. the shape of its sample IDs      — `labIdTemplate` / `labIdCounter`
//   3. its sample types and their tests — `labSampleType` → `labTestGroup`
//                                         → `labTest` (→ sub-tests)
//
// A clinical sample's test entry page is *assembled* from (3) at request time.
// Nothing about blood, urine or CSF is written down in code: add a test under
// "Blood" in the admin tree and it appears on every blood worksheet
// immediately, because the worksheet is a projection of the tree rather than a
// page that happens to agree with it.
// =========================================

/**
 * The data types a lab-defined field may take.
 *
 * Deliberately finer-grained than `StageFieldDefinition.type`: a lab that asks
 * for "age in years" and a lab that asks for "haemoglobin to 1 d.p." both said
 * "number", and treating them the same is how a cell count ends up with three
 * decimal places on a printed report. INTEGER and DECIMAL are therefore
 * separate types, and so are single-line and multi-line text, because the
 * input a clinician needs for a name is not the one they need for a history.
 */
export const labFieldTypeEnum = pgEnum("lab_field_type", [
  "TEXT",
  "TEXTAREA",
  "INTEGER",
  "DECIMAL",
  "SELECT",
  "MULTISELECT",
  "DATE",
  "DATETIME",
  "CHECKBOX",
  /** Filled by the system from a rule — a lab number, today's date. */
  "AUTO",
]);

/** Which form a lab-defined field belongs to. */
export const labFieldScopeEnum = pgEnum("lab_field_scope", [
  /** The person. Asked once, reused on every later visit. */
  "PATIENT",
  /** This attendance. Asked once per visit, however many samples it yields. */
  "VISIT",
  /** The specimen. Asked per sample, and may be narrowed to one sample type. */
  "SAMPLE",
]);

/** How often an accession counter returns to 1. */
export const accessionResetEnum = pgEnum("accession_reset", [
  "DAILY",
  "MONTHLY",
  "YEARLY",
  "NEVER",
]);

/**
 * What a result was judged to be against its reference range.
 *
 * `NOT_EVALUATED` is not a failure state: it is the honest answer for a result
 * with no applicable range (a qualitative culture with no abnormal options
 * marked, a free-text comment) and is why the absence of a flag can be trusted
 * to mean "nothing to say" rather than "nobody checked".
 */
export const resultFlagEnum = pgEnum("result_flag", [
  "NORMAL",
  "LOW",
  "HIGH",
  "CRITICAL_LOW",
  "CRITICAL_HIGH",
  /** Out of range for a qualitative result — an organism grew, a screen is positive. */
  "ABNORMAL",
  "NOT_EVALUATED",
]);

export const patientSexEnum = pgEnum("patient_sex", ["MALE", "FEMALE", "UNKNOWN"]);

/**
 * The validation and presentation rules for one lab-defined field. Which keys
 * are meaningful depends on the field's type — see `LAB_FIELD_TYPES` in
 * `src/lib/lab/field-types.ts`, which is the single description of that.
 */
export type LabFieldConfig = {
  /** TEXT, TEXTAREA — maximum characters. */
  maxLength?: number;
  /** INTEGER, DECIMAL — inclusive bounds. */
  min?: number;
  max?: number;
  /** DECIMAL — digits after the point, so a report never invents precision. */
  precision?: number;
  /** SELECT, MULTISELECT — the choices, in the order the admin arranged them. */
  options?: string[];
  /** DATE, DATETIME — refuse dates on the wrong side of today. */
  dateRange?: "any" | "past" | "future";
  /** AUTO — what the system fills in. */
  autoRule?: "LAB_ID" | "TODAY" | "NOW" | "USER";
  /** Shown under the input. The admin's note to whoever fills the form. */
  helpText?: string;
  placeholder?: string;
};

/**
 * One reference range, and the population it applies to.
 *
 * Ranges are stratified rather than single because a haemoglobin of 11.5 g/dL
 * is normal in a four-year-old and low in an adult man — one number per test
 * would flag the child and miss the man. Age is held in days, not years,
 * because the neonatal bands a clinical laboratory actually uses ("0–28 days")
 * cannot be expressed in years at all.
 *
 * `critical*` are the panic values: outside them a result is not merely
 * abnormal, somebody must be told now.
 */
export type TestReferenceRange = {
  id: string;
  /** Who it applies to. ANY is the fallback used when nothing narrower matches. */
  sex: "ANY" | "MALE" | "FEMALE";
  /** Inclusive age band in days. Omit either end for open-ended. */
  ageMinDays?: number;
  ageMaxDays?: number;
  low?: number;
  high?: number;
  criticalLow?: number;
  criticalHigh?: number;
  /** Free text shown beside the range on screen and on the report. */
  note?: string;
};

/**
 * A field the laboratory decided to collect.
 *
 * This is the table that answers "Archon only supports text and numbers". A
 * row here is a question on a form: its type decides the control that renders,
 * its `config` decides what counts as a valid answer, and its `position`
 * decides where it sits. The values land in a jsonb bag on the record the
 * field's scope names (`patient.fields`, `patientVisit.fields`,
 * `sample.metadata`), keyed by this row's id — so renaming a field's label
 * never orphans the data already collected under it.
 *
 * Deactivation rather than deletion is the norm, and the reason is historical
 * data: a field that was asked for two years ago is part of the record of what
 * was asked. `active = false` removes it from new forms and keeps it readable
 * on the records that carry it.
 */
export const labFieldDefinition = pgTable(
  "lab_field_definition",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    scope: labFieldScopeEnum("scope").notNull(),
    /**
     * For SAMPLE-scoped fields: narrow this field to one sample type. Null
     * means it is asked for every sample whatever its type — "collected by",
     * "transport condition".
     */
    sampleTypeId: text("sample_type_id").references(() => labSampleType.id, {
      onDelete: "cascade",
    }),
    label: text("label").notNull(),
    fieldType: labFieldTypeEnum("field_type").notNull(),
    config: jsonb("config").$type<LabFieldConfig>().default({}).notNull(),
    required: boolean("required").default(false).notNull(),
    position: integer("position").default(0).notNull(),
    active: boolean("active").default(true).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("labFieldDefinition_org_scope_idx").on(table.organizationId, table.scope),
    index("labFieldDefinition_sampleTypeId_idx").on(table.sampleTypeId),
  ],
);

/**
 * The shape of this laboratory's sample IDs.
 *
 * Held as a token string (`{LabName}_{SampleType}_{Date}_{Accession}`) rather
 * than as a set of booleans so that separators and order are the admin's to
 * choose: `AUCL_BLD_20261014_00042`, `URN-20261014-00042` and
 * `PATH2026/00042` are all the same feature.
 *
 * Several rows may exist; exactly one is `active`. Replacing the active
 * template is therefore not an edit to history — every ID already issued keeps
 * the template it was issued under, which is what makes an old lab number
 * still mean what the day book says it means.
 */
export const labIdTemplate = pgTable(
  "lab_id_template",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** The token string. See `LAB_ID_TOKENS` in `src/lib/lab/lab-id.ts`. */
    pattern: text("pattern").notNull(),
    /** Resolves `{LabName}` — the lab's short form, e.g. "AUCL". */
    labShortName: text("lab_short_name"),
    /** Resolves `{Custom}` — a fixed prefix the admin typed, e.g. "PATH". */
    customText: text("custom_text"),
    dateFormat: text("date_format").default("YYYYMMDD").notNull(),
    accessionDigits: integer("accession_digits").default(5).notNull(),
    accessionReset: accessionResetEnum("accession_reset").default("YEARLY").notNull(),
    active: boolean("active").default(false).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("labIdTemplate_organizationId_idx").on(table.organizationId)],
);

/**
 * The accession counters. One row per template per reset period.
 *
 * Uniqueness of a generated ID rests entirely on this table, so allocation is
 * a single atomic `INSERT … ON CONFLICT DO UPDATE … RETURNING` — see
 * `allocateAccession`. Reading a maximum and adding one, which is how the
 * research-sample ID generator works, would hand the same number to two
 * receptionists registering at the same moment; in a clinical laboratory that
 * is two patients sharing a lab number.
 */
export const labIdCounter = pgTable(
  "lab_id_counter",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** `<templateId>:<period>` — the period being "" when reset is NEVER. */
    scopeKey: text("scope_key").notNull(),
    value: integer("value").default(0).notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    unique("labIdCounter_org_scope_unique").on(table.organizationId, table.scopeKey),
  ],
);

/**
 * A kind of specimen the laboratory accepts — Blood, Urine, CSF.
 *
 * Level 1 of the admin's decision tree, and the hinge of the whole routing
 * story: the sample type a receptionist picks decides which tests appear, which
 * extra intake fields are asked, which abbreviation goes into the lab ID, and
 * which stage workflow the specimen runs through.
 */
export const labSampleType = pgTable(
  "lab_sample_type",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** Resolves `{SampleType}` in a lab ID — BLD, URN, CSF. */
    abbreviation: text("abbreviation").notNull(),
    description: text("description"),
    /**
     * The stage workflow its samples run through. Null means "whatever this
     * laboratory's default clinical workflow is" — resolved at registration so
     * a lab that has not thought about stages yet is not blocked from
     * registering specimens.
     */
    workflowId: text("workflow_id").references(() => workflow.id, { onDelete: "set null" }),
    position: integer("position").default(0).notNull(),
    /**
     * Deactivation hides the type from new registrations and leaves every
     * sample already taken under it fully workable — including unresulted ones,
     * which must still be finishable or the laboratory would owe a result it
     * could not enter.
     */
    active: boolean("active").default(true).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("labSampleType_organizationId_idx").on(table.organizationId),
    unique("labSampleType_org_name_unique").on(table.organizationId, table.name),
    unique("labSampleType_org_abbrev_unique").on(table.organizationId, table.abbreviation),
  ],
);

/**
 * Level 2 of the tree: a named group of tests under one sample type —
 * Haematology, Chemistry, Culture — or a reportable panel such as Full Blood
 * Count.
 *
 * A group is presentational on the worksheet (a heading with its tests under
 * it) and meaningful on the request form when `isPanel` is set: ticking "FBC"
 * selects every test inside it at once, which is how a request actually
 * arrives from a ward.
 */
export const labTestGroup = pgTable(
  "lab_test_group",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    sampleTypeId: text("sample_type_id")
      .notNull()
      .references(() => labSampleType.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    /** True when this group may be requested as a unit. */
    isPanel: boolean("is_panel").default(false).notNull(),
    position: integer("position").default(0).notNull(),
    active: boolean("active").default(true).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("labTestGroup_sampleTypeId_idx").on(table.sampleTypeId),
    index("labTestGroup_organizationId_idx").on(table.organizationId),
  ],
);

/**
 * Level 3 of the tree: one thing that gets measured, and everything needed to
 * measure, judge and print it.
 *
 * `parentTestId` gives the fourth level the spec left open: a sensitivity panel
 * hangs under its culture, so "Ceftriaxone" is recorded as a child of
 * "Culture" rather than as a sibling of it that happens to be named nearby.
 * Children are only asked for once their parent has a result, because a
 * sensitivity with no organism is a form nobody can fill in.
 *
 * `formula` makes a test calculated instead of entered — eGFR from creatinine,
 * age and sex. See `src/lib/lab/calculated.ts` for what a formula may contain.
 */
export const labTest = pgTable(
  "lab_test",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    sampleTypeId: text("sample_type_id")
      .notNull()
      .references(() => labSampleType.id, { onDelete: "cascade" }),
    groupId: text("group_id").references(() => labTestGroup.id, { onDelete: "set null" }),
    /** Set when this test is a sub-test — a sensitivity under its culture. */
    parentTestId: text("parent_test_id"),
    name: text("name").notNull(),
    /**
     * A short stable handle used by formulas and by result lookups, e.g.
     * `creatinine`. Generated from the name, editable, unique per sample type.
     */
    code: text("code").notNull(),
    /** Which of the lab field types the result is entered as. */
    resultType: labFieldTypeEnum("result_type").default("DECIMAL").notNull(),
    /** g/dL, x10^9/L, mmol/L. Set by the admin only; never at data entry. */
    unit: text("unit"),
    /** DECIMAL results — digits after the point on screen and on the report. */
    precision: integer("precision"),
    /** SELECT / MULTISELECT results — the expected values, e.g. culture growth. */
    options: jsonb("options").$type<string[]>().default([]).notNull(),
    /**
     * Which of those options are abnormal. Empty means a qualitative result is
     * never flagged, which is the correct default: "Escherichia coli" is only
     * abnormal because this laboratory says so, not because Archon guessed.
     */
    abnormalOptions: jsonb("abnormal_options").$type<string[]>().default([]).notNull(),
    /** Stratified ranges — see `TestReferenceRange`. */
    referenceRanges: jsonb("reference_ranges")
      .$type<TestReferenceRange[]>()
      .default([])
      .notNull(),
    /**
     * Routine tests appear on every worksheet for the type. Selectable ones
     * appear only when the request ticked them.
     */
    isRoutine: boolean("is_routine").default(true).notNull(),
    /**
     * ALCOA+ "Attributable" (instrument half): when true, a result against
     * this test is expected to carry the instrument that produced it —
     * `sampleResult.instrumentId` and its snapshot. Off by default, like
     * `allowReject` on a workflow stage — most tests are not an
     * instrument-specific measurement (e.g. a culture read by eye).
     */
    requiresInstrument: boolean("requires_instrument").default(false).notNull(),
    /** An expression over sibling test codes. Non-null makes the test derived. */
    formula: text("formula"),
    position: integer("position").default(0).notNull(),
    active: boolean("active").default(true).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("labTest_sampleTypeId_idx").on(table.sampleTypeId),
    index("labTest_groupId_idx").on(table.groupId),
    index("labTest_parentTestId_idx").on(table.parentTestId),
    index("labTest_organizationId_idx").on(table.organizationId),
    unique("labTest_sampleType_code_unique").on(table.sampleTypeId, table.code),
  ],
);

/**
 * A person the laboratory has records for.
 *
 * Created once and found again — by hospital number or by name — rather than
 * re-entered, because a patient entered twice is a patient whose two results
 * cannot be compared. `sex` and `dateOfBirth` are first-class columns rather
 * than lab-defined fields precisely because reference-range selection depends
 * on them: a stratified range cannot be chosen from data the system is not
 * sure it has.
 */
export const patient = pgTable(
  "patient",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    /** The hospital's own identifier. Unique where given; walk-ins may have none. */
    hospitalNumber: text("hospital_number"),
    fullName: text("full_name").notNull(),
    sex: patientSexEnum("sex").default("UNKNOWN").notNull(),
    dateOfBirth: date("date_of_birth"),
    phone: text("phone"),
    email: text("email"),
    address: text("address"),
    /** Values for PATIENT-scoped `labFieldDefinition` rows, keyed by field id. */
    fields: jsonb("fields").$type<Record<string, unknown>>().default({}).notNull(),
    active: boolean("active").default(true).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("patient_organizationId_idx").on(table.organizationId),
    index("patient_name_idx").on(table.organizationId, table.fullName),
    uniqueIndex("patient_org_hospitalNumber_idx").on(
      table.organizationId,
      table.hospitalNumber,
    ),
  ],
);

/**
 * One attendance, and the thing that holds a set of samples together.
 *
 * A patient who presents with a UTI and suspected sepsis yields a urine and a
 * blood sample from one registration: same clinician, same clinical notes, same
 * moment, two specimens with two lab numbers and two entirely different
 * worksheets. The visit is what records that they were one event.
 */
export const patientVisit = pgTable(
  "patient_visit",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    patientId: text("patient_id")
      .notNull()
      .references(() => patient.id, { onDelete: "cascade" }),
    visitDate: timestamp("visit_date").defaultNow().notNull(),
    referringClinician: text("referring_clinician"),
    ward: text("ward"),
    clinicalNotes: text("clinical_notes"),
    /** Values for VISIT-scoped `labFieldDefinition` rows, keyed by field id. */
    fields: jsonb("fields").$type<Record<string, unknown>>().default({}).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("patientVisit_patientId_idx").on(table.patientId),
    index("patientVisit_organizationId_idx").on(table.organizationId),
  ],
);

/**
 * One test's result on one sample.
 *
 * The test's name, unit and the range actually applied are copied onto the row
 * rather than read back through `testId`. This is the load-bearing decision in
 * the table: a laboratory that retunes a reference range next year must not
 * thereby change what last year's reports said, and a reissued report has to
 * reproduce the original word for word. The live definition is for entering
 * new results; the snapshot is what was reported.
 */
export const sampleResult = pgTable(
  "sample_result",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    sampleId: text("sample_id")
      .notNull()
      .references(() => sample.id, { onDelete: "cascade" }),
    /** Null only if the definition was hard-deleted; the snapshot below stands. */
    testId: text("test_id").references(() => labTest.id, { onDelete: "set null" }),

    // Snapshot of the definition as it stood when the result was recorded.
    testCode: text("test_code").notNull(),
    testName: text("test_name").notNull(),
    groupName: text("group_name"),
    unit: text("unit"),
    resultType: labFieldTypeEnum("result_type").notNull(),

    valueNumeric: real("value_numeric"),
    valueText: text("value_text"),
    valueOptions: jsonb("value_options").$type<string[]>().default([]).notNull(),

    flag: resultFlagEnum("flag").default("NOT_EVALUATED").notNull(),
    /** The range that was applied, and how it was described on the report. */
    rangeLow: real("range_low"),
    rangeHigh: real("range_high"),
    rangeCriticalLow: real("range_critical_low"),
    rangeCriticalHigh: real("range_critical_high"),
    rangeLabel: text("range_label"),

    /** True when the value was computed from a formula rather than entered. */
    calculated: boolean("calculated").default(false).notNull(),
    comment: text("comment"),

    enteredBy: text("entered_by").references(() => user.id),
    enteredAt: timestamp("entered_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),

    /**
     * ALCOA+ "Attributable" (instrument half) — see `labTest.requiresInstrument`.
     * Set at time of use and never edited afterward: the whole point is that
     * this is what the instrument's status actually was the moment the
     * measurement was taken, not whatever it is now. `instrumentId` is kept
     * for the live link; the four snapshot columns are what actually get read
     * back, since the equipment register's current name/serial/status may
     * have moved on since.
     */
    instrumentId: text("instrument_id").references(() => equipment.id, { onDelete: "set null" }),
    instrumentName: text("instrument_name"),
    instrumentSerialNumber: text("instrument_serial_number"),
    /** True if, at the moment of use, the instrument's calibration was overdue. */
    instrumentCalibrationOverdue: boolean("instrument_calibration_overdue"),
    /** True if, at the moment of use, the instrument's daily check was overdue. */
    instrumentCheckOverdue: boolean("instrument_check_overdue"),
  },
  (table) => [
    index("sampleResult_sampleId_idx").on(table.sampleId),
    index("sampleResult_testId_idx").on(table.testId),
    index("sampleResult_org_flag_idx").on(table.organizationId, table.flag),
    index("sampleResult_instrumentId_idx").on(table.instrumentId),
    unique("sampleResult_sample_test_unique").on(table.sampleId, table.testCode),
  ],
);

export const labFieldDefinitionRelations = relations(labFieldDefinition, ({ one }) => ({
  organization: one(organization, {
    fields: [labFieldDefinition.organizationId],
    references: [organization.id],
  }),
  sampleType: one(labSampleType, {
    fields: [labFieldDefinition.sampleTypeId],
    references: [labSampleType.id],
  }),
}));

export const labIdTemplateRelations = relations(labIdTemplate, ({ one }) => ({
  organization: one(organization, {
    fields: [labIdTemplate.organizationId],
    references: [organization.id],
  }),
}));

export const labSampleTypeRelations = relations(labSampleType, ({ one, many }) => ({
  organization: one(organization, {
    fields: [labSampleType.organizationId],
    references: [organization.id],
  }),
  workflow: one(workflow, {
    fields: [labSampleType.workflowId],
    references: [workflow.id],
  }),
  groups: many(labTestGroup),
  tests: many(labTest),
  fields: many(labFieldDefinition),
}));

export const labTestGroupRelations = relations(labTestGroup, ({ one, many }) => ({
  sampleType: one(labSampleType, {
    fields: [labTestGroup.sampleTypeId],
    references: [labSampleType.id],
  }),
  tests: many(labTest),
}));

export const labTestRelations = relations(labTest, ({ one, many }) => ({
  sampleType: one(labSampleType, {
    fields: [labTest.sampleTypeId],
    references: [labSampleType.id],
  }),
  group: one(labTestGroup, {
    fields: [labTest.groupId],
    references: [labTestGroup.id],
  }),
  results: many(sampleResult),
}));

export const patientRelations = relations(patient, ({ one, many }) => ({
  organization: one(organization, {
    fields: [patient.organizationId],
    references: [organization.id],
  }),
  creator: one(user, {
    fields: [patient.createdBy],
    references: [user.id],
  }),
  visits: many(patientVisit),
}));

export const patientVisitRelations = relations(patientVisit, ({ one, many }) => ({
  patient: one(patient, {
    fields: [patientVisit.patientId],
    references: [patient.id],
  }),
  creator: one(user, {
    fields: [patientVisit.createdBy],
    references: [user.id],
  }),
  samples: many(sample),
}));

export const sampleResultRelations = relations(sampleResult, ({ one }) => ({
  sample: one(sample, {
    fields: [sampleResult.sampleId],
    references: [sample.id],
  }),
  test: one(labTest, {
    fields: [sampleResult.testId],
    references: [labTest.id],
  }),
  enterer: one(user, {
    fields: [sampleResult.enteredBy],
    references: [user.id],
  }),
}));

/**
 * A verifier's "send it back" on a sample report: one named person noticed a
 * problem and is asking the person who entered the data to fix it, rather
 * than fixing it themselves. See `requestResultCorrectionAction`.
 *
 * `testCode`/`testName` are null for a note about the report as a whole
 * rather than one analyte — the snapshot pattern every other result-adjacent
 * table here uses, so the request still reads correctly if the test
 * definition is later renamed or removed.
 */
export const sampleCorrectionStatusEnum = pgEnum("sample_correction_status", [
  "PENDING",
  "RESOLVED",
  "CANCELLED",
]);

export const sampleCorrectionRequest = pgTable(
  "sample_correction_request",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    sampleId: text("sample_id")
      .notNull()
      .references(() => sample.id, { onDelete: "cascade" }),
    testCode: text("test_code"),
    testName: text("test_name"),
    note: text("note").notNull(),
    status: sampleCorrectionStatusEnum("status").default("PENDING").notNull(),
    requestedBy: text("requested_by").notNull().references(() => user.id),
    requestedAt: timestamp("requested_at").defaultNow().notNull(),
    resolvedBy: text("resolved_by").references(() => user.id),
    resolvedAt: timestamp("resolved_at"),
  },
  (table) => [
    index("sampleCorrectionRequest_sampleId_idx").on(table.sampleId),
    index("sampleCorrectionRequest_organizationId_idx").on(table.organizationId),
  ],
);

/**
 * A released report pulled back after the fact — see `retractSampleReportAction`.
 *
 * Never an update to or a deletion of the report, the signature, or the
 * underlying results: those all stay exactly as they were, permanently
 * inspectable. This row is the only new fact — "this was retracted, by
 * whom, when, and why" — layered on top.
 */
export const sampleReportRetraction = pgTable(
  "sample_report_retraction",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    sampleId: text("sample_id")
      .notNull()
      .references(() => sample.id, { onDelete: "cascade" }),
    /** The signature this retraction pulled back, for traceability. */
    retractedSignatureId: text("retracted_signature_id").references(() => electronicSignature.id, {
      onDelete: "set null",
    }),
    reason: text("reason").notNull(),
    retractedBy: text("retracted_by").notNull().references(() => user.id),
    retractedAt: timestamp("retracted_at").defaultNow().notNull(),
    noticeSentAt: timestamp("notice_sent_at"),
    noticeSentTo: text("notice_sent_to"),
  },
  (table) => [
    index("sampleReportRetraction_sampleId_idx").on(table.sampleId),
    index("sampleReportRetraction_organizationId_idx").on(table.organizationId),
  ],
);

export const sampleCorrectionRequestRelations = relations(sampleCorrectionRequest, ({ one }) => ({
  sample: one(sample, {
    fields: [sampleCorrectionRequest.sampleId],
    references: [sample.id],
  }),
  requester: one(user, {
    fields: [sampleCorrectionRequest.requestedBy],
    references: [user.id],
  }),
  resolver: one(user, {
    fields: [sampleCorrectionRequest.resolvedBy],
    references: [user.id],
  }),
}));

export const sampleReportRetractionRelations = relations(sampleReportRetraction, ({ one }) => ({
  sample: one(sample, {
    fields: [sampleReportRetraction.sampleId],
    references: [sample.id],
  }),
  retractor: one(user, {
    fields: [sampleReportRetraction.retractedBy],
    references: [user.id],
  }),
}));

export type LabFieldDefinition = typeof labFieldDefinition.$inferSelect;
export type LabIdTemplate = typeof labIdTemplate.$inferSelect;
export type LabIdCounter = typeof labIdCounter.$inferSelect;
export type LabSampleType = typeof labSampleType.$inferSelect;
export type LabTestGroup = typeof labTestGroup.$inferSelect;
export type LabTest = typeof labTest.$inferSelect;
export type Patient = typeof patient.$inferSelect;
export type PatientVisit = typeof patientVisit.$inferSelect;
export type SampleResult = typeof sampleResult.$inferSelect;
export type SampleCorrectionRequest = typeof sampleCorrectionRequest.$inferSelect;
export type SampleReportRetraction = typeof sampleReportRetraction.$inferSelect;
export type LabFieldType = (typeof labFieldTypeEnum.enumValues)[number];
export type LabFieldScope = (typeof labFieldScopeEnum.enumValues)[number];
export type ResultFlag = (typeof resultFlagEnum.enumValues)[number];
export type AccessionReset = (typeof accessionResetEnum.enumValues)[number];
export type PatientSex = (typeof patientSexEnum.enumValues)[number];
export type SampleCorrectionStatus = (typeof sampleCorrectionStatusEnum.enumValues)[number];

// ──────────────────────────────────────────────────────────────────────────────
// Internal quality control — ISO 15189 §7.3.7.2.
//
// Control material run alongside patient samples, evaluated by Westgard
// multirule (src/lib/lab/westgard.ts) against limits set for one analyte
// (a `labTest`), instrument and lot. Limits are versioned rather than
// edited — a laboratory that retunes its mean/SD must not change what an
// already-evaluated run was judged against.
// ──────────────────────────────────────────────────────────────────────────────

export const controlMaterial = pgTable(
  "control_material",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    manufacturer: text("manufacturer"),
    lot: text("lot").notNull(),
    expiry: timestamp("expiry"),
    /** Free text — "Level 1 (low)", "Normal", whatever the insert calls it. */
    level: text("level").notNull(),
    active: boolean("active").default(true).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("controlMaterial_organizationId_idx").on(table.organizationId),
    index("controlMaterial_lot_idx").on(table.organizationId, table.lot),
  ],
);

export const iqcLimitSourceEnum = pgEnum("iqc_limit_source", ["MANUFACTURER_INSERT", "IN_LAB"]);

/**
 * One version of the target mean/SD for one analyte, instrument, level and
 * lot. Never updated in place: changing a limit inserts a new row with
 * `version` incremented and the previous row's `supersededAt` set, so a run
 * evaluated last month is still evaluated against the limit that was in
 * force then if it is ever re-examined.
 */
export const iqcAnalyteLimit = pgTable(
  "iqc_analyte_limit",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    testId: text("test_id")
      .notNull()
      .references(() => labTest.id, { onDelete: "cascade" }),
    instrumentId: text("instrument_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "cascade" }),
    controlMaterialId: text("control_material_id")
      .notNull()
      .references(() => controlMaterial.id, { onDelete: "cascade" }),
    level: text("level").notNull(),
    lot: text("lot").notNull(),

    /** Exact decimal strings — see src/lib/lab/decimal.ts. Never `real`/`float`. */
    mean: numeric("mean", { precision: 18, scale: 6 }).notNull(),
    sd: numeric("sd", { precision: 18, scale: 6 }).notNull(),

    source: iqcLimitSourceEnum("source").notNull(),
    effectiveDate: timestamp("effective_date").notNull(),
    version: integer("version").default(1).notNull(),
    supersededAt: timestamp("superseded_at"),

    /** How often a run against this analyte/level is expected. Null = not scheduled. */
    expectedFrequency: instrumentCheckFrequencyEnum("expected_frequency"),

    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("iqcAnalyteLimit_organizationId_idx").on(table.organizationId),
    index("iqcAnalyteLimit_test_instrument_idx").on(table.testId, table.instrumentId),
    index("iqcAnalyteLimit_current_idx").on(table.testId, table.instrumentId, table.level, table.lot, table.supersededAt),
  ],
);

export const iqcRun = pgTable(
  "iqc_run",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    testId: text("test_id")
      .notNull()
      .references(() => labTest.id, { onDelete: "cascade" }),
    instrumentId: text("instrument_id")
      .notNull()
      .references(() => equipment.id, { onDelete: "cascade" }),
    controlMaterialId: text("control_material_id")
      .notNull()
      .references(() => controlMaterial.id, { onDelete: "cascade" }),
    limitId: text("limit_id")
      .notNull()
      .references(() => iqcAnalyteLimit.id, { onDelete: "restrict" }),
    level: text("level").notNull(),
    lot: text("lot").notNull(),
    /** Groups points measured together — the same run of controls. */
    runGroupId: text("run_group_id").notNull(),

    /** Exact decimal string — the control's measured value. */
    value: numeric("value", { precision: 18, scale: 6 }).notNull(),
    performedAt: timestamp("performed_at").defaultNow().notNull(),
    operatorId: text("operator_id").references(() => user.id),

    /** Set once Westgard evaluation runs — never recomputed retroactively. */
    severity: text("severity"), // "none" | "warning" | "reject"
    violations: jsonb("violations").$type<{ rule: string; severity: string; pointIds: string[] }[]>().default([]),

    nonconformityId: text("nonconformity_id").references(() => nonconformity.id, { onDelete: "set null" }),

    // Exclusion — the amend pattern, same shape as a signature invalidation.
    // The original value is never removed; excluding only records that this
    // point should not count toward trend/adherence, and why.
    excludedAt: timestamp("excluded_at"),
    excludedBy: text("excluded_by").references(() => user.id),
    exclusionReason: text("exclusion_reason"),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("iqcRun_organizationId_idx").on(table.organizationId),
    index("iqcRun_test_instrument_idx").on(table.testId, table.instrumentId),
    index("iqcRun_runGroupId_idx").on(table.runGroupId),
    index("iqcRun_performedAt_idx").on(table.performedAt),
  ],
);

export type ControlMaterial = typeof controlMaterial.$inferSelect;
export type IqcAnalyteLimit = typeof iqcAnalyteLimit.$inferSelect;
export type IqcRun = typeof iqcRun.$inferSelect;

// ──────────────────────────────────────────────────────────────────────────────
// External quality assessment / proficiency testing — ISO 15189 §7.3.7.3.
//
// A scheme is the enrolment (one provider's programme); a round is one
// distribution/cycle under it, with one `eqaResult` row per analyte the
// round covers, each independently acceptable or not against the
// provider's own judgement (never recomputed by Archon).
// ──────────────────────────────────────────────────────────────────────────────

export const eqaScheme = pgTable(
  "eqa_scheme",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    programme: text("programme").notNull(),
    /** Which analytes (labTest) this scheme covers. */
    testIds: jsonb("test_ids").$type<string[]>().default([]).notNull(),
    enrolmentStart: timestamp("enrolment_start"),
    enrolmentEnd: timestamp("enrolment_end"),
    cycleFrequency: instrumentCheckFrequencyEnum("cycle_frequency"),
    active: boolean("active").default(true).notNull(),
    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("eqaScheme_organizationId_idx").on(table.organizationId)],
);

export const eqaRound = pgTable(
  "eqa_round",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    schemeId: text("scheme_id")
      .notNull()
      .references(() => eqaScheme.id, { onDelete: "cascade" }),
    /** The provider's own round label, e.g. "2026-C2". */
    roundIdentifier: text("round_identifier").notNull(),
    sampleReceivedDate: timestamp("sample_received_date"),
    resultDueDate: timestamp("result_due_date"),
    submittedDate: timestamp("submitted_date"),
    evaluationReceivedDate: timestamp("evaluation_received_date"),

    // Provider's performance report — src/lib/storage, same as any other attachment.
    reportStoragePath: text("report_storage_path"),
    reportFilename: text("report_filename"),
    reportOriginalName: text("report_original_name"),
    reportMimeType: text("report_mime_type"),
    reportSize: integer("report_size"),
    reportUploadedBy: text("report_uploaded_by").references(() => user.id),

    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("eqaRound_organizationId_idx").on(table.organizationId),
    index("eqaRound_schemeId_idx").on(table.schemeId),
    unique("eqaRound_scheme_identifier_unique").on(table.schemeId, table.roundIdentifier),
  ],
);

export const eqaResult = pgTable(
  "eqa_result",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    roundId: text("round_id")
      .notNull()
      .references(() => eqaRound.id, { onDelete: "cascade" }),
    testId: text("test_id")
      .notNull()
      .references(() => labTest.id, { onDelete: "cascade" }),

    /** Exact decimal string — the laboratory's submitted value. */
    value: numeric("value", { precision: 18, scale: 6 }),
    /** The provider's own reported performance — a z-score or equivalent score, as they state it. */
    score: numeric("score", { precision: 18, scale: 6 }),
    /** Null until the provider's evaluation is entered; never inferred by Archon. */
    acceptable: boolean("acceptable"),

    nonconformityId: text("nonconformity_id").references(() => nonconformity.id, { onDelete: "set null" }),

    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("eqaResult_organizationId_idx").on(table.organizationId),
    index("eqaResult_roundId_idx").on(table.roundId),
    index("eqaResult_testId_idx").on(table.testId),
    unique("eqaResult_round_test_unique").on(table.roundId, table.testId),
  ],
);

export type EqaScheme = typeof eqaScheme.$inferSelect;
export type EqaRound = typeof eqaRound.$inferSelect;
export type EqaResult = typeof eqaResult.$inferSelect;

// ──────────────────────────────────────────────────────────────────────────────
// Management review — ISO 15189 §8.9.
//
// A snapshot of Archon's own data is taken at creation and never
// recomputed: the record is of what the laboratory's situation was on the
// day of the review, not a live query that would quietly change what a
// signed set of minutes was actually reviewing. Minutes are finalised with
// the same content-bound electronic signature every other signed record in
// this system uses; once signed, they are never edited — an amendment
// invalidates the signature and needs a fresh one.
// ──────────────────────────────────────────────────────────────────────────────

export type ManagementReviewAgendaInput = {
  item: string;
  checked: boolean;
  notes?: string;
};

/** Captured once, at creation, from Archon's own live data. Never recomputed. */
export type ManagementReviewSnapshot = {
  nonconformityOpenCount: number;
  nonconformityOverdueCount: number;
  iqcRejectedRunCount: number;
  iqcRejectedRunsWithoutActionCount: number;
  eqaUnacceptableCount: number;
  eqaOverdueRoundCount: number;
  competencyExpiredCount: number;
  equipmentOverdueCount: number;
  auditChainValid: boolean;
  evidencedOverallScore: number;
  /** Carried from the previous review, if one exists, for the "prior actions closed" check. */
  previousReviewId?: string;
};

export const managementReview = pgTable(
  "management_review",
  {
    id: text("id").primaryKey(),
    organizationId: text("organization_id")
      .notNull()
      .references(() => organization.id, { onDelete: "cascade" }),
    reviewDate: timestamp("review_date").notNull(),
    chairUserId: text("chair_user_id")
      .notNull()
      .references(() => user.id),
    /** Users who attended, plus anyone not in the system, by name. */
    attendeeUserIds: jsonb("attendee_user_ids").$type<string[]>().default([]).notNull(),
    attendeeFreeText: text("attendee_free_text"),
    agendaInputs: jsonb("agenda_inputs").$type<ManagementReviewAgendaInput[]>().default([]).notNull(),
    decisions: text("decisions"),
    minutes: text("minutes"),
    snapshot: jsonb("snapshot").$type<ManagementReviewSnapshot>(),

    createdBy: text("created_by").references(() => user.id),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("managementReview_organizationId_idx").on(table.organizationId)],
);

export const managementReviewActionStatusEnum = pgEnum("management_review_action_status", [
  "PLANNED",
  "IN_PROGRESS",
  "COMPLETED",
  "CANCELLED",
]);

export const managementReviewAction = pgTable(
  "management_review_action",
  {
    id: text("id").primaryKey(),
    reviewId: text("review_id")
      .notNull()
      .references(() => managementReview.id, { onDelete: "cascade" }),
    description: text("description").notNull(),
    ownerUserId: text("owner_user_id")
      .notNull()
      .references(() => user.id),
    dueDate: timestamp("due_date").notNull(),
    status: managementReviewActionStatusEnum("status").default("PLANNED").notNull(),
    closedAt: timestamp("closed_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [index("managementReviewAction_reviewId_idx").on(table.reviewId)],
);

export type ManagementReview = typeof managementReview.$inferSelect;
export type ManagementReviewAction = typeof managementReviewAction.$inferSelect;
