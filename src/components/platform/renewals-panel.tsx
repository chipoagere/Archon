import Link from "next/link";
import { IconCalendarDollar, IconAlertTriangle } from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/src/lib/utils";
import type { UpcomingRenewal } from "@/src/lib/licence/renewals";

/**
 * The renewals list.
 *
 * This is the commercially important half of the renewal system. The reminder
 * emails prompt a laboratory to ask; this is what tells *us* to raise the
 * invoice — and an institutional renewal happens far more often because the
 * supplier raised it than because a quality manager remembered.
 *
 * Ordered by expiry rather than grouped by status, because the only question
 * being asked of this panel is "who do I need to invoice next".
 */
export function RenewalsPanel({ renewals }: { renewals: UpcomingRenewal[] }) {
  if (renewals.length === 0) {
    return (
      <section className="rounded-xl border p-5">
        <div className="flex items-center gap-2">
          <IconCalendarDollar className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold">Renewals</h2>
        </div>
        <p className="mt-2 text-sm text-muted-foreground">
          No licence expires in the next 90 days.
        </p>
      </section>
    );
  }

  const lapsed = renewals.filter((r) => r.expired);
  const soon = renewals.filter((r) => !r.expired && r.daysRemaining <= 30);

  return (
    <section className="rounded-xl border">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
        <div className="flex items-center gap-2">
          <IconCalendarDollar className="size-4 text-muted-foreground" />
          <h2 className="text-sm font-semibold">Renewals</h2>
          <Badge variant="outline" className="text-[10px]">
            {renewals.length} in 90 days
          </Badge>
        </div>

        {(lapsed.length > 0 || soon.length > 0) && (
          <div className="flex items-center gap-2 text-xs">
            <IconAlertTriangle className="size-3.5 text-amber-500" />
            <span className="text-muted-foreground">
              {lapsed.length > 0 && (
                <strong className="text-foreground">{lapsed.length} lapsed</strong>
              )}
              {lapsed.length > 0 && soon.length > 0 && " · "}
              {soon.length > 0 && <>{soon.length} within 30 days</>}
            </span>
          </div>
        )}
      </div>

      <ul className="divide-y">
        {renewals.map((renewal) => (
          <li
            key={renewal.organizationId}
            className="flex flex-wrap items-center justify-between gap-3 px-5 py-3"
          >
            <div className="min-w-0">
              <Link
                href={`/${renewal.organizationSlug}`}
                className="text-sm font-medium hover:underline"
              >
                {renewal.organizationName}
              </Link>
              <p className="mt-0.5 text-xs text-muted-foreground">
                {renewal.tierLabel}
                {renewal.reference ? ` · ${renewal.reference}` : ""}
                {/* Which reminders have gone out, so a chase-up call is not
                    made to somebody who has heard nothing, or made twice. */}
                {renewal.remindersSent.length > 0 &&
                  ` · reminded ${renewal.remindersSent
                    .map((m) => m.replace("T_", "T-").toLowerCase())
                    .join(", ")}`}
              </p>
            </div>

            <div className="text-right">
              <p
                className={cn(
                  "text-sm font-medium tabular-nums",
                  renewal.expired
                    ? "text-red-500"
                    : renewal.daysRemaining <= 30
                      ? "text-amber-500"
                      : "text-foreground",
                )}
              >
                {renewal.expired
                  ? `Lapsed ${Math.abs(renewal.daysRemaining)}d ago`
                  : `${renewal.daysRemaining}d`}
              </p>
              <p className="text-xs text-muted-foreground tabular-nums">
                {new Date(renewal.expiresAt).toISOString().slice(0, 10)}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
