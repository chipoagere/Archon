# Project: Archon MVP - Electronic Lab Notebook & Research Data Platform

## Project Overview

Archon is a research and development & archival management platform designed for secure, compliant, and scalable data handling tailored for R&D labs. This MVP focuses on the Electronic Lab Notebook (ELN) functionality, secure data ingestion, role-based access control, and compliance logging to facilitate immediate adoption by research institutions—particularly government-funded labs requiring strict data sovereignty.

The platform is designed for **self-hosted, on-premise deployment using Docker** to ensure data remains within institutional infrastructure.

## Tech Stack

- **Framework**: Next.js 15+ (App Router)
- **UI Library**: shadcn/ui components
- **Backend**: Node.js (Express/Fastify) or Laravel
- **Database**: PostgreSQL
- **ORM**: Drizzle ORM (with drizzle-orm/pg-core)
- **Authentication**: Auth0 / Keycloak (OAuth2/OpenID Connect) or local auth
- **Caching**: Redis (for session management and caching)
- **File Storage**: Local File System (Docker Volume) for blob storage
- **Styling**: Tailwind CSS
- **Language**: TypeScript 5.0+
- **Deployment**: Docker (on-premise)

## Core MVP Features

### 1. Authentication & Role-Based Access Control

- User authentication via OAuth2/OpenID Connect (Auth0/Keycloak) or local credentials
- Two primary roles: **Researcher** and **Admin/Archivist**
- Read-only **Compliance Officer** role for audit purposes
- Session management with Redis
- Secure credential handling and token refresh

### 2. Electronic Lab Notebook (ELN) Module

- **Notebook Entry Creation**: Rich-text editor for lab notes with title, date, and methodology
- **File Attachments**: Support for PDFs, images, code snippets, CSVs (up to 1GB)
- **Version Control**: Complete version history of notebook entries
- **Entry Finalization**: Once finalized, entries become immutable (read-only)
- **Metadata Tagging**: Project IDs, keywords, and custom tags for easy retrieval
- **Search**: Full-text search across notebook entries (results within 2 seconds)

### 3. Data Ingestion & Attachments

- Drag-and-drop file upload interface
- Secure file storage on local Docker volumes
- File type validation and virus scanning hooks
- Attachment linking to specific notebook entries
- File download tracking and access logging

### 4. Access Control & Data Security

- Strict Role-Based Access Control (RBAC) on all entries and attachments
- Data isolation: Researchers access only their assigned data or project group
- Admin override: Full access for compliance and management purposes
- Project-based data grouping and permissions

### 5. Compliance & Auditing Module

- Automatic logging of all CRUD operations (Create, Read, Update, Delete)
- Timestamp and User ID tracking on every action
- Exportable CSV audit reports for administrators
- GDPR/HIPAA compliant data access logging
- Data sovereignty enforcement (on-premise only)

## Architecture & Conventions

### Project Structure

```
src/
├── app/                          # Next.js App Router
│   ├── (auth)/                   # Auth routes (login, logout, callback)
│   ├── (dashboard)/              # Protected dashboard routes
│   │   ├── notebooks/            # ELN routes
│   │   │   ├── [notebookId]/     # Individual notebook view/edit
│   │   │   ├── new/              # Create new notebook entry
│   │   │   └── page.tsx          # Notebook listing
│   │   ├── projects/             # Project management
│   │   ├── audit/                # Audit log viewer (Admin only)
│   │   ├── users/                # User management (Admin only)
│   │   └── settings/             # User and system settings
│   └── api/                      # API routes
│       ├── notebooks/            # Notebook CRUD endpoints
│       ├── attachments/          # File upload/download endpoints
│       ├── audit/                # Audit log endpoints
│       └── auth/                 # Auth callback handlers
├── components/
│   ├── ui/                       # shadcn/ui components
│   ├── notebooks/                # Notebook-specific components
│   │   ├── NotebookEditor.tsx    # Rich-text editor
│   │   ├── NotebookCard.tsx      # Entry preview card
│   │   ├── VersionHistory.tsx    # Version timeline
│   │   └── AttachmentUploader.tsx
│   ├── audit/                    # Audit log components
│   ├── users/                    # User management components
│   └── shared/                   # Shared business components
│       ├── RoleGuard.tsx         # RBAC wrapper component
│       ├── StatusBadge.tsx       # Status indicators
│       └── SearchBar.tsx         # Global search component
├── lib/
│   ├── db/
│   │   ├── schema.ts             # Drizzle schema
│   │   ├── index.ts              # Database connection
│   │   └── queries/              # Reusable query functions
│   │       ├── notebooks.ts
│   │       ├── attachments.ts
│   │       ├── audit.ts
│   │       └── users.ts
│   ├── auth/                     # Auth configuration (Auth0/Keycloak)
│   ├── storage/                  # File storage utilities
│   ├── utils.ts                  # Utility functions
│   └── validations/              # Zod schemas
├── hooks/                        # Custom React hooks
│   ├── useNotebook.ts
│   ├── useAuditLog.ts
│   └── usePermissions.ts
└── types/                        # TypeScript type definitions
    ├── notebook.ts
    ├── user.ts
    └── audit.ts
```

### Coding Standards

#### TypeScript

- Use strict mode (`"strict": true` in tsconfig.json)
- Prefer interfaces over types for object shapes
- Use type inference where possible
- Prefix interfaces with `I` when they represent data contracts (e.g., `INotebookFormData`)

#### Component Conventions

- Use functional components with TypeScript
- Props interfaces should be named `ComponentNameProps`
- Export components as default when they're the primary export
- Use named exports for utilities and hooks

```typescript
interface NotebookCardProps {
  notebook: Notebook;
  onFinalize?: (id: string) => void;
  canEdit: boolean;
}

export default function NotebookCard({
  notebook,
  onFinalize,
  canEdit,
}: NotebookCardProps) {
  // Component implementation
}
```

#### Server Components & Client Components

- Default to Server Components for data fetching
- Use `"use client"` directive only when necessary (rich-text editor, forms, interactivity)
- Keep client components small and focused
- Fetch data in Server Components and pass to Client Components via props

#### Database Queries with Drizzle

- Create reusable query functions in `lib/db/queries/`
- Always scope queries by user permissions and project access
- Use transactions for operations affecting multiple tables
- Leverage Drizzle relations for joins

```typescript
// Example: lib/db/queries/notebooks.ts
export async function getNotebooksByUser(userId: string, projectIds: string[]) {
  return await db.query.notebook.findMany({
    where: and(
      eq(notebook.createdBy, userId),
      inArray(notebook.projectId, projectIds),
    ),
    with: {
      attachments: true,
      versions: true,
      creator: {
        columns: { id: true, name: true, email: true },
      },
    },
    orderBy: desc(notebook.updatedAt),
  });
}

export async function getNotebookWithVersions(
  notebookId: string,
  userId: string,
) {
  // Verify access before returning
  const accessCheck = await verifyNotebookAccess(notebookId, userId);
  if (!accessCheck.hasAccess) {
    throw new Error("Unauthorized");
  }

  return await db.query.notebook.findFirst({
    where: eq(notebook.id, notebookId),
    with: {
      versions: { orderBy: desc(notebookVersion.createdAt) },
      attachments: true,
    },
  });
}
```

#### Form Handling

- Use React Hook Form for complex forms (especially the rich-text editor)
- Validate with Zod schemas
- Create reusable form schemas in `lib/validations/`
- Show loading states during submission
- Handle errors gracefully with toast notifications

```typescript
// Example validation schema
import { z } from "zod";

export const notebookEntrySchema = z.object({
  title: z.string().min(1, "Title is required").max(255),
  content: z.string().min(1, "Content is required"),
  projectId: z.string().min(1, "Project is required"),
  tags: z.array(z.string()).optional(),
  attachmentIds: z.array(z.string()).optional(),
});

export const finalizeEntrySchema = z.object({
  notebookId: z.string().min(1),
  confirmFinalize: z.literal(true, {
    errorMap: () => ({ message: "You must confirm finalization" }),
  }),
});
```

### Role-Based Access Control Implementation

#### Role Definitions

```typescript
// types/user.ts
export enum UserRole {
  RESEARCHER = "researcher",
  ADMIN = "admin",
  COMPLIANCE_OFFICER = "compliance_officer",
}

export const RolePermissions = {
  [UserRole.RESEARCHER]: {
    notebooks: ["create", "read_own", "update_own", "finalize_own"],
    attachments: ["upload", "download_own"],
    audit: [],
    users: [],
  },
  [UserRole.ADMIN]: {
    notebooks: ["create", "read_all", "update_all", "finalize_all", "delete"],
    attachments: ["upload", "download_all", "delete"],
    audit: ["read", "export"],
    users: ["read", "create", "update", "delete"],
  },
  [UserRole.COMPLIANCE_OFFICER]: {
    notebooks: ["read_all"],
    attachments: ["download_all"],
    audit: ["read", "export"],
    users: ["read"],
  },
} as const;
```

#### Access Control Middleware

```typescript
// Middleware pattern for API routes
export async function withRBAC(
  request: Request,
  requiredPermission: string,
  handler: (user: AuthUser) => Promise<Response>,
) {
  const session = await getSession();
  if (!session) {
    return new Response("Unauthorized", { status: 401 });
  }

  const userPermissions = RolePermissions[session.user.role];
  const [resource, action] = requiredPermission.split(":");

  if (!userPermissions[resource]?.includes(action)) {
    await logAuditEvent({
      userId: session.user.id,
      action: "ACCESS_DENIED",
      resource: requiredPermission,
      timestamp: new Date(),
    });
    return new Response("Forbidden", { status: 403 });
  }

  return handler(session.user);
}
```

#### Data Isolation

- Every query MUST filter by user permissions
- Researchers see only their data or assigned project data
- Use middleware to inject user context
- Never expose data across unauthorized boundaries

```typescript
// Query scoping example
export async function getAccessibleNotebooks(userId: string, role: UserRole) {
  if (role === UserRole.ADMIN || role === UserRole.COMPLIANCE_OFFICER) {
    return await db.query.notebook.findMany({
      orderBy: desc(notebook.updatedAt),
    });
  }

  // Get user's project assignments
  const userProjects = await db.query.projectMember.findMany({
    where: eq(projectMember.userId, userId),
    columns: { projectId: true },
  });

  const projectIds = userProjects.map((p) => p.projectId);

  return await db.query.notebook.findMany({
    where: or(
      eq(notebook.createdBy, userId),
      inArray(notebook.projectId, projectIds),
    ),
    orderBy: desc(notebook.updatedAt),
  });
}
```

### Audit Logging Implementation

#### Audit Log Schema Pattern

```typescript
// Every significant action must be logged
export async function logAuditEvent(event: {
  userId: string;
  action: AuditAction;
  resourceType: string;
  resourceId: string;
  metadata?: Record<string, any>;
}) {
  await db.insert(auditLog).values({
    id: generateId(),
    userId: event.userId,
    action: event.action,
    resourceType: event.resourceType,
    resourceId: event.resourceId,
    metadata: event.metadata ?? {},
    ipAddress: getClientIP(),
    userAgent: getUserAgent(),
    timestamp: new Date(),
  });
}

// Usage in notebook operations
export async function createNotebook(data: NotebookInput, userId: string) {
  const notebook = await db
    .insert(notebooks)
    .values({
      ...data,
      createdBy: userId,
    })
    .returning();

  await logAuditEvent({
    userId,
    action: "CREATE",
    resourceType: "notebook",
    resourceId: notebook[0].id,
    metadata: { title: data.title, projectId: data.projectId },
  });

  return notebook[0];
}
```

#### Audit Actions Enum

```typescript
export enum AuditAction {
  CREATE = "CREATE",
  READ = "READ",
  UPDATE = "UPDATE",
  DELETE = "DELETE",
  FINALIZE = "FINALIZE",
  DOWNLOAD = "DOWNLOAD",
  UPLOAD = "UPLOAD",
  LOGIN = "LOGIN",
  LOGOUT = "LOGOUT",
  ACCESS_DENIED = "ACCESS_DENIED",
  EXPORT = "EXPORT",
}
```

### State Management

- Use React Server Components for server state
- Use URL state for filters, pagination, search
- Use React Context sparingly (user session, permissions)
- Prefer server actions for mutations when possible

### API Routes & Server Actions

- Prefer Server Actions over API routes for mutations
- Use API routes for file uploads, webhooks, external integrations
- Always validate input with Zod
- Return typed responses
- Handle errors consistently
- Log all operations to audit trail

```typescript
// Server action example
"use server";

export async function createNotebookEntry(
  data: z.infer<typeof notebookEntrySchema>,
) {
  const session = await getSession();
  if (!session) throw new Error("Unauthorized");

  const validated = notebookEntrySchema.parse(data);

  // Verify project access
  const hasAccess = await verifyProjectAccess(
    validated.projectId,
    session.user.id,
  );
  if (!hasAccess) {
    await logAuditEvent({
      userId: session.user.id,
      action: AuditAction.ACCESS_DENIED,
      resourceType: "project",
      resourceId: validated.projectId,
    });
    throw new Error("Forbidden");
  }

  const notebook = await createNotebook(validated, session.user.id);

  return { success: true, notebookId: notebook.id };
}
```

### UI/UX Patterns

#### shadcn/ui Usage

- Use shadcn components as base building blocks
- Customize via Tailwind classes, not by modifying component source
- Common components to use:
  - `Table` for notebook listings and audit logs
  - `Dialog` for confirmation modals (finalization)
  - `Form` for notebook editor
  - `Card` for notebook entry previews
  - `Badge` for status indicators (Draft, Finalized, etc.)
  - `Select`, `Input`, `Textarea` for form inputs
  - `Tabs` for version history navigation

#### Dashboard Interface

```typescript
// Dashboard sections
interface DashboardProps {
  recentNotebooks: Notebook[];
  pendingReviews?: Notebook[]; // Admin only
  systemHealth?: SystemStatus; // Admin only
}
```

- **Recent Notebooks**: Quick access to latest entries
- **Pending Reviews**: Admin view of entries awaiting review
- **System Health**: Storage usage, backup status (Admin only)

#### Rich-Text Editor

- Distraction-free editing experience
- Support for:
  - Text formatting (bold, italic, headings)
  - Code blocks with syntax highlighting
  - Tables for data organization
  - Image embedding from attachments
- Auto-save drafts (configurable interval)
- Version comparison view

#### Visual Indicators

- Sync status icons (saved, saving, error)
- Permission level badges (Owner, Viewer, Admin)
- Entry status (Draft, Finalized)
- File type icons for attachments

### Business Logic Patterns

#### Notebook Versioning

```typescript
// Create new version on every save
async function saveNotebookEntry(
  notebookId: string,
  content: string,
  userId: string,
) {
  const notebook = await getNotebook(notebookId);

  if (notebook.status === "FINALIZED") {
    throw new Error("Cannot edit finalized notebook");
  }

  // Create version snapshot
  await db.insert(notebookVersion).values({
    id: generateId(),
    notebookId,
    content: notebook.content,
    versionNumber: notebook.currentVersion,
    createdBy: userId,
    createdAt: new Date(),
  });

  // Update current content
  await db
    .update(notebooks)
    .set({
      content,
      currentVersion: notebook.currentVersion + 1,
      updatedAt: new Date(),
    })
    .where(eq(notebooks.id, notebookId));

  await logAuditEvent({
    userId,
    action: AuditAction.UPDATE,
    resourceType: "notebook",
    resourceId: notebookId,
    metadata: { versionNumber: notebook.currentVersion + 1 },
  });
}
```

#### Entry Finalization

```typescript
// Finalization makes entry immutable
async function finalizeNotebook(notebookId: string, userId: string) {
  const notebook = await getNotebook(notebookId);

  // Verify ownership or admin status
  const canFinalize = await verifyFinalizePermission(notebookId, userId);
  if (!canFinalize) {
    throw new Error("Not authorized to finalize this entry");
  }

  await db
    .update(notebooks)
    .set({
      status: "FINALIZED",
      finalizedAt: new Date(),
      finalizedBy: userId,
    })
    .where(eq(notebooks.id, notebookId));

  await logAuditEvent({
    userId,
    action: AuditAction.FINALIZE,
    resourceType: "notebook",
    resourceId: notebookId,
  });
}
```

#### Status Management

```typescript
export enum NotebookStatus {
  DRAFT = "DRAFT",
  FINALIZED = "FINALIZED",
}

// Status transition rules
const validTransitions: Record<NotebookStatus, NotebookStatus[]> = {
  [NotebookStatus.DRAFT]: [NotebookStatus.FINALIZED],
  [NotebookStatus.FINALIZED]: [], // No transitions allowed from finalized
};
```

## Security Considerations

- Never expose sensitive data in client components
- Validate all inputs on server-side
- Use parameterized queries (Drizzle handles this)
- Implement CSRF protection (Next.js handles this)
- Rate limit API endpoints (especially file uploads)
- Sanitize user-generated content (rich-text editor output)
- All file storage on-premise (Docker volumes) for data sovereignty
- Log all access attempts for compliance auditing
- Implement session timeout and refresh token rotation

### Data Sovereignty Requirements

```typescript
// Enforce on-premise storage only
const storageConfig = {
  type: "local",
  basePath: process.env.STORAGE_PATH || "/data/attachments",
  // No cloud storage options in MVP
};

// Verify no external data transmission
function validateStoragePath(path: string): boolean {
  return path.startsWith(storageConfig.basePath);
}
```

## Performance Optimization

- Use Next.js dynamic imports for code splitting
- Implement pagination for notebook listings (default: 50 items)
- Cache user permissions in Redis
- Use database indexes on:
  - `notebook.createdBy`
  - `notebook.projectId`
  - `notebook.status`
  - `auditLog.userId`
  - `auditLog.timestamp`
  - `attachment.notebookId`
- Optimize large file uploads with chunked upload support
- Search results must load within 2 seconds (NFR-PERF-02)
- Support file uploads up to 1GB without timeout (NFR-PERF-01)

## Database Schema

### Core Tables

```typescript
// lib/db/schema.ts
import {
  pgTable,
  text,
  timestamp,
  jsonb,
  pgEnum,
  integer,
  boolean,
} from "drizzle-orm/pg-core";

// Enums
export const userRoleEnum = pgEnum("user_role", [
  "researcher",
  "admin",
  "compliance_officer",
]);
export const notebookStatusEnum = pgEnum("notebook_status", [
  "DRAFT",
  "FINALIZED",
]);

// Users
export const users = pgTable("users", {
  id: text("id").primaryKey(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  role: userRoleEnum("role").notNull().default("researcher"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Projects
export const projects = pgTable("projects", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  description: text("description"),
  createdBy: text("created_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Project Members
export const projectMembers = pgTable("project_members", {
  id: text("id").primaryKey(),
  projectId: text("project_id")
    .references(() => projects.id)
    .notNull(),
  userId: text("user_id")
    .references(() => users.id)
    .notNull(),
  addedAt: timestamp("added_at").defaultNow().notNull(),
});

// Notebooks
export const notebooks = pgTable("notebooks", {
  id: text("id").primaryKey(),
  title: text("title").notNull(),
  content: text("content").notNull(),
  projectId: text("project_id")
    .references(() => projects.id)
    .notNull(),
  status: notebookStatusEnum("status").notNull().default("DRAFT"),
  currentVersion: integer("current_version").notNull().default(1),
  tags: jsonb("tags").$type<string[]>().default([]),
  createdBy: text("created_by")
    .references(() => users.id)
    .notNull(),
  finalizedAt: timestamp("finalized_at"),
  finalizedBy: text("finalized_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Notebook Versions
export const notebookVersions = pgTable("notebook_versions", {
  id: text("id").primaryKey(),
  notebookId: text("notebook_id")
    .references(() => notebooks.id)
    .notNull(),
  content: text("content").notNull(),
  versionNumber: integer("version_number").notNull(),
  createdBy: text("created_by")
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Attachments
export const attachments = pgTable("attachments", {
  id: text("id").primaryKey(),
  notebookId: text("notebook_id")
    .references(() => notebooks.id)
    .notNull(),
  filename: text("filename").notNull(),
  originalName: text("original_name").notNull(),
  mimeType: text("mime_type").notNull(),
  size: integer("size").notNull(),
  storagePath: text("storage_path").notNull(),
  uploadedBy: text("uploaded_by")
    .references(() => users.id)
    .notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// Audit Log
export const auditLogs = pgTable("audit_logs", {
  id: text("id").primaryKey(),
  userId: text("user_id")
    .references(() => users.id)
    .notNull(),
  action: text("action").notNull(),
  resourceType: text("resource_type").notNull(),
  resourceId: text("resource_id").notNull(),
  metadata: jsonb("metadata").$type<Record<string, any>>().default({}),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
  timestamp: timestamp("timestamp").defaultNow().notNull(),
});
```

### Key Schema Patterns

- All business entities reference `createdBy` for ownership
- Use `text` type for IDs (UUIDs)
- `tags` field (jsonb) allows flexible metadata without schema changes
- Enums enforce valid status/role values
- Timestamps for audit trails (`createdAt`, `updatedAt`)
- Version history maintained separately for compliance

## Testing Strategy (Future)

- Unit tests for business logic functions (RBAC, versioning)
- Integration tests for API routes
- E2E tests for critical flows:
  - Create notebook entry
  - Upload attachment
  - Finalize entry
  - Export audit log
- Test RBAC isolation
- Test permission boundaries
- Verify audit logging completeness

## Development Workflow

1. **Feature Development**
   - Create feature branch from `main`
   - Implement server components first
   - Add client interactivity as needed
   - Test with multiple user roles
   - Verify permission boundaries
   - Ensure audit logging coverage

2. **Database Changes**
   - Update schema in `lib/db/schema.ts`
   - Generate migration: `npm run db:generate`
   - Apply migration: `npm run db:migrate`
   - Update seed data if needed

3. **Code Review Checklist**
   - RBAC: All queries scoped by user permissions?
   - Security: Input validation present?
   - Audit: All actions logged?
   - Types: Proper TypeScript types?
   - UI: Loading and error states handled?
   - Performance: Unnecessary re-renders avoided?
   - Compliance: Data sovereignty maintained?

## Environment Variables

Required environment variables (create `.env.local`):

```bash
# Database
DATABASE_URL="postgresql://user:password@localhost:5432/archon_db"

# Redis
REDIS_URL="redis://localhost:6379"

# Auth (choose one)
# Auth0
AUTH0_ISSUER_BASE_URL="https://your-tenant.auth0.com"
AUTH0_CLIENT_ID=""
AUTH0_CLIENT_SECRET=""

# OR Keycloak
KEYCLOAK_URL="http://localhost:8080"
KEYCLOAK_REALM="archon"
KEYCLOAK_CLIENT_ID=""
KEYCLOAK_CLIENT_SECRET=""

# OR Local Auth
AUTH_SECRET="generate-random-secret"

# File Storage
STORAGE_PATH="/data/attachments"
MAX_FILE_SIZE="1073741824"  # 1GB in bytes

# Application
NEXT_PUBLIC_APP_URL="http://localhost:3000"
```

## Docker Deployment

```yaml
# docker-compose.yml
version: "3.8"
services:
  app:
    build: .
    ports:
      - "3000:3000"
    environment:
      - DATABASE_URL=postgresql://archon:password@db:5432/archon
      - REDIS_URL=redis://redis:6379
    volumes:
      - attachments:/data/attachments
    depends_on:
      - db
      - redis

  db:
    image: postgres:16
    environment:
      POSTGRES_USER: archon
      POSTGRES_PASSWORD: password
      POSTGRES_DB: archon
    volumes:
      - pgdata:/var/lib/postgresql/data

  redis:
    image: redis:7-alpine
    volumes:
      - redisdata:/data

volumes:
  pgdata:
  redisdata:
  attachments:
```

## Future Enhancements (Post-MVP)

As outlined in the Archon Overview, future phases will include:

- **Archon Mail**: Secure enterprise email with E2E encryption
- **Multi-Cloud Data Mapping**: Sync across AWS, Azure, Google Cloud
- **Advanced Encryption Engine**: Custom encryption schemes (Go/Rust)
- **AI-Powered Compliance**: Risk detection and predictive analytics
- **Marketplace**: Third-party plugins for security and compliance
- **Lab Instrument Integration**: Direct data capture from equipment
- **ERP System Integration**: Connect with institutional systems
- **Custom Compliance Reporting**: PDF export, regulatory templates
- **Data Migration Tools**: Between cloud providers
- **Advanced Key Management**: Key rotation, hardware security modules

## AI Assistance Guidelines

When generating code for this project:

1. **Always consider RBAC**: Scope all data operations by user role and permissions
2. **Log everything**: Every CRUD operation must be audit logged
3. **Follow the schema**: Reference the actual Drizzle schema structure
4. **Use Server Components by default**: Only add "use client" when necessary
5. **Validate inputs**: Use Zod for all user inputs and API boundaries
6. **Type everything**: Leverage TypeScript for type safety
7. **Handle errors gracefully**: User-friendly error messages, no stack traces to users
8. **Security first**: Never trust client-side data, always validate server-side
9. **Data sovereignty**: All storage must remain on-premise
10. **Compliance-ready**: Design for GDPR/HIPAA requirements from the start

## Getting Started Commands

```bash
# Install dependencies
npm install

# Set up database
npm run db:generate
npm run db:migrate
npm run db:seed  # Optional: seed sample data

# Start Redis (if not using Docker)
redis-server

# Development
npm run dev

# Type checking
npm run type-check

# Linting
npm run lint

# Docker deployment
docker-compose up -d
```

---
