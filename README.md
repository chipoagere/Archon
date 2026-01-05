# Archon - Electronic Lab Notebook & Research Data Platform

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

## Getting Started

### Prerequisites

- Node.js 18+
- PostgreSQL database (local or hosted like Neon, Supabase)
- Redis

### Installation

1.  **Clone the repository:**

    ```bash
    git clone https://github.com/your-username/archon.git
    cd archon
    ```

2.  **Install dependencies:**

    ```bash
    npm install
    ```

3.  **Set up environment variables:**

    Create a `.env` file in the root directory and add the following variables:

    ```env
    # Database
    DATABASE_URL="postgresql://user:password@localhost:5432/archon_db"
    
    # Redis
    REDIS_URL="redis://localhost:6379"

    # Authentication (Better-Auth)
    BETTER_AUTH_SECRET="your-secret-key" # Generate with `openssl rand -base64 32`
    BETTER_AUTH_URL="http://localhost:3000"
    ```

4.  **Push database schema:**

    ```bash
    npx drizzle-kit push
    ```

5.  **Run the development server:**

    ```bash
    npm run dev
    ```

    Open [http://localhost:3000](http://localhost:3000) in your browser.

## License

This project is licensed under the MIT License.
