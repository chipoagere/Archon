/**
 * Cross-tenant isolation self-check.
 *
 *     npm run verify:isolation
 *
 * This is the test that guards the single most damaging class of bug in a
 * multi-tenant system of record: one laboratory reading another's data by
 * knowing an identifier.
 *
 * It builds two organizations with real rows, then asserts that resolving each
 * resource from the *wrong* organization fails. It exercises the same
 * `resolveResourceOrg` the application uses, so a regression in the ownership
 * chain is caught here rather than by a customer.
 *
 * Everything it creates is removed afterwards, including on failure.
 */

import "dotenv/config";
import { eq } from "drizzle-orm";
import { db } from "../src/lib/db";
import {
  organization,
  user as userTable,
  member,
  project,
  notebook,
  sample,
  sop,
  equipment,
  workflow,
} from "../src/lib/db/schema";
import { resolveResourceOrg, resourceBelongsToOrg } from "../src/lib/auth/access";

let pass = 0;
let fail = 0;

function check(name: string, condition: boolean, detail = "") {
  if (condition) {
    pass++;
    console.log(`  PASS  ${name}`);
  } else {
    fail++;
    console.log(`  FAIL  ${name}${detail ? "  " + detail : ""}`);
  }
}

const id = () => crypto.randomUUID();

const A = { org: id(), user: id(), member: id(), project: id(), notebook: id(), sample: id(), sop: id(), equipment: id(), workflow: id() };
const B = { org: id(), user: id(), member: id(), project: id(), notebook: id() };
const SUFFIX = Date.now();

async function seed() {
  await db.insert(userTable).values([
    { id: A.user, name: "Lab A User", email: `iso-a-${SUFFIX}@archon.test`, emailVerified: true },
    { id: B.user, name: "Lab B User", email: `iso-b-${SUFFIX}@archon.test`, emailVerified: true },
  ]);

  await db.insert(organization).values([
    { id: A.org, name: "Isolation Lab A", slug: `iso-a-${SUFFIX}`, createdAt: new Date() },
    { id: B.org, name: "Isolation Lab B", slug: `iso-b-${SUFFIX}`, createdAt: new Date() },
  ]);

  await db.insert(member).values([
    { id: A.member, organizationId: A.org, userId: A.user, role: "owner", createdAt: new Date() },
    { id: B.member, organizationId: B.org, userId: B.user, role: "owner", createdAt: new Date() },
  ]);

  await db.insert(project).values([
    { id: A.project, name: "Project A", organizationId: A.org, createdBy: A.user },
    { id: B.project, name: "Project B", organizationId: B.org, createdBy: B.user },
  ]);

  await db.insert(notebook).values([
    { id: A.notebook, title: "Entry A", type: "ENTRY", projectId: A.project, createdBy: A.user },
    { id: B.notebook, title: "Entry B", type: "ENTRY", projectId: B.project, createdBy: B.user },
  ]);

  await db.insert(workflow).values([
    { id: A.workflow, name: "Workflow A", organizationId: A.org, stages: [{ key: "intake", name: "Intake", order: 1 }] as never, createdBy: A.user },
  ]);

  await db.insert(sample).values([
    {
      id: A.sample,
      externalId: `SMP-A-${SUFFIX}`,
      projectId: A.project,
      workflowId: A.workflow,
      currentStage: "intake",
      createdBy: A.user,
    },
  ]);

  await db.insert(sop).values([
    { id: A.sop, title: "SOP A", organizationId: A.org, createdBy: A.user },
  ]);

  await db.insert(equipment).values([
    { id: A.equipment, name: "Instrument A", organizationId: A.org, createdBy: A.user },
  ]);
}

async function cleanup() {
  // Children first — foreign keys are restrictive by design.
  await db.delete(equipment).where(eq(equipment.id, A.equipment)).catch(() => {});
  await db.delete(sop).where(eq(sop.id, A.sop)).catch(() => {});
  await db.delete(sample).where(eq(sample.id, A.sample)).catch(() => {});
  await db.delete(workflow).where(eq(workflow.id, A.workflow)).catch(() => {});
  await db.delete(notebook).where(eq(notebook.id, A.notebook)).catch(() => {});
  await db.delete(notebook).where(eq(notebook.id, B.notebook)).catch(() => {});
  await db.delete(project).where(eq(project.id, A.project)).catch(() => {});
  await db.delete(project).where(eq(project.id, B.project)).catch(() => {});
  await db.delete(member).where(eq(member.id, A.member)).catch(() => {});
  await db.delete(member).where(eq(member.id, B.member)).catch(() => {});
  await db.delete(organization).where(eq(organization.id, A.org)).catch(() => {});
  await db.delete(organization).where(eq(organization.id, B.org)).catch(() => {});
  await db.delete(userTable).where(eq(userTable.id, A.user)).catch(() => {});
  await db.delete(userTable).where(eq(userTable.id, B.user)).catch(() => {});
}

async function main() {
  console.log("\nArchon — cross-tenant isolation self-check\n");

  await seed();

  // Ownership resolves to the correct organization.
  check("project resolves to its own org", (await resolveResourceOrg("project", A.project)) === A.org);
  check("notebook resolves through its project", (await resolveResourceOrg("notebook", A.notebook)) === A.org);
  check("sample resolves through its project", (await resolveResourceOrg("sample", A.sample)) === A.org);
  check("sop resolves directly", (await resolveResourceOrg("sop", A.sop)) === A.org);
  check("equipment resolves directly", (await resolveResourceOrg("equipment", A.equipment)) === A.org);

  // The tests that matter: B must not reach A's records.
  check(
    "lab B cannot claim lab A's project",
    !(await resourceBelongsToOrg("project", A.project, B.org)),
    "-- CROSS-TENANT READ POSSIBLE",
  );
  check(
    "lab B cannot claim lab A's notebook",
    !(await resourceBelongsToOrg("notebook", A.notebook, B.org)),
    "-- CROSS-TENANT READ POSSIBLE",
  );
  check(
    "lab B cannot claim lab A's sample",
    !(await resourceBelongsToOrg("sample", A.sample, B.org)),
    "-- CROSS-TENANT READ POSSIBLE",
  );
  check(
    "lab B cannot claim lab A's SOP",
    !(await resourceBelongsToOrg("sop", A.sop, B.org)),
    "-- CROSS-TENANT READ POSSIBLE",
  );
  check(
    "lab B cannot claim lab A's equipment",
    !(await resourceBelongsToOrg("equipment", A.equipment, B.org)),
    "-- CROSS-TENANT READ POSSIBLE",
  );

  // And the positive case still works.
  check("lab A can reach its own notebook", await resourceBelongsToOrg("notebook", A.notebook, A.org));
  check("lab B can reach its own notebook", await resourceBelongsToOrg("notebook", B.notebook, B.org));

  // A non-existent id resolves to nothing rather than throwing or matching.
  check("unknown id resolves to null", (await resolveResourceOrg("notebook", crypto.randomUUID())) === null);
  check("empty id resolves to null", (await resolveResourceOrg("notebook", "")) === null);
}

main()
  .then(async () => {
    await cleanup();
    console.log(`\n  ${pass} passed, ${fail} failed\n`);
    process.exit(fail > 0 ? 1 : 0);
  })
  .catch(async (error) => {
    console.error("\nSelf-check errored:", error);
    await cleanup();
    process.exit(1);
  });
