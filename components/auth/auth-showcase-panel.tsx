import { IconServerCog, IconFingerprint, IconShieldCheck } from "@tabler/icons-react";

const POINTS = [
  {
    icon: IconServerCog,
    title: "Runs on your own infrastructure",
    body: "No managed cloud in between. Your records never leave hardware your lab controls.",
  },
  {
    icon: IconFingerprint,
    title: "Every change is chained and hashed",
    body: "Notebook entries, signatures and edits are sealed into a per-laboratory SHA-256 chain.",
  },
  {
    icon: IconShieldCheck,
    title: "Built for the assessment, not just the science",
    body: "Audit trail, evidence packs and accreditation tracking come from records you already keep.",
  },
];

/**
 * The dark panel beside the login/signup form.
 *
 * Replaces a stock illustration + generic tagline with the three things that
 * are actually true and specific about Archon, in the same voice as the
 * landing page: no invented claims, nothing that needs a caption to explain
 * what it's showing.
 */
export function AuthShowcasePanel() {
  return (
    <div className="relative hidden flex-col justify-center gap-10 bg-foreground px-12 py-12 text-background lg:flex dark:bg-card dark:text-foreground dark:border-l">
      <h2 className="max-w-sm text-2xl font-semibold text-balance">
        Records a laboratory controls, end to end.
      </h2>

      <ul className="flex flex-col gap-6">
        {POINTS.map(({ icon: Icon, title, body }) => (
          <li key={title} className="flex gap-3.5">
            <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-md bg-primary/15">
              <Icon className="size-4 text-primary" stroke={1.75} />
            </span>
            <div>
              <p className="text-sm font-medium">{title}</p>
              <p className="mt-1 text-sm text-background/60 dark:text-muted-foreground">{body}</p>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
