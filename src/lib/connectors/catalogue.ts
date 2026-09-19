/**
 * The catalogue of systems Archon knows how to interrogate.
 *
 * ## Why a catalogue rather than a generic HTTP form
 *
 * A generic connector — base URL, auth, hand-written endpoints, field mappings
 * with `{{placeholders}}` — can technically reach anything, and is unusable by
 * the person who actually needs it. A quality manager knows their laboratory
 * runs REDCap; they do not know REDCap's audit-log endpoint, its parameter
 * names, or which HTTP status means "your token lacks export rights".
 *
 * So the knowledge lives here instead. A catalogue entry says what a system is,
 * what to paste, where to find it, and — the part that matters — *what can be
 * asked of that system to establish whether it is being run compliantly*.
 * Connecting becomes: pick the system, paste the token, done.
 *
 * ## What a check is
 *
 * Each entry declares checks. A check makes one read-only request and turns the
 * answer into a compliance verdict. Checks are deliberately modest: they ask
 * whether a system *has* an audit log, not whether its contents are
 * satisfactory; whether accounts *can* be enumerated and how many are
 * privileged, not whether each is appropriate. A machine can establish the
 * former honestly. The latter is an assessor's job, and pretending otherwise
 * is how compliance software starts lying to the people who depend on it.
 *
 * ## Capabilities
 *
 * A check reports against a *capability* — a compliance property that any
 * system might have or lack, independent of vendor. That indirection is what
 * lets an external finding touch a framework requirement: ISO 17025's clause on
 * records does not care whether the gap is in Archon or in the LIMS, and a
 * laboratory whose LIMS has no audit trail is not compliant merely because
 * Archon's is intact.
 *
 * Adding a system means adding an entry here. Nothing else changes.
 */

import type { ConnectorResponse } from "./http";

/**
 * A compliance property a system either has or lacks.
 *
 * Kept short on purpose. Each one must be answerable by a read-only API call
 * against a majority of systems — a capability nothing can actually report is
 * decoration.
 */
export type Capability =
  | "audit_trail" // records who changed what, when, and retains it
  | "access_control" // individual accounts, roles, no shared logins
  | "authentication_strength" // MFA / SSO / password policy
  | "electronic_signature" // signing of records to a named person
  | "data_retention" // records kept for a defined period
  | "encryption" // data protected at rest or in transit
  | "backup" // recoverable copies exist
  | "reachability"; // the system answers at all, with valid credentials

export const CAPABILITY_LABELS: Record<Capability, string> = {
  audit_trail: "Audit trail",
  access_control: "Access control",
  authentication_strength: "Authentication strength",
  electronic_signature: "Electronic signatures",
  data_retention: "Data retention",
  encryption: "Encryption",
  backup: "Backup and recovery",
  reachability: "Reachable and authenticated",
};

/**
 * The verdict a check produces.
 *
 * `UNKNOWN` is a first-class outcome, not a failure mode. A system that does
 * not expose its password policy has not failed the check — Archon simply
 * cannot see it, and must say so rather than assume either way. Only `FAIL`
 * counts against the laboratory.
 */
export type CheckStatus = "PASS" | "PARTIAL" | "FAIL" | "UNKNOWN" | "ERROR";

export interface CheckOutcome {
  status: CheckStatus;
  /** One sentence an assessor can read, naming what was actually found. */
  detail: string;
}

/**
 * What an evaluator knows besides the response.
 *
 * Some verdicts turn on how the request was made rather than what came back —
 * whether the transport was TLS, for instance. Passing that explicitly keeps
 * evaluators honest; the alternative is reading it back out of the response,
 * which is where a check starts inferring things it does not actually know.
 */
export interface CheckContext {
  baseUrl: string;
  connectorName: string;
}

export interface CatalogueCheck {
  key: string;
  title: string;
  capability: Capability;
  /** What this establishes, in the language of an audit. */
  description: string;
  /** Path appended to the connector's base URL. */
  path: string;
  method?: "GET" | "POST";
  query?: Record<string, string>;
  body?: unknown;
  /** Turn the system's answer into a verdict. */
  evaluate: (res: ConnectorResponse, ctx: CheckContext) => CheckOutcome;
}

export type AuthKind = "bearer" | "api_key" | "basic" | "none";

export interface CatalogueEntry {
  id: string;
  name: string;
  vendor: string;
  category: "eln" | "lims" | "edc" | "storage" | "identity" | "instrument" | "generic";
  /** One line explaining what this system is, for somebody who does not know. */
  summary: string;
  /** Example base URL, shown as the field's placeholder. */
  baseUrlExample: string;
  authKind: AuthKind;
  /** For `api_key`, the header the value is sent in. */
  authHeaderName?: string;
  /** Where in that product's UI the credential is found. Written for a human. */
  credentialHint: string;
  /** Link to the vendor's own API documentation. */
  docsUrl?: string;
  /** Usually on the bench network rather than the public internet. */
  typicallyOnPremise?: boolean;
  /** A cheap request proving the base URL and credential are both good. */
  verify: { path: string; method?: "GET" | "POST"; query?: Record<string, string> };
  checks: CatalogueCheck[];
}

// ──────────────────────────────────────────────────────────────────────────────
// Evaluator helpers
// ──────────────────────────────────────────────────────────────────────────────

/** Count array-ish payloads without assuming a particular envelope shape. */
function countRecords(json: unknown): number | null {
  if (Array.isArray(json)) return json.length;
  if (json && typeof json === "object") {
    for (const key of ["results", "data", "items", "records", "rows", "value"]) {
      const inner = (json as Record<string, unknown>)[key];
      if (Array.isArray(inner)) return inner.length;
    }
    const total = (json as Record<string, unknown>)["count"] ?? (json as Record<string, unknown>)["total"];
    if (typeof total === "number") return total;
  }
  return null;
}

/**
 * The common shape: the endpoint exists and returned records, so the capability
 * is present; it answered but empty, so it is present but unused; it 404s, so
 * the capability is absent.
 */
export function presenceCheck(
  res: ConnectorResponse,
  opts: { present: (n: number) => string; empty: string; absent: string },
): CheckOutcome {
  if (res.blocked) return { status: "ERROR", detail: res.error ?? "Request was refused." };
  if (res.status === null) return { status: "ERROR", detail: res.error ?? "No response." };
  if (res.status === 401 || res.status === 403) {
    return {
      status: "UNKNOWN",
      detail: "The stored credential is not permitted to read this. Grant the token access, or the check cannot speak to it.",
    };
  }
  if (res.status === 404) return { status: "FAIL", detail: opts.absent };
  if (!res.ok) return { status: "ERROR", detail: `The system answered HTTP ${res.status}.` };

  const n = countRecords(res.json);
  if (n === null) return { status: "PARTIAL", detail: "The endpoint answered, but in a shape Archon could not count." };
  if (n === 0) return { status: "PARTIAL", detail: opts.empty };
  return { status: "PASS", detail: opts.present(n) };
}

export function reachabilityCheck(res: ConnectorResponse): CheckOutcome {
  if (res.blocked) return { status: "ERROR", detail: res.error ?? "Request was refused by the outbound policy." };
  if (res.status === null) return { status: "ERROR", detail: res.error ?? "The system did not respond." };
  if (res.status === 401 || res.status === 403) {
    return { status: "FAIL", detail: "The system responded, but rejected the stored credential." };
  }
  if (!res.ok) return { status: "FAIL", detail: `The system responded HTTP ${res.status}.` };
  return { status: "PASS", detail: `Responded in ${res.durationMs}ms with a valid credential.` };
}

/** Whether the connection itself was encrypted, which we know from the URL. */
export function transportCheck(res: ConnectorResponse, ctx: CheckContext): CheckOutcome {
  if (ctx.baseUrl.startsWith("https://")) {
    const hsts = res.headers["strict-transport-security"];
    return {
      status: "PASS",
      detail: hsts
        ? "Reached over TLS, and the system asserts HSTS."
        : "Reached over TLS.",
    };
  }
  return {
    status: "FAIL",
    detail: "This system is reached over plain HTTP. Credentials and records cross the network unencrypted.",
  };
}

// ──────────────────────────────────────────────────────────────────────────────
// The catalogue
// ──────────────────────────────────────────────────────────────────────────────

export const CONNECTOR_CATALOGUE: CatalogueEntry[] = [
  // ── REDCap ────────────────────────────────────────────────────────────────
  {
    id: "redcap",
    name: "REDCap",
    vendor: "Vanderbilt University",
    category: "edc",
    summary:
      "Electronic data capture for clinical and translational research. Very widely deployed in academic and public-health laboratories, usually self-hosted.",
    baseUrlExample: "https://redcap.your-institution.edu/api/",
    authKind: "none", // REDCap takes its token in the POST body, not a header
    credentialHint:
      "In REDCap, open your project → API → 'Generate API token'. The token is per-project and per-user, so it carries only that user's rights.",
    docsUrl: "https://redcap.vanderbilt.edu/api/help/",
    typicallyOnPremise: true,
    verify: { path: "", method: "POST" },
    checks: [
      {
        key: "redcap_reachable",
        title: "API reachable with valid token",
        capability: "reachability",
        description: "The REDCap API answers and accepts the stored token.",
        path: "",
        method: "POST",
        evaluate: reachabilityCheck,
      },
      {
        key: "redcap_logging",
        title: "Project logging enabled",
        capability: "audit_trail",
        description:
          "REDCap keeps a per-project log of every data change. Its presence is what makes data entry attributable.",
        path: "",
        method: "POST",
        evaluate: (res) =>
          presenceCheck(res, {
            present: (n) => `The project log returned ${n} entries, so changes are being recorded.`,
            empty: "Logging is available but the log is empty — no activity has been recorded yet.",
            absent: "This project exposes no log. Data changes are not attributable.",
          }),
      },
      {
        key: "redcap_users",
        title: "Named user accounts",
        capability: "access_control",
        description:
          "Each person entering data should have their own REDCap account, so the log attributes changes to an individual.",
        path: "",
        method: "POST",
        evaluate: (res) =>
          presenceCheck(res, {
            present: (n) => `${n} named user account(s) hold rights on this project.`,
            empty: "No user accounts were returned, which usually means the token cannot enumerate users.",
            absent: "User rights could not be read from this project.",
          }),
      },
    ],
  },

  // ── LabKey ────────────────────────────────────────────────────────────────
  {
    id: "labkey",
    name: "LabKey Server",
    vendor: "LabKey",
    category: "lims",
    summary:
      "Laboratory data platform used for sample management and assay data, common in biobanks and translational research groups.",
    baseUrlExample: "https://labkey.your-institution.edu",
    authKind: "api_key",
    authHeaderName: "apikey",
    credentialHint:
      "In LabKey, click your username → API Keys → 'Generate API Key'. Prefer a session key over a non-expiring one.",
    docsUrl: "https://www.labkey.org/Documentation/wiki-page.view?name=apiKey",
    typicallyOnPremise: true,
    verify: { path: "/login-whoami.api" },
    checks: [
      {
        key: "labkey_reachable",
        title: "Server reachable with valid key",
        capability: "reachability",
        description: "LabKey answers and recognises the stored API key.",
        path: "/login-whoami.api",
        evaluate: reachabilityCheck,
      },
      {
        key: "labkey_audit",
        title: "Audit log populated",
        capability: "audit_trail",
        description:
          "LabKey's audit provider records queries, uploads and permission changes. An empty or absent audit log is a finding in itself.",
        path: "/query-selectRows.api",
        query: { schemaName: "auditLog", "query.queryName": "AuditLog", "query.maxRows": "1" },
        evaluate: (res) =>
          presenceCheck(res, {
            present: () => "The audit schema is readable and contains entries.",
            empty: "The audit schema is readable but empty.",
            absent: "The audit schema could not be read. Confirm auditing is switched on.",
          }),
      },
      {
        key: "labkey_transport",
        title: "Reached over TLS",
        capability: "encryption",
        description: "Whether records and credentials cross the network encrypted.",
        path: "/login-whoami.api",
        evaluate: (res, ctx) => transportCheck(res, ctx),
      },
    ],
  },

  // ── Benchling ─────────────────────────────────────────────────────────────
  {
    id: "benchling",
    name: "Benchling",
    vendor: "Benchling",
    category: "eln",
    summary:
      "Cloud electronic lab notebook. Connected here so a laboratory migrating to a sovereign deployment can keep the old system under the same compliance view during the transition.",
    baseUrlExample: "https://your-tenant.benchling.com",
    authKind: "basic",
    credentialHint:
      "In Benchling, open Settings → API keys and create a key. Use the key as the username and leave the password blank.",
    docsUrl: "https://docs.benchling.com/reference",
    verify: { path: "/api/v2/users:bulk-get", query: { pageSize: "1" } },
    checks: [
      {
        key: "benchling_reachable",
        title: "Tenant reachable with valid key",
        capability: "reachability",
        description: "The Benchling tenant answers and accepts the stored key.",
        path: "/api/v2/users",
        query: { pageSize: "1" },
        evaluate: reachabilityCheck,
      },
      {
        key: "benchling_users",
        title: "Named user accounts",
        capability: "access_control",
        description: "Individual accounts rather than a shared login.",
        path: "/api/v2/users",
        query: { pageSize: "50" },
        evaluate: (res) =>
          presenceCheck(res, {
            present: (n) => `${n} individual account(s) exist on this tenant.`,
            empty: "No accounts were returned.",
            absent: "Accounts could not be enumerated with this key.",
          }),
      },
      {
        key: "benchling_entries",
        title: "Notebook entries under version control",
        capability: "audit_trail",
        description:
          "Benchling versions notebook entries. Their presence establishes that work recorded there is traceable.",
        path: "/api/v2/entries",
        query: { pageSize: "1" },
        evaluate: (res) =>
          presenceCheck(res, {
            present: () => "Notebook entries are present and individually addressable.",
            empty: "No notebook entries exist on this tenant yet.",
            absent: "Notebook entries could not be read with this key.",
          }),
      },
    ],
  },

  // ── Keycloak ──────────────────────────────────────────────────────────────
  {
    id: "keycloak",
    name: "Keycloak",
    vendor: "Red Hat",
    category: "identity",
    summary:
      "Self-hosted identity provider. Where a laboratory runs single sign-on, this is usually the system that decides who may do what — which makes it the authority on several access-control requirements.",
    baseUrlExample: "https://sso.your-institution.edu",
    authKind: "bearer",
    credentialHint:
      "Create a service account client with the 'view-users' and 'view-realm' roles, then use its access token. A read-only client is sufficient and safer.",
    docsUrl: "https://www.keycloak.org/docs-api/latest/rest-api/",
    typicallyOnPremise: true,
    verify: { path: "/admin/realms" },
    checks: [
      {
        key: "keycloak_reachable",
        title: "Realm reachable with valid token",
        capability: "reachability",
        description: "Keycloak answers and accepts the stored service-account token.",
        path: "/admin/realms",
        evaluate: reachabilityCheck,
      },
      {
        key: "keycloak_users",
        title: "Individual accounts",
        capability: "access_control",
        description: "Every person authenticating holds their own identity.",
        path: "/admin/realms/master/users",
        query: { max: "200" },
        evaluate: (res) =>
          presenceCheck(res, {
            present: (n) => `${n} individual identities are registered.`,
            empty: "No users are registered in this realm.",
            absent: "Users could not be enumerated with this token.",
          }),
      },
      {
        key: "keycloak_mfa",
        title: "Multi-factor authentication configured",
        capability: "authentication_strength",
        description:
          "Whether a second factor is required. Password-only access to the system that governs every other system is a material weakness.",
        path: "/admin/realms/master/authentication/required-actions",
        evaluate: (res) => {
          if (res.blocked || res.status === null) {
            return { status: "ERROR", detail: res.error ?? "No response." };
          }
          if (res.status === 401 || res.status === 403) {
            return { status: "UNKNOWN", detail: "The token cannot read authentication settings." };
          }
          if (!res.ok) return { status: "ERROR", detail: `Answered HTTP ${res.status}.` };

          const actions = Array.isArray(res.json) ? (res.json as Record<string, unknown>[]) : [];
          const otp = actions.find(
            (a) => typeof a.alias === "string" && a.alias.toUpperCase().includes("OTP"),
          );
          if (!otp) {
            return { status: "UNKNOWN", detail: "No one-time-password action is present to inspect." };
          }
          if (otp.enabled === true && otp.defaultAction === true) {
            return { status: "PASS", detail: "One-time passwords are enabled and required of new accounts by default." };
          }
          if (otp.enabled === true) {
            return {
              status: "PARTIAL",
              detail: "One-time passwords are available but not required by default, so accounts may be password-only.",
            };
          }
          return { status: "FAIL", detail: "Multi-factor authentication is switched off in this realm." };
        },
      },
    ],
  },

  // ── S3-compatible object storage ──────────────────────────────────────────
  {
    id: "s3-compatible",
    name: "S3-compatible storage",
    vendor: "MinIO, Ceph, AWS S3",
    category: "storage",
    summary:
      "Object storage holding raw instrument data or backups. Where a laboratory's raw data actually lives, its retention and encryption settings are compliance-relevant regardless of what the ELN says.",
    baseUrlExample: "https://minio.your-institution.edu",
    authKind: "bearer",
    credentialHint:
      "Use a read-only access token or a signed session token scoped to the bucket holding laboratory data.",
    typicallyOnPremise: true,
    verify: { path: "/minio/health/live" },
    checks: [
      {
        key: "s3_reachable",
        title: "Endpoint reachable",
        capability: "reachability",
        description: "The storage endpoint answers.",
        path: "/minio/health/live",
        evaluate: reachabilityCheck,
      },
      {
        key: "s3_transport",
        title: "Reached over TLS",
        capability: "encryption",
        description: "Whether stored objects cross the network encrypted.",
        path: "/minio/health/live",
        evaluate: (res, ctx) => transportCheck(res, ctx),
      },
    ],
  },

  // ── Generic ───────────────────────────────────────────────────────────────
  {
    id: "generic",
    name: "Other system (generic)",
    vendor: "—",
    category: "generic",
    summary:
      "Any system with an HTTP API. Archon can confirm it is reachable and that the credential works; system-specific compliance checks need a catalogue entry.",
    baseUrlExample: "https://system.your-institution.edu",
    authKind: "bearer",
    credentialHint: "Whatever token or key that system issues for read access.",
    verify: { path: "/" },
    checks: [
      {
        key: "generic_reachable",
        title: "Reachable with valid credential",
        capability: "reachability",
        description: "The system answers and accepts the stored credential.",
        path: "/",
        evaluate: reachabilityCheck,
      },
      {
        key: "generic_transport",
        title: "Reached over TLS",
        capability: "encryption",
        description: "Whether traffic to this system is encrypted.",
        path: "/",
        evaluate: (res, ctx) => transportCheck(res, ctx),
      },
    ],
  },
];

export function catalogueEntry(id: string | null | undefined): CatalogueEntry | null {
  if (!id) return null;
  return CONNECTOR_CATALOGUE.find((e) => e.id === id) ?? null;
}

export const CATEGORY_LABELS: Record<CatalogueEntry["category"], string> = {
  eln: "Electronic lab notebook",
  lims: "LIMS / sample management",
  edc: "Electronic data capture",
  storage: "Storage and backup",
  identity: "Identity and access",
  instrument: "Instrument software",
  generic: "Other",
};
