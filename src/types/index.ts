import { type InferSelectModel, type InferInsertModel } from "drizzle-orm";
import {
  user,
  organization,
  member,
  invitation,
  project,
  notebook,
  workflow,
  sample,
  sampleStage,
  sampleAttachment,
  sop,
  protocolTemplate,
  protocolExecution,
} from "../lib/db/schema";
import type { StageDefinition, StageFieldDefinition, ProtocolStep, ProtocolStepField, StepExecutionData } from "../lib/db/schema";

// =========================================
// Enums
// =========================================
export const MemberRole = {
  OWNER: "owner",
  ADMIN: "admin",
  MEMBER: "member",
} as const;
export type MemberRole = (typeof MemberRole)[keyof typeof MemberRole];

export type InvitationStatus = "pending" | "accepted" | "expired";

export type NotebookType = "FOLDER" | "ENTRY";

// =========================================
// Database Types (Inferred from Schema)
// =========================================

// User
export type User = InferSelectModel<typeof user>;
export type NewUser = InferInsertModel<typeof user>;

// Organization
export type Organization = InferSelectModel<typeof organization>;
export type NewOrganization = InferInsertModel<typeof organization>;

// Member
export type Member = InferSelectModel<typeof member>;
export type NewMember = InferInsertModel<typeof member>;

// Invitation
export type Invitation = InferSelectModel<typeof invitation>;
export type NewInvitation = InferInsertModel<typeof invitation>;

// Project
export type Project = InferSelectModel<typeof project>;
export type NewProject = InferInsertModel<typeof project>;

// Notebook
export type Notebook = InferSelectModel<typeof notebook>;
export type NewNotebook = InferInsertModel<typeof notebook>;

// =========================================
// Extended Types (Joins/Relations)
// =========================================

export type MemberWithUser = Member & {
  user: User;
};

export type OrganizationWithMembers = Organization & {
  members: Member[];
};

export type UserWithOrganizations = User & {
  members: (Member & {
    organization: Organization;
  })[];
};

export type InvitationWithDetails = Invitation & {
  organization: Organization;
  inviter: User | null;
};

// Workflow
export type Workflow = InferSelectModel<typeof workflow>;
export type NewWorkflow = InferInsertModel<typeof workflow>;

// Sample
export type Sample = InferSelectModel<typeof sample>;
export type NewSample = InferInsertModel<typeof sample>;

// Sample Stage
export type SampleStage = InferSelectModel<typeof sampleStage>;
export type NewSampleStage = InferInsertModel<typeof sampleStage>;

// Sample Attachment
export type SampleAttachment = InferSelectModel<typeof sampleAttachment>;
export type NewSampleAttachment = InferInsertModel<typeof sampleAttachment>;

// SOP
export type Sop = InferSelectModel<typeof sop>;
export type NewSop = InferInsertModel<typeof sop>;

// Protocol Template
export type ProtocolTemplate = InferSelectModel<typeof protocolTemplate>;
export type NewProtocolTemplate = InferInsertModel<typeof protocolTemplate>;

// Protocol Execution
export type ProtocolExecution = InferSelectModel<typeof protocolExecution>;
export type NewProtocolExecution = InferInsertModel<typeof protocolExecution>;

// Re-export JSONB types from schema
export type { StageDefinition, StageFieldDefinition, ProtocolStep, ProtocolStepField, StepExecutionData };

// =========================================
// Extended Types (Sample Pipeline)
// =========================================

export type SampleWithStages = Sample & {
  stages: SampleStage[];
  workflow: Workflow;
  creator: User | null;
};

export type SampleStageWithAttachments = SampleStage & {
  attachments: SampleAttachment[];
  starter: User | null;
  completer: User | null;
};

export type ProtocolExecutionWithTemplate = ProtocolExecution & {
  template: ProtocolTemplate;
  executor: User | null;
};

// =========================================
// API Response Types
// =========================================

export type ApiResponse<T = void> = {
  success: boolean;
  data?: T;
  error?: string;
};

export type PaginatedResponse<T> = {
  data: T[];
  total: number;
  page: number;
  pageSize: number;
  totalPages: number;
};