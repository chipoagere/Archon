# Next.js 15 Multi-Tenant Dashboard Starter

A production-ready, full-stack starter kit for building multi-tenant SaaS applications with Next.js 15, Shadcn UI, Better-Auth, and Drizzle ORM.

## Features

- **Authentication**: Secure, role-based authentication using [Better-Auth](https://better-auth.com) (Email/Password + Social Providers).
- **Multi-Tenancy**: Built-in support for organizations, teams, and invitations.
- **Role-Based Access Control (RBAC)**: Granular permissions for Owners, Admins, and Members.
- **Database**: Type-safe interactions with PostgreSQL using [Drizzle ORM](https://orm.drizzle.team).
- **UI Components**: Beautiful, accessible components built with [Shadcn UI](https://ui.shadcn.com) and Tailwind CSS.
- **Modern Stack**: Next.js 15 (App Router), React 19, Server Actions, and Zod validation.
- **Theming**: Light, dark, and system mode support.

## Tech Stack

- **Framework**: [Next.js 15](https://nextjs.org)
- **Language**: [TypeScript](https://www.typescriptlang.org)
- **Styling**: [Tailwind CSS](https://tailwindcss.com)
- **UI Library**: [Shadcn UI](https://ui.shadcn.com)
- **Database ORM**: [Drizzle ORM](https://orm.drizzle.team)
- **Authentication**: [Better-Auth](https://better-auth.com)
- **Validation**: [Zod](https://zod.dev)
- **Forms**: [React Hook Form](https://react-hook-form.com)

## Getting Started

### Prerequisites

- Node.js 18+
- PostgreSQL database (local or hosted like Neon, Supabase)

### Installation

1.  **Clone the repository:**

    ```bash
    git clone https://github.com/your-username/dashboard-app-template.git
    cd dashboard-app-template
    ```

2.  **Install dependencies:**

    ```bash
    npm install
    ```

3.  **Set up environment variables:**

    Create a `.env` file in the root directory and add the following variables:

    ```env
    # Database
    DATABASE_URL="postgresql://user:password@localhost:5432/dashboard_db"

    # Authentication (Better-Auth)
    BETTER_AUTH_SECRET="your-secret-key" # Generate with `openssl rand -base64 32`
    BETTER_AUTH_URL="http://localhost:3000"

    # Social Providers (Optional)
    GOOGLE_CLIENT_ID=""
    GOOGLE_CLIENT_SECRET=""
    GITHUB_CLIENT_ID=""
    GITHUB_CLIENT_SECRET=""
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

## Folder Structure

```
.
├── app/                    # Next.js App Router
│   ├── (auth)/             # Authentication routes (login, signup, etc.)
│   ├── (dashboard)/        # Protected dashboard routes
│   │   ├── [orgSlug]/      # Organization-specific routes
│   │   └── onboarding/     # Onboarding flow
│   ├── api/                # API routes (auth handler)
│   └── page.tsx            # Landing page
├── components/             # React components
│   ├── auth/               # Auth forms
│   ├── dashboard/          # Dashboard layout components (sidebar, nav)
│   ├── landing/            # Landing page components
│   ├── settings/           # Settings page components
│   └── ui/                 # Reusable UI components (shadcn)
├── lib/                    # Shared utilities
│   └── utils.ts            # Helper functions
├── src/                    # Source code (business logic)
│   ├── actions/            # Server Actions
│   ├── config/             # App configuration
│   ├── hooks/              # Custom React hooks
│   ├── lib/                # Core libraries
│   │   ├── auth/           # Auth configuration & helpers
│   │   ├── db/             # Database schema & queries
│   │   └── validations/    # Zod schemas
│   └── types/              # TypeScript types
└── drizzle.config.ts       # Drizzle configuration
```

## Extending the App

### Adding New Modules

1.  **Database**: Define new tables in `src/lib/db/schema.ts` and run `npx drizzle-kit push`.
2.  **Logic**: Create server actions in `src/lib/actions/` and database queries in `src/lib/db/queries/`.
3.  **UI**: Add pages in `app/(dashboard)/[orgSlug]/your-module/page.tsx` and components in `components/your-module/`.
4.  **Navigation**: Update `src/components/dashboard/nav-main.tsx` to add links to the sidebar.

### Adding UI Components

Use the Shadcn CLI to add new components:

```bash
npx shadcn@latest add [component-name]
```

## License

This project is licensed under the MIT License.