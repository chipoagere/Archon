/**
 * Archon — server action exposure self-check.
 *
 * Every exported function in a `"use server"` module is a callable RPC
 * endpoint. Next.js assigns it an action id that ships in the client bundle,
 * and Archon has no middleware gating who may invoke one, so an exported helper
 * that "is only called internally" is in fact reachable by anyone who can reach
 * the site.
 *
 * That is not a hypothetical. The audit on 2026-08-08 found four such helpers,
 * including one that appended notebook history with a caller-supplied author id
 * and one that delivered webhook payloads signed with a laboratory's own HMAC
 * secret. Both looked like private functions and neither was.
 *
 * This script fails the build when an exported action's code never consults an
 * authorization guard. Anything genuinely safe to expose goes in ACCEPTED
 * below, with the reason written down — the point is that exposing something
 * becomes a decision somebody made on purpose.
 *
 * **Authentication is not authorization.** A 2026-09-11 audit found ~30
 * exported actions across a dozen files that called `getSession()` — proving
 * only that *some* signed-in user made the request — and then read, wrote or
 * deleted a tenant-owned record by a caller-supplied id with no check that the
 * record belonged to that user's organization. Every one of those actions
 * would have passed this script as written, because `getSession` sat in the
 * same GUARDS list as the real ownership checks. Two lists now: AUTH_ONLY
 * proves someone is logged in and, alone, is not enough to pass; AUTHORIZATION
 * proves that request may touch *this* record, and at least one of those is
 * required. Do not move `getSession` (or any future purely-authentication
 * check) into AUTHORIZATION — that is exactly the regression this rewrite
 * closes.
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

/**
 * Proves a request comes from a known, signed-in user. Necessary, but on its
 * own says nothing about whether that user may touch the specific record the
 * action is about to read or change — every action still needs at least one
 * AUTHORIZATION guard below.
 */
const AUTH_ONLY = ["getSession", "authenticateApiRequest"];

/**
 * Proves the caller may act on *this* organization, research, or resource —
 * not merely that they are someone. Any one of these is sufficient.
 */
const AUTHORIZATION = [
  // the chokepoint in src/lib/auth/access.ts
  "requireOrgAccess", "tryOrgAccess", "getOrgContext",
  "requireResourceAccess", "tryResourceAccess", "guardResource",
  "requireResearchAccess", "tryResearchAccess", "requireContribution",
  "requirePermission", "requireRole", "requireEntitlement", "hasEntitlement",
  // deployment-wide authority, src/lib/auth/platform.ts
  "requirePlatformAdmin", "tryPlatformAdmin",
  // membership checks scoped to a specific organization id
  "checkOrganizationMembership", "getMember",
  // module-local wrappers that call one of the above internally
  "requireAdmin", "requireLabAdmin", "requireMember",
  "requireNotebookWriteAccess", "guardDevice", "resolveOwnInvitation",
  "requireMonitoring",
];

/** Deliberately unguarded, with the reason. Keep this list short. */
const ACCEPTED: Record<string, string> = {
  "src/lib/actions/connected-systems.ts:getCatalogueAction":
    "Returns the static connector catalogue. No secrets, no per-org state, no database read.",
  "src/lib/actions/signatures.ts:hashContent":
    "Pure SHA-256 of a caller-supplied string. Reads nothing and writes nothing.",
  "src/actions/onboarding.ts:checkSlugAvailabilityAction":
    "Not tenant data — an existence oracle for the create-organization form. Session-gated only " +
    "to stop anonymous enumeration of which labs exist on a shared deployment; there is no " +
    "narrower org to check against.",
  "src/lib/actions/datasets.ts:logDataSetDownloadAction":
    "Writes only an audit entry (resourceType DATASET), and logAuditEvent itself now verifies " +
    "the caller belongs to the resolved organization before writing — see audit.ts. The actual " +
    "file bytes are served by app/api/files/[...path], which independently checks ownership.",
  "src/lib/actions/protocol-templates.ts:seedProtocolTemplatesAction":
    "Delegates every write to createProtocolTemplateAction, which derives the real organization " +
    "from orgSlug via tryOrgAccess and ignores whatever organizationId this function was passed.",
  "src/lib/actions/members.ts:acceptInvitationAction":
    "Checks that invite.email matches the signed-in user's *verified* email (session.user.emailVerified) " +
    "before granting the seat — not a call this script's text-matching recognizes, but a real " +
    "per-invitation check. Verification is required specifically because sign-up itself does not " +
    "require it; without this, anyone could claim an unverified email and accept invitations sent to it.",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (e.name.endsWith(".ts") || e.name.endsWith(".tsx")) out.push(p);
  }
  return out;
}

/**
 * Take each exported function's code as "from its declaration to the next
 * top-level export". Brace matching is unreliable here because destructured
 * parameters and multi-line return types both contain braces before the body.
 */
function actionsIn(src: string): { name: string; line: number; code: string }[] {
  const lines = src.split("\n");
  const marks: { name: string | null; start: number; isAsync: boolean }[] = [];

  lines.forEach((l, i) => {
    const fn = l.match(/^export\s+(async\s+)?function\s+(\w+)/);
    if (fn) marks.push({ name: fn[2], start: i, isAsync: !!fn[1] });
    else if (/^export\s+(const|type|interface|class)\s/.test(l)) {
      marks.push({ name: null, start: i, isAsync: false });
    }
  });

  const out: { name: string; line: number; code: string }[] = [];
  for (let k = 0; k < marks.length; k++) {
    const m = marks[k];
    if (!m.name || !m.isAsync) continue;
    const end = k + 1 < marks.length ? marks[k + 1].start : lines.length;
    out.push({ name: m.name, line: m.start + 1, code: lines.slice(m.start, end).join("\n") });
  }
  return out;
}

const files = [path.join(ROOT, "src"), path.join(ROOT, "app")]
  .flatMap((d) => walk(d));

const failures: string[] = [];
const accepted: string[] = [];
let modules = 0;
let total = 0;

for (const file of files) {
  const src = readFileSync(file, "utf8");
  if (!/^\s*["']use server["']/m.test(src.slice(0, 200))) continue;
  modules++;

  const rel = path.relative(ROOT, file).replace(/\\/g, "/");

  for (const action of actionsIn(src)) {
    total++;
    if (AUTHORIZATION.some((g) => action.code.includes(g))) continue;

    const key = `${rel}:${action.name}`;
    if (ACCEPTED[key]) {
      accepted.push(`${key} — ${ACCEPTED[key]}`);
      continue;
    }
    const authOnly = AUTH_ONLY.some((g) => action.code.includes(g));
    const note = authOnly
      ? "  (checks getSession only — authenticated, but never verifies the record belongs to the caller's org)"
      : "  (no guard at all)";
    failures.push(`${rel}:${action.line}  ${action.name}()${note}`);
  }
}

console.log("\nArchon — server action exposure self-check\n");
console.log(`  "use server" modules : ${modules}`);
console.log(`  exported actions     : ${total}`);
console.log(`  accepted unguarded   : ${accepted.length}`);
for (const a of accepted) console.log(`      - ${a}`);
console.log("");

if (failures.length > 0) {
  console.error(`  ${failures.length} UNGUARDED action(s) reachable over the network:\n`);
  for (const f of failures) console.error(`    FAIL  ${f}`);
  console.error(
    "\n  Each of these is callable by anyone who can reach the site.\n" +
      "  Either add an authorization guard, move the function to a module that is\n" +
      "  not \"use server\" if it is only ever called internally, or add it to\n" +
      "  ACCEPTED in this script with the reason it is safe.\n",
  );
  process.exit(1);
}

console.log(`  ${total - accepted.length} guarded, 0 unguarded — PASS\n`);
