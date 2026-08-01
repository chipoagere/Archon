"use client";

import * as React from "react";
import Link from "next/link";
import { IconLock, IconCheck, IconArrowRight, IconSparkles } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/src/lib/utils";
import {
  FEATURE_DESCRIPTIONS,
  TIER_LABELS,
  TIER_FEATURES,
  type Feature,
  type Tier,
} from "@/src/lib/licence/types";

interface Props {
  orgSlug: string;
  feature: Feature;
  requiredTier: Tier;
  /** Shown behind the lock, blurred, so the value is visible but unusable. */
  children?: React.ReactNode;
  isAdmin: boolean;
}

/**
 * The locked state for a capability the organization's licence does not cover.
 *
 * Deliberately shows what the feature *is* rather than a bare "upgrade" wall.
 * A quality manager who can see the shape of the evidence pack understands the
 * offer; one who sees a padlock does not. The preview is inert and the
 * underlying data actions are separately gated server-side, so nothing real is
 * loaded here.
 */
export function FeaturePaywall({ orgSlug, feature, requiredTier, children, isAdmin }: Props) {
  const description = FEATURE_DESCRIPTIONS[feature];
  const included = TIER_FEATURES[requiredTier];

  return (
    <div className="relative">
      {children && (
        <div
          aria-hidden
          className="pointer-events-none select-none blur-[6px] opacity-40 saturate-50"
        >
          {children}
        </div>
      )}

      <div
        className={cn(
          "flex items-center justify-center p-6",
          children ? "absolute inset-0 bg-background/60 backdrop-blur-[2px]" : "",
        )}
      >
        <Card className="max-w-xl w-full border-2 shadow-lg">
          <CardContent className="p-8">
            <div className="flex size-11 items-center justify-center rounded-full bg-primary/10 text-primary">
              <IconLock className="size-5" />
            </div>

            <h2 className="text-xl font-semibold tracking-tight mt-4">{description.title}</h2>
            <p className="text-sm text-muted-foreground mt-2 leading-relaxed">
              {description.blurb}
            </p>

            <div className="mt-6 rounded-lg border bg-muted/30 p-4">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Included in {TIER_LABELS[requiredTier]}
              </p>
              <ul className="mt-3 space-y-2">
                {included.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm">
                    <IconCheck className="size-4 mt-0.5 shrink-0 text-emerald-500" />
                    <span>{FEATURE_DESCRIPTIONS[f].title}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              {isAdmin ? (
                <>
                  <Button asChild className="gap-2">
                    <Link href={`/${orgSlug}/settings/billing`}>
                      <IconSparkles className="size-4" />
                      View plans
                    </Link>
                  </Button>
                  <Button variant="outline" asChild className="gap-1.5">
                    <Link href="/pricing" target="_blank">
                      Compare tiers <IconArrowRight className="size-3.5" />
                    </Link>
                  </Button>
                </>
              ) : (
                <p className="text-sm text-muted-foreground">
                  Ask an owner or administrator of this laboratory to enable{" "}
                  {TIER_LABELS[requiredTier]}.
                </p>
              )}
            </div>

            <p className="text-xs text-muted-foreground mt-5 leading-relaxed">
              Your records, audit trail and electronic signatures are unaffected and remain fully
              available on every tier &mdash; including free. What a licence adds is the ability to
              assess and demonstrate compliance.
            </p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}

/**
 * Compact inline variant, for gating a single control inside an otherwise
 * usable page rather than a whole route.
 */
export function InlineUpgradeNotice({
  orgSlug,
  feature,
  requiredTier,
  isAdmin,
}: {
  orgSlug: string;
  feature: Feature;
  requiredTier: Tier;
  isAdmin: boolean;
}) {
  const description = FEATURE_DESCRIPTIONS[feature];

  return (
    <div className="flex flex-wrap items-center gap-3 rounded-lg border border-dashed bg-muted/30 px-4 py-3">
      <IconLock className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-[200px] flex-1">
        <p className="text-sm font-medium">{description.title}</p>
        <p className="text-sm text-muted-foreground">
          Available on {TIER_LABELS[requiredTier]}.
        </p>
      </div>
      {isAdmin && (
        <Button size="sm" variant="outline" asChild>
          <Link href={`/${orgSlug}/settings/billing`}>View plans</Link>
        </Button>
      )}
    </div>
  );
}
