"use client";

import * as React from "react";
import Link from "next/link";
import {
  IconCircleCheckFilled,
  IconCircle,
  IconX,
  IconArrowRight,
  IconSparkles,
  IconLock,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import { cn } from "@/src/lib/utils";
import { dismissOnboardingGuideAction } from "@/src/lib/actions/onboarding-guide";
import type { GuideState } from "@/src/lib/actions/onboarding-guide";

/**
 * First-run guide.
 *
 * Sequenced so the first three steps walk a new laboratory through the loop the
 * product exists for — record something, then sign it, then see that the record
 * is provably intact. The readiness step comes last because it is only
 * meaningful once there is data to assess, and it is where the value of a
 * licence becomes concrete rather than abstract.
 */
export function GettingStarted({
  orgSlug,
  guide,
}: {
  orgSlug: string;
  guide: GuideState;
}) {
  const [hidden, setHidden] = React.useState(false);
  const [busy, setBusy] = React.useState(false);

  if (guide.dismissed || hidden) return null;

  const dismiss = async () => {
    setBusy(true);
    // Hide immediately — waiting on a round trip to close a panel feels broken.
    setHidden(true);
    const result = await dismissOnboardingGuideAction(orgSlug);
    setBusy(false);
    if ("error" in result) {
      setHidden(false);
      toast.error(result.error);
      return;
    }
    toast.success("Guide hidden", {
      description: "You can bring it back from the help menu.",
    });
  };

  const pct = Math.round((guide.completed / Math.max(guide.total, 1)) * 100);
  const nextStep = guide.steps.find((s) => !s.done);

  return (
    <Card className="border-primary/25">
      <CardContent className="p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="font-semibold tracking-tight flex items-center gap-2">
              <IconSparkles className="size-4 text-primary" />
              {guide.finished ? "Your laboratory is set up" : "Getting started"}
            </h2>
            <p className="text-sm text-muted-foreground mt-1 max-w-xl">
              {guide.finished
                ? "Everything essential is in place. The remaining step shows how your records measure up against the standards you are assessed on."
                : "Seven short steps to a working, auditable laboratory record. Each one ticks itself when the work is actually done."}
            </p>
          </div>

          <Button
            variant="ghost"
            size="sm"
            onClick={dismiss}
            disabled={busy}
            aria-label="Hide the getting started guide"
            className="shrink-0"
          >
            <IconX className="size-4" />
          </Button>
        </div>

        <div className="flex items-center gap-3 mt-4">
          <Progress value={pct} className="h-1.5 flex-1" />
          <span className="text-xs text-muted-foreground tabular-nums shrink-0">
            {guide.completed} of {guide.total}
          </span>
        </div>

        <ol className="mt-4 space-y-1">
          {guide.steps.map((step) => {
            const isNext = step.key === nextStep?.key;

            return (
              <li key={step.key}>
                <div
                  className={cn(
                    "flex items-start gap-3 rounded-lg px-3 py-2.5 transition-colors",
                    isNext && "bg-muted/50",
                    step.done && "opacity-60",
                  )}
                >
                  {step.done ? (
                    <IconCircleCheckFilled className="size-4 mt-0.5 shrink-0 text-emerald-500" />
                  ) : step.licensed ? (
                    <IconLock className="size-4 mt-0.5 shrink-0 text-muted-foreground" />
                  ) : (
                    <IconCircle className="size-4 mt-0.5 shrink-0 text-muted-foreground/50" />
                  )}

                  <div className="min-w-0 flex-1">
                    <p className={cn("text-sm font-medium", step.done && "line-through")}>
                      {step.title}
                    </p>
                    {!step.done && (
                      <p className="text-sm text-muted-foreground mt-0.5">{step.description}</p>
                    )}
                  </div>

                  {!step.done && (
                    <Button
                      variant={isNext ? "default" : "ghost"}
                      size="sm"
                      asChild
                      className="shrink-0 gap-1.5"
                    >
                      <Link href={step.href}>
                        {step.cta}
                        <IconArrowRight className="size-3.5" />
                      </Link>
                    </Button>
                  )}
                </div>
              </li>
            );
          })}
        </ol>
      </CardContent>
    </Card>
  );
}
