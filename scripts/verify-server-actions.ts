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
 */

import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

/** Any of these appearing in an action's code counts as an authorization check. */
const GUARDS = [
  // the chokepoint in src/lib/auth/access.ts
  "requireOrgAccess", "tryOrgAccess", "getOrgContext",
  "requireResourceAccess", "tryResourceAccess", "guardResource",
  "requireResearchAccess", "tryResearchAccess", "requireContribution",
  "requirePermission", "requireRole", "requireEntitlement", "hasEntitlement",
  // deployment-wide authority, src/lib/auth/platform.ts
  "requirePlatformAdmin", "tryPlatformAdmin",
  // session and API-key entry points
  "getSession", "authenticateApiRequest", "checkOrganizationMembership", "getMember",
  // module-local wrappers that call one of the above internally
  "requireAdmin", "requireLabAdmin", "requireMember",
  "requireNotebookWriteAccess", "guardDevice", "resolveOwnInvitation",
];

/** Deliberately unguarded, with the reason. Keep this list short. */
const ACCEPTED: Record<string, string> = {
  "src/lib/actions/connected-systems.ts:getCatalogueAction":
    "Returns the static connector catalogue. No secrets, no per-org state, no database read.",
  "src/lib/actions/signatures.ts:hashContent":
    "Pure SHA-256 of a caller-supplied string. Reads nothing and writes nothing.",
  "src/lib/actions/quotes.ts:submitQuoteRequestAction":
    "Deliberately public — a prospective customer has no account, and requiring one to ask " +
    "for a price would end the conversation. Carries its own defences instead of the " +
    "authorization chokepoint: per-IP rate limit, field length caps, a honeypot, and an " +
    "organizationId resolved from the session rather than taken from the caller. Writes only " +
    "to quote_request and reads nothing.",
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
    if (GUARDS.some((g) => action.code.includes(g))) continue;

    const key = `${rel}:${action.name}`;
    if (ACCEPTED[key]) {
      accepted.push(`${key} — ${ACCEPTED[key]}`);
      continue;
    }
    failures.push(`${rel}:${action.line}  ${action.name}()`);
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
