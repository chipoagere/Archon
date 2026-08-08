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

  // Serverless has no long-lived process to hold an interval. On Vercel this
  // hook runs per cold start, so an in-process scheduler would open a database
  // connection on every lambda and still never complete a sweep. Drive the
  // sweep from POST /api/compliance/monitor with a Vercel Cron instead.
  if (process.env.VERCEL) return;

  const { startComplianceScheduler } = await import("@/src/lib/compliance/scheduler");
  startComplianceScheduler();
}
