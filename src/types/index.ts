import { type InferSelectModel, type InferInsertModel } from "drizzle-orm";
import { user, organization, member, invitation, project, notebook } from "../lib/db/schema";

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