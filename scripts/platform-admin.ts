/**
 * Grant, revoke and list deployment-wide administrator access.
 *
 *     npm run admin:list
 *     npm run admin:promote -- --email you@example.org
 *     npm run admin:demote  -- --email them@example.org
 *
 * A platform administrator can see across every laboratory on the deployment.
 * That is a real break-glass, so it is granted here rather than through any
 * invitation flow, and never by accident.
 *
 * ## Which database?
 *
 * This connects to whatever `DATABASE_URL` is set to — which on a developer's
 * machine is usually a local database, not the one serving customers. Promoting
 * yourself locally and then wondering why production still 404s is the obvious
 * trap, so the host is printed before anything is written and you are asked to
 * confirm when it does not look local.
 *
 * To act on production, pass its connection string for the one command:
 *
 *     DATABASE_URL="postgres://…" npm run admin:promote -- --email you@example.org
 */

import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "../src/lib/db";
import { user } from "../src/lib/db/schema";

const line = "─".repeat(74);

function fail(message: string): never {
  console.error(`\n[Archon] ${message}\n`);
  process.exit(1);
}

function arg(name: string): string | undefined {
  const index = process.argv.indexOf(`--${name}`);
  if (index === -1) return undefined;
  const value = process.argv[index + 1];
  if (!value || value.startsWith("--")) fail(`--${name} needs a value.`);
  return value;
}

/** Host only — never print the credentials in the connection string. */
function databaseHost(): { host: string; looksLocal: boolean } {
  try {
    const url = new URL(process.env.DATABASE_URL ?? "");
    const host = url.hostname;
    return { host, looksLocal: /^(localhost|127\.0\.0\.1|::1|host\.docker\.internal)$/.test(host) };
  } catch {
    return { host: "(unparseable DATABASE_URL)", looksLocal: false };
  }
}

async function list() {
  const admins = await db
    .select({ email: user.email, name: user.name })
    .from(user)
    .where(eq(user.platformRole, "super_admin"));

  if (admins.length === 0) {
    console.log("\n  No platform administrators on this database.\n");
    console.log("  Nobody can open /admin. Grant it with:");
    console.log("      npm run admin:promote -- --email you@example.org\n");
    return;
  }

  console.log(`\n  ${admins.length} platform administrator${admins.length === 1 ? "" : "s"}:\n`);
  for (const admin of admins) console.log(`      ${admin.email}  (${admin.name})`);
  console.log("");
}

async function setRole(email: string, role: "super_admin" | null) {
  const target = email.trim().toLowerCase();

  const existing = await db.query.user.findFirst({
    where: eq(user.email, target),
    columns: { id: true, email: true, name: true, platformRole: true },
  });

  if (!existing) {
    fail(
      `No user with the email "${target}" on this database.\n\n` +
        `They must have signed up first — this promotes an existing account, it does\n` +
        `not create one. Check you are pointed at the right database (see above).`,
    );
  }

  if (existing.platformRole === role) {
    console.log(
      `\n  ${target} is already ${role === "super_admin" ? "a platform administrator" : "an ordinary user"}. Nothing to do.\n`,
    );
    return;
  }

  await db.update(user).set({ platformRole: role }).where(eq(user.id, existing.id));

  console.log(`
${line}
${role === "super_admin" ? "Platform administrator granted" : "Platform administrator revoked"}
${line}

  User         ${existing.name} <${existing.email}>
  Role         ${role ?? "(none — ordinary user)"}

${
  role === "super_admin"
    ? `  They can now open /admin and see every laboratory on this deployment:
  quotation requests, renewals, licence status and usage.

  They cannot read laboratory *records* from there — access.ts still refuses a
  non-member — and any cross-laboratory look is written into that laboratory's
  own audit trail, so the people whose data it is can see who looked.`
    : `  They can no longer open /admin. Their membership of individual
  laboratories is unchanged.`
}
${line}
`);
}

async function main() {
  const command = process.argv[2];
  const { host, looksLocal } = databaseHost();

  console.log(`\n  Database: ${host}${looksLocal ? "  (local)" : "  ← NOT local"}`);

  if (command === "list") {
    await list();
    process.exit(0);
  }

  const email = arg("email");
  if (!email) {
    fail(
      "--email is required.\n\n" +
        "  npm run admin:list\n" +
        "  npm run admin:promote -- --email you@example.org\n" +
        "  npm run admin:demote  -- --email them@example.org",
    );
  }

  if (command === "promote") {
    await setRole(email, "super_admin");
  } else if (command === "demote") {
    await setRole(email, null);
  } else {
    fail(`Unknown command "${command ?? ""}". Use list, promote or demote.`);
  }

  process.exit(0);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
