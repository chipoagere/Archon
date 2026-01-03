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
  description: text("description"), // Added description
  logo: text("logo"),
  createdAt: timestamp("created_at").notNull(),
  defaultRole: text("default_role").default("member").notNull(), // Added defaultRole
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
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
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

// Relations
export const userRelations = relations(user, ({ many }) => ({
  sessions: many(session),
  accounts: many(account),
  members: many(member),
  invitations: many(invitation),
  projects: many(project),
  notebooks: many(notebook),
  auditLogs: many(auditLog),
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
