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
  attachment,
  sop,
  sopCompletion,
  protocolTemplate,
  protocolExecution,
  supplier,
  stockItem,
  stockTransaction,
  stockAlert,
  equipment,
  maintenanceRecord,
  dataSet,
  complianceFramework,
  complianceCheck,
  complianceItemStatus,
  complianceScan,
  complianceAiFinding,
  orgIntegration,
  storageUnit,
  specimenLocation,
  timeEntry,
} from "../lib/db/schema";
import type { StageDefinition, StageFieldDefinition, ProtocolStep, ProtocolStepField, StepExecutionData, SopStep, SopStepCompletion, FrameworkRequirement } from "../lib/db/schema";

// =========================================
// Enums
// =========================================
export const MemberRole = {
  OWNER: "owner",
  ADMIN: "admin",
  MEMBER: "member",
  /**
   * Here for named researches only — see the `role` column on `member` in
   * src/lib/db/schema.ts, and `isResearchScoped` in src/lib/auth/access.ts.
   */
  COLLABORATOR: "collaborator",
} as const;
export type MemberRole = (typeof MemberRole)[keyof typeof MemberRole];

/** What somebody may do on one research. */
export type ResearchRole = "lead" | "contributor" | "viewer";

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

// Notebook Attachment
export type Attachment = InferSelectModel<typeof attachment>;
export type NewAttachment = InferInsertModel<typeof attachment>;

// Sample Attachment
export type SampleAttachment = InferSelectModel<typeof sampleAttachment>;
export type NewSampleAttachment = InferInsertModel<typeof sampleAttachment>;

// SOP
export type Sop = InferSelectModel<typeof sop>;
export type NewSop = InferInsertModel<typeof sop>;
export type SopCompletion = InferSelectModel<typeof sopCompletion>;
export type NewSopCompletion = InferInsertModel<typeof sopCompletion>;
export type { SopStep, SopStepCompletion };

// Protocol Template
export type ProtocolTemplate = InferSelectModel<typeof protocolTemplate>;
export type NewProtocolTemplate = InferInsertModel<typeof protocolTemplate>;

// Protocol Execution
export type ProtocolExecution = InferSelectModel<typeof protocolExecution>;
export type NewProtocolExecution = InferInsertModel<typeof protocolExecution>;

// Supplier
export type Supplier = InferSelectModel<typeof supplier>;
export type NewSupplier = InferInsertModel<typeof supplier>;

// Stock Item
export type StockItem = InferSelectModel<typeof stockItem>;
export type NewStockItem = InferInsertModel<typeof stockItem>;

// Stock Transaction
export type StockTransaction = InferSelectModel<typeof stockTransaction>;
export type NewStockTransaction = InferInsertModel<typeof stockTransaction>;

// Stock Alert (low stock, expiry)
export type StockAlert = InferSelectModel<typeof stockAlert>;
export type NewStockAlert = InferInsertModel<typeof stockAlert>;

// Equipment
export type Equipment = InferSelectModel<typeof equipment>;
export type NewEquipment = InferInsertModel<typeof equipment>;

// Maintenance Record
export type MaintenanceRecord = InferSelectModel<typeof maintenanceRecord>;
export type NewMaintenanceRecord = InferInsertModel<typeof maintenanceRecord>;

// DataSet
export type DataSet = InferSelectModel<typeof dataSet>;
export type NewDataSet = InferInsertModel<typeof dataSet>;

// Compliance
export type ComplianceFramework = InferSelectModel<typeof complianceFramework>;
export type NewComplianceFramework = InferInsertModel<typeof complianceFramework>;
export type ComplianceCheck = InferSelectModel<typeof complianceCheck>;
export type ComplianceItemStatus = InferSelectModel<typeof complianceItemStatus>;
export type ComplianceScan = InferSelectModel<typeof complianceScan>;
export type ComplianceAiFinding = InferSelectModel<typeof complianceAiFinding>;

export type ComplianceCheckWithItems = ComplianceCheck & {
  items: ComplianceItemStatus[];
  framework: ComplianceFramework;
};

export type FrameworkWithCheck = ComplianceFramework & {
  check?: ComplianceCheckWithItems | null;
};

// Re-export JSONB types from schema
export type { StageDefinition, StageFieldDefinition, ProtocolStep, ProtocolStepField, StepExecutionData, FrameworkRequirement };

// Extended types for new modules
export type SupplierWithCreator = Supplier & { creator: User | null };
export type StockItemWithSupplier = StockItem & { supplier: Supplier | null; creator: User | null; transactions: StockTransaction[]; alerts?: StockAlert[] };
export type EquipmentWithRecords = Equipment & { creator: User | null; maintenanceRecords: MaintenanceRecord[] };
export type DataSetWithUploader = DataSet & { uploader: User; project: Project | null };

// Time Entry (staff attendance)
export type TimeEntry = InferSelectModel<typeof timeEntry>;
export type NewTimeEntry = InferInsertModel<typeof timeEntry>;
export type TimeEntryWithUser = TimeEntry & {
  user: Pick<User, "id" | "name" | "email" | "image">;
};

// =========================================
// Extended Types (Sample Pipeline)
// =========================================

// OrgIntegration
export type OrgIntegration = InferSelectModel<typeof orgIntegration>;
export type NewOrgIntegration = InferInsertModel<typeof orgIntegration>;

// Specimen Archive
export type StorageUnit = InferSelectModel<typeof storageUnit>;
export type NewStorageUnit = InferInsertModel<typeof storageUnit>;
export type SpecimenLocation = InferSelectModel<typeof specimenLocation>;
export type NewSpecimenLocation = InferInsertModel<typeof specimenLocation>;

export type StorageUnitType = "BUILDING" | "ROOM" | "CABINET" | "FRIDGE" | "FREEZER" | "SHELF" | "RACK" | "BOX";

export type StorageUnitWithDetails = StorageUnit & {
  parent: StorageUnit | null;
  children: StorageUnit[];
  creator: User | null;
  specimenLocations: SpecimenLocation[];
};

export type SpecimenLocationWithDetails = SpecimenLocation & {
  sample: (typeof import("../lib/db/schema").sample.$inferSelect) & {
    workflow: typeof import("../lib/db/schema").workflow.$inferSelect;
  };
  storer: User | null;
};

export type StorageUnitWithSpecimens = StorageUnit & {
  parent: StorageUnit | null;
  children: (StorageUnit & { specimenLocations: SpecimenLocation[] })[];
  creator: User | null;
  specimenLocations: SpecimenLocationWithDetails[];
};

export type SampleWithStages = Sample & {
  stages: SampleStage[];
  workflow: Workflow;
  creator: User | null;
  assignee: User | null;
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