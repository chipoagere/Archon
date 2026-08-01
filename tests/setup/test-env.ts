/**
 * Test environment bootstrap.
 *
 * `src/lib/db/index.ts` reads `DATABASE_URL` at module-load time, so the
 * redirect to the test database has to happen before any test file imports
 * anything that reaches the db client. Vitest runs `setupFiles` before the
 * test module graph is evaluated, which is why this lives here and not in a
 * `beforeAll`.
 *
 * The guard below is the important part. These tests DELETE rows and INSERT
 * 100k-row chains; pointing them at a development or production database would
 * be destructive. Rather than trusting the operator to set the variable, we
 * refuse to run unless the target is demonstrably not the app database.
 */

import "dotenv/config";

const DEFAULT_TEST_URL = "postgresql://postgres:postgres@localhost:5432/archon_test";

const appUrl = process.env.DATABASE_URL;
const testUrl = process.env.TEST_DATABASE_URL ?? DEFAULT_TEST_URL;

function databaseName(url: string): string {
  try {
    return new URL(url).pathname.replace(/^\//, "");
  } catch {
    return "";
  }
}

const testDb = databaseName(testUrl);

if (!testDb) {
  throw new Error(`TEST_DATABASE_URL is not a valid PostgreSQL URL: ${testUrl}`);
}

if (appUrl && databaseName(appUrl) === testDb) {
  throw new Error(
    `Refusing to run: TEST_DATABASE_URL points at "${testDb}", the same database as ` +
      `DATABASE_URL. These tests corrupt and delete audit rows. Point TEST_DATABASE_URL ` +
      `at a disposable database.`,
  );
}

if (!/test/i.test(testDb)) {
  throw new Error(
    `Refusing to run: test database "${testDb}" does not contain "test" in its name. ` +
      `This is a deliberate guard against pointing a destructive suite at real data.`,
  );
}

process.env.DATABASE_URL = testUrl;
