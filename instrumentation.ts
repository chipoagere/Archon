/**
 * Next.js startup hook.
 *
 * Runs once per server process, before the first request is served. This is
 * where background work that should exist because the application is running —
 * rather than because somebody configured it — gets started.
 */

export async function register() {
  // The edge runtime has no timers, no database driver and a different module
  // graph; importing the scheduler there would fail at build time.
  if (process.env.NEXT_RUNTIME !== "nodejs") return;

  const { startComplianceScheduler } = await import("@/src/lib/compliance/scheduler");
  startComplianceScheduler();
}
