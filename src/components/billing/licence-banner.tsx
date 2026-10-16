import Link from "next/link";
import { IconLock, IconClock, IconAlertTriangle } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/src/lib/utils";
import { TIER_LABELS, TRIAL_DAYS, type Entitlements } from "@/src/lib/licence/types";

/**
 * The state of this laboratory's licence, said once, at the top of every page.
 *
 * Three things it has to get right:
 *
 *   1. **A read-only laboratory must never wonder whether its data is gone.**
 *      The first clause of the message is what still works, not what stopped.
 *      This is the single most important sentence in the product's commercial
 *      surface: a laboratory that believes its records are held hostage does
 *      not renew, it exports and leaves, and it tells other laboratories.
 *   2. **It must not nag a laboratory that is fine.** Nothing renders while a
 *      licence is current and more than 30 days from expiry.
 *   3. **It must say who can act.** A technician cannot install a licence, so
 *      telling them to go to Settings → Billing wastes their time; they are
 *      told who to ask instead.
 */
export function LicenceBanner({
  entitlements,
  orgSlug,
  isAdmin,
}: {
  entitlements: Entitlements;
  orgSlug: string;
  isAdmin: boolean;
}) {
  const daysLeft = (date: Date | null) =>
    date ? Math.max(0, Math.ceil((date.getTime() - Date.now()) / 86_400_000)) : 0;

  // ── Read-only: no licence, or one that has lapsed past its grace ──────────
  if (entitlements.readOnly) {
    const everHadOne = entitlements.source !== "none";
    const wasTrial = entitlements.source === "trial";

    return (
      <Bar tone="stop" icon={<IconLock className="size-4" />}>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {wasTrial
              ? `Your ${TRIAL_DAYS}-day evaluation has ended — this laboratory is read-only`
              : everHadOne
                ? "This laboratory's licence has lapsed — its records are read-only"
                : "This laboratory has no licence — its records are read-only"}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Everything already recorded stays readable, searchable and exportable, including the
            audit trail and signatures. Recording new work needs a current licence.
          </p>
        </div>
        <Action orgSlug={orgSlug} isAdmin={isAdmin} label="View plans" />
      </Bar>
    );
  }

  // ── Past expiry, still working, counting down ─────────────────────────────
  if (entitlements.inGrace) {
    const days = daysLeft(entitlements.graceEndsAt);
    return (
      <Bar tone="warn" icon={<IconAlertTriangle className="size-4" />}>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            Your licence expired — {days} {days === 1 ? "day" : "days"} of grace left
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Everything still works. If the renewal is already with your finance office, you can
            ignore this; after the grace period the laboratory becomes read-only.
          </p>
        </div>
        <Action orgSlug={orgSlug} isAdmin={isAdmin} label="Renew" />
      </Bar>
    );
  }

  // ── A trial or a licence approaching its end ──────────────────────────────
  if (entitlements.expiringSoon && entitlements.expiresAt) {
    const days = daysLeft(entitlements.expiresAt);
    const isTrial = entitlements.source === "trial";

    return (
      <Bar tone="info" icon={<IconClock className="size-4" />}>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">
            {isTrial
              ? `${days} ${days === 1 ? "day" : "days"} left of your evaluation`
              : `Your ${TIER_LABELS[entitlements.tier]} licence expires in ${days} ${
                  days === 1 ? "day" : "days"
                }`}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {isTrial
              ? "Institutional purchase orders take longer than this, so it is worth asking for the invoice now rather than at the end."
              : "Renewals are invoiced; a purchase order raised now avoids a gap."}
          </p>
        </div>
        <Action orgSlug={orgSlug} isAdmin={isAdmin} label={isTrial ? "See plans" : "Renew"} />
      </Bar>
    );
  }

  return null;
}

function Bar({
  tone,
  icon,
  children,
}: {
  tone: "stop" | "warn" | "info";
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex flex-wrap items-start gap-3 border-b px-4 py-3 sm:px-6",
        tone === "stop" && "border-destructive/20 bg-destructive/5",
        tone === "warn" && "border-amber-500/20 bg-amber-500/5",
        tone === "info" && "border-primary/15 bg-primary/5",
      )}
    >
      <span
        className={cn(
          "mt-0.5 shrink-0",
          tone === "stop" && "text-destructive",
          tone === "warn" && "text-amber-600",
          tone === "info" && "text-primary",
        )}
      >
        {icon}
      </span>
      {children}
    </div>
  );
}

function Action({
  orgSlug,
  isAdmin,
  label,
}: {
  orgSlug: string;
  isAdmin: boolean;
  label: string;
}) {
  if (!isAdmin) {
    return (
      <p className="text-sm text-muted-foreground">
        An owner or administrator of this laboratory can arrange a licence.
      </p>
    );
  }

  return (
    <Button asChild size="sm" variant="outline" className="shrink-0 bg-background">
      <Link href={`/${orgSlug}/settings/billing`}>{label}</Link>
    </Button>
  );
}
