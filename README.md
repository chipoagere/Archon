# Archon

**The data-integrity and accreditation system for laboratories that cannot use the cloud.**

Archon is a self-hosted electronic lab notebook and laboratory management platform, built for
research and testing laboratories that must demonstrate compliance — and whose data is not
permitted to leave the building.

It runs entirely on your own infrastructure. No data is transmitted to any third party.

---

## Why Archon exists

Most laboratory software solves the note-taking problem. The harder problem, and the one that
determines whether a laboratory can operate commercially, is proving to an assessor that its
records are trustworthy.

Archon is built around that second problem:

- **The audit trail is tamper-evident.** Every entry is chained to its predecessor with SHA-256.
  Altering, back-dating or deleting a record — even with direct database access — breaks the chain,
  and the integrity report shows exactly where.
- **Readiness is measured, not self-declared.** Archon assesses your laboratory against eight
  frameworks by reading its own live data: whether instruments are actually in calibration, whether
  analysts actually hold current authorisations, whether the audit trail actually verifies.
- **The evidence pack is one click.** When an assessor arrives, generate a complete, dated,
  hash-sealed document covering integrity, competency, calibration, controlled documents,
  nonconformities, signatures and clause-by-clause evidence.

## Frameworks assessed

| Framework | Coverage |
|---|---|
| **ISO/IEC 17025:2017** | Impartiality, confidentiality, methods, uncertainty, equipment, traceability, reporting, complaints |
| **FDA 21 CFR Part 11** | Validation, audit trails, electronic signatures, access controls, authority checks, training, record copies |
| **WHO GLP** · **OECD GLP** | Organisation, QA, facilities, equipment, SOPs, study plans, raw data, reports, archiving |
| **ALCOA+** | Attributable, Legible, Contemporaneous, Original, Accurate, Complete, Consistent, Enduring, Available |
| **ICH Q10** | Management responsibility, risk management, knowledge, CAPA, change control, review |
| **ICH E6(R2) GCP** | Protocol, ethics, consent, safety reporting, data integrity, monitoring |
| **FAIR Data Principles** | Findable, Accessible, Interoperable, Reusable |

Requirements that software can determine are assessed automatically. Requirements that are
organisational commitments are surfaced for a documented laboratory attestation — and are excluded
from the score until attested, so the number means something.

---

## Modules

**Electronic Lab Notebook** — rich-text entries in folders, full version history, and irreversible
finalization bound to an electronic signature.

**Sample pipeline** — configurable workflow stages, per-stage data capture, compliance gates,
bulk import, chain of custody.

**Protocols** — reusable templates, step-by-step execution tracking against samples, dilution and
master-mix calculators.

**Quality & accreditation** — readiness dashboard, nonconformity and CAPA register, personnel
competency matrix, equipment calibration schedule, assessor evidence packs.

**Inventory** — stockroom with transactions, suppliers, equipment register, specimen archive with
hierarchical storage locations.

**Cold-chain monitoring** — environments, readings, threshold alerts.

**SOPs** — controlled documents with versioning and per-user completion tracking.

**Integrations** — versioned REST API with scoped keys, HMAC-signed outbound webhooks, external
connectors.

---

## Stack

Next.js 15 (App Router) · React 19 · TypeScript 5 · PostgreSQL 17 · Drizzle ORM ·
Better-Auth · Tailwind CSS 4 · shadcn/ui · Lexical

No Redis. No message broker. No external service dependency. One Node process and one
PostgreSQL database.

---

## Getting started

### Prerequisites

- Node.js 20+
- PostgreSQL 15+

### Install

```bash
git clone <your-repo-url> archon
cd archon
npm install
cp .env.example .env
```

### Configure

At minimum, set `DATABASE_URL`, `BETTER_AUTH_SECRET` and `BETTER_AUTH_URL`. Archon validates its
environment at boot and refuses to start with a placeholder secret rather than running insecurely.

```bash
# Generate the required secrets
openssl rand -base64 32   # BETTER_AUTH_SECRET
openssl rand -hex 32      # ENCRYPTION_KEY  (strongly recommended)
```

Read the comments in `.env.example` — several of them describe failure modes that are expensive to
discover in production.

### Run

```bash
npm run db:migrate   # apply schema migrations
npm run dev          # http://localhost:3000
```

---

## Commands

```bash
npm run dev                # dev server (Turbopack)
npm run build              # production build — type and lint errors fail the build
npm run start:prod         # migrate, then start (production entrypoint)
npm run typecheck          # tsc --noEmit
npm run lint               # ESLint
npm run verify             # typecheck + lint + build

npm run db:generate        # generate a migration from schema changes
npm run db:migrate         # apply pending migrations
npm run db:studio          # Drizzle Studio
npm run db:seed            # sample research data
npm run db:backfill-audit  # one-off: seal pre-existing audit entries into the chain

npm run test               # full Vitest suite
npm run test:audit         # audit-chain tamper, canonicalisation and concurrency tests
npm run test:audit:perf    # audit-chain verification at 100k entries
npm run verify:security    # licence + tenant isolation + entitlements + queries + audit-chain tests
```

### Running the audit-chain tests

The suite in `tests/audit/` is the evidence that the tamper-evidence claim holds. It attacks a real
chain with raw SQL — mutating, deleting, reordering and rewriting entries — and asserts both that
verification fails and that the integrity report names the correct entry.

It needs its own PostgreSQL database, because it deletes rows and inserts 100k-entry chains:

```bash
createdb archon_test
DATABASE_URL=postgresql://.../archon_test npx drizzle-kit push
npm run test:audit
```

`TEST_DATABASE_URL` overrides the default (`postgresql://postgres:postgres@localhost:5432/archon_test`).
The setup file refuses to run if that URL resolves to the same database as `DATABASE_URL`, or if the
database name does not contain "test" — pointing a destructive suite at real records is exactly the
mistake worth making impossible.

**Read the threat-model comment in `tests/audit/chain-tamper.test.ts` (test 5).** It documents the
one attack the chain does not detect on its own, and what closes it.

---

## Deployment

Archon deploys from a Git repository to any Node host. On Dokploy:

- **Build command:** `npm run build`
- **Start command:** `npm run start:prod`
- **Database:** a managed PostgreSQL instance

### Two things that will bite you if you skip them

**1. Attachments need a persistent volume.** `UPLOAD_DIR` defaults to `./uploads`, inside the
container. Container filesystems are destroyed on redeploy. Mount a volume and point `UPLOAD_DIR`
at it, or every attachment is lost on the next deploy while the database rows survive.

**2. Back up the encryption key separately from the database.** A backup of an encrypted database
without `ENCRYPTION_KEY` is unrecoverable.

### Upgrading an existing deployment

After applying migrations, seal existing audit entries into the hash chain once:

```bash
npm run db:backfill-audit -- --dry-run   # inspect first
npm run db:backfill-audit
```

Record the date you ran this. Integrity is cryptographically provable from that date forward;
say so plainly in your quality manual rather than claiming more.

---

## Security posture

| Control | Implementation |
|---|---|
| Tenant isolation | Every resource access resolves the owning organization and verifies membership. Possession of an ID is never authorization. |
| Audit trail | SHA-256 hash chain, per organization, verified on demand. Append-only by construction. |
| Electronic signatures | Re-authentication at signing, stated meaning, content digest binding (21 CFR Part 11 §11.50/§11.70). |
| Encryption at rest | AES-256-GCM field-level encryption, authenticated, unique IV per operation. |
| File access | Authorized against the owning record, not the session alone. Active content forced to download. |
| Transport | CSP with `connect-src 'self'`, HSTS, `frame-ancestors 'none'`, nosniff, strict referrer policy. |
| SSRF | Outbound webhook URLs resolved and checked against private ranges on every delivery. |
| Rate limiting | Sign-in, password reset, uploads, signing, exports and the AI assistant. |
| Configuration | Validated at boot; insecure defaults refuse to start. |

Report a vulnerability privately to the maintainer before disclosing it publicly.

---

## Data sovereignty

Archon transmits no laboratory data outside your deployment. The browser content-security policy
blocks connections to third-party origins, and there is no telemetry.

The one exception is opt-in and off by default: setting `AI_MODE=cloud` enables an AI assistant
that sends sample, notebook and protocol data to an external API. If your laboratory operates under
a data-residency mandate, leave it `off` or run a local model with `AI_MODE=local`.

The accreditation dashboard reports which mode is active, so it cannot be enabled without appearing
in the evidence pack.

See [docs/DATA-SOVEREIGNTY.md](docs/DATA-SOVEREIGNTY.md).

---

## Repository layout

```
app/
  (auth)/                  sign-in, registration, password reset
  (dashboard)/[orgSlug]/   all authenticated pages, scoped by organization
  api/                     uploads, file delivery, REST API v1, webhooks
src/
  lib/
    auth/access.ts         authorization — read this before touching a query
    audit/chain.ts         tamper-evident audit chain
    compliance/            readiness engine and evidence pack generator
    actions/               server actions, one file per domain
    db/                    schema and read queries
    security/              rate limiting, SSRF guard
  components/              feature components by domain
components/ui/             shadcn primitives (generated — do not hand-edit)
drizzle/                   migrations
scripts/                   one-off operational scripts
```

---

## Licence

See `LICENSE`.
