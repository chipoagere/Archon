"use client";

import * as React from "react";
import Link from "next/link";
import { Bar, BarChart, CartesianGrid, XAxis } from "recharts";
import {
  IconBuildingHospital,
  IconUsers,
  IconUserPlus,
  IconFlask,
  IconNotebook,
  IconPlugConnected,
  IconAlertTriangle,
  IconSearch,
  IconExternalLink,
  IconShieldLock,
  IconArchive,
  IconInfoCircle,
} from "@tabler/icons-react";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  ChartConfig,
  ChartContainer,
  ChartTooltip,
  ChartTooltipContent,
} from "@/components/ui/chart";
import {
  Tooltip as InfoTooltip,
  TooltipContent as InfoTooltipContent,
  TooltipTrigger as InfoTooltipTrigger,
} from "@/components/ui/tooltip";
import type { LabSummary, PlatformTotals, SignupTrend } from "@/src/lib/db/queries/platform";
import { TIER_LABELS as LICENCE_TIER_LABELS } from "@/src/lib/licence/types";

const signupChartConfig = {
  count: { label: "New signups", color: "var(--chart-2)" },
} satisfies ChartConfig;

/**
 * The deployment view.
 *
 * Written for whoever runs Archon for a group of laboratories — a ministry, a
 * university, a reference network. Their question is not "what is in this
 * notebook" but "which of my sixty laboratories needs attention this week", so
 * the screen leads with the exceptions rather than with a directory.
 */

/** Re-exported rather than restated — see src/lib/licence/types.ts. */
const TIER_LABELS: Record<string, string> = LICENCE_TIER_LABELS;

function relativeTime(value: Date | string | null): string {
  if (!value) return "never";
  const seconds = Math.round((Date.now() - new Date(value).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(value).toLocaleDateString();
}

function scoreTone(score: number | null): string {
  if (score === null) return "text-muted-foreground";
  if (score >= 90) return "text-[var(--accent-green)]";
  if (score >= 60) return "text-[var(--accent-amber)]";
  return "text-[var(--accent-red)]";
}

function Stat({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof IconUsers;
  label: string;
  value: string | number;
  hint?: string;
}) {
  return (
    <Card className="shadow-none border-border">
      <CardContent className="p-4">
        <div className="flex items-center gap-3">
          <div className="p-2 rounded-md bg-muted shrink-0">
            <Icon className="h-4 w-4 text-muted-foreground" />
          </div>
          <div className="min-w-0">
            <p className="text-xl font-bold leading-none">{value}</p>
            <p className="text-xs text-muted-foreground mt-1 truncate">{label}</p>
            {hint && <p className="text-[11px] text-muted-foreground/70 mt-0.5">{hint}</p>}
          </div>
        </div>
      </CardContent>
    </Card>
  );
}

export function PlatformDashboard({
  labs,
  totals,
  signupTrend,
  adminName,
}: {
  labs: LabSummary[];
  totals: PlatformTotals;
  signupTrend: SignupTrend;
  adminName: string;
}) {
  const [query, setQuery] = React.useState("");
  const [tierFilter, setTierFilter] = React.useState<string>("all");

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    return labs.filter((lab) => {
      if (tierFilter !== "all" && lab.tier !== tierFilter) return false;
      if (!q) return true;
      return lab.name.toLowerCase().includes(q) || lab.slug.toLowerCase().includes(q);
    });
  }, [labs, query, tierFilter]);

  // The exceptions worth acting on, computed once and shown above the list.
  const needsAttention = React.useMemo(
    () => ({
      atLimit: labs.filter((l) => l.atLimit),
      neverSwept: labs.filter((l) => l.lastSweptAt === null),
      quiet: labs.filter(
        (l) =>
          l.lastActivityAt !== null &&
          Date.now() - new Date(l.lastActivityAt).getTime() > 30 * 24 * 60 * 60 * 1000,
      ),
    }),
    [labs],
  );

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5 animate-fade-up">
      <div className="flex items-start justify-between gap-4 flex-wrap">
        <div className="space-y-1">
          <div className="flex items-center gap-2">
            <IconShieldLock className="h-5 w-5 text-[var(--accent-purple)]" />
            <h1 className="text-3xl font-bold tracking-tight">Deployment</h1>
          </div>
          <p className="text-sm text-muted-foreground">
            Every laboratory on this installation. Signed in as {adminName}.
          </p>
        </div>
      </div>

      {/* A standing reminder of what this view is, and that it is not private. */}
      <div className="rounded-md border border-[var(--accent-purple)]/40 bg-[var(--accent-purple)]/5 px-4 py-2.5">
        <p className="text-xs text-muted-foreground">
          This view spans laboratories that have not invited you. It is read-only, and opening a
          laboratory&apos;s records writes an entry into <em>that laboratory&apos;s</em> audit
          trail, where its own people can see it.
        </p>
      </div>

      {/* Totals */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <Stat icon={IconBuildingHospital} label="Laboratories" value={totals.labs} />
        <Stat
          icon={IconUsers}
          label="People"
          value={totals.users}
          hint={signupTrend.last7Days > 0 ? `+${signupTrend.last7Days} this week` : undefined}
        />
        <Stat
          icon={IconFlask}
          label="Active researches"
          value={totals.activeResearches}
          hint={`${totals.archivedResearches} archived`}
        />
        <Stat icon={IconNotebook} label="Notebooks" value={totals.notebooks} />
        <Stat icon={IconFlask} label="Samples" value={totals.samples} />
        <Stat icon={IconPlugConnected} label="Connected systems" value={totals.connectedSystems} />
      </div>

      {/* Signups */}
      <Card className="py-0 shadow-none border-border overflow-hidden">
        <CardHeader className="flex flex-col items-stretch border-b p-0 sm:flex-row">
          <div className="flex flex-1 flex-col justify-center gap-1 px-4 py-3">
            <CardTitle className="text-sm font-semibold flex items-center gap-1.5">
              <IconUserPlus className="h-4 w-4 text-muted-foreground" />
              Signups
            </CardTitle>
            <CardDescription className="text-xs">
              Every account created on this deployment, by day. Counts only — no names, no emails.
            </CardDescription>
          </div>
          <div className="flex border-t sm:border-t-0 sm:border-l">
            {[
              { label: "Last 7 days", value: signupTrend.last7Days },
              { label: "Last 30 days", value: signupTrend.last30Days },
              { label: "All time", value: signupTrend.totalUsers },
            ].map((stat) => (
              <div
                key={stat.label}
                className="flex flex-1 flex-col justify-center gap-1 px-4 py-3 border-l first:border-l-0"
              >
                <span className="text-[10px] text-muted-foreground uppercase tracking-wider font-semibold">
                  {stat.label}
                </span>
                <span className="text-xl font-bold leading-none">{stat.value}</span>
              </div>
            ))}
          </div>
        </CardHeader>
        <CardContent className="px-2 pt-2 pb-3 sm:px-4 sm:pt-3 sm:pb-4">
          <ChartContainer config={signupChartConfig} className="aspect-auto h-[140px] w-full">
            <BarChart accessibilityLayer data={signupTrend.daily} margin={{ left: 4, right: 4, bottom: 0 }}>
              <CartesianGrid vertical={false} strokeDasharray="3 3" className="stroke-muted" />
              <XAxis
                dataKey="date"
                tickLine={false}
                axisLine={false}
                tickMargin={8}
                minTickGap={32}
                tickFormatter={(value) =>
                  new Date(value).toLocaleDateString("en-US", { month: "short", day: "numeric" })
                }
                tick={{ fontSize: 11 }}
                className="fill-muted-foreground"
              />
              <ChartTooltip
                content={
                  <ChartTooltipContent
                    className="w-[140px]"
                    nameKey="count"
                    labelFormatter={(value) =>
                      new Date(value).toLocaleDateString("en-US", {
                        month: "short",
                        day: "numeric",
                        year: "numeric",
                      })
                    }
                  />
                }
              />
              <Bar dataKey="count" fill="var(--color-count)" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ChartContainer>
        </CardContent>
      </Card>

      {/* Exceptions */}
      {(needsAttention.atLimit.length > 0 || needsAttention.neverSwept.length > 0) && (
        <div className="grid gap-3 md:grid-cols-2">
          {needsAttention.atLimit.length > 0 && (
            <div className="rounded-md border border-[var(--accent-amber)] bg-[var(--accent-amber)]/5 px-4 py-3">
              <div className="flex items-start gap-2">
                <IconAlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-[var(--accent-amber)]" />
                <div className="text-sm">
                  <p className="font-medium">
                    {needsAttention.atLimit.length} laborator
                    {needsAttention.atLimit.length === 1 ? "y is" : "ies are"} at their research
                    limit
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    {needsAttention.atLimit
                      .slice(0, 4)
                      .map((l) => l.name)
                      .join(", ")}
                    {needsAttention.atLimit.length > 4
                      ? ` and ${needsAttention.atLimit.length - 4} more`
                      : ""}
                    . They cannot open new work without archiving or upgrading.
                  </p>
                </div>
              </div>
            </div>
          )}

          {needsAttention.neverSwept.length > 0 && (
            <div className="rounded-md border border-border bg-muted/30 px-4 py-3">
              <div className="flex items-start gap-2">
                <IconAlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-muted-foreground" />
                <div className="text-sm">
                  <p className="font-medium">
                    {needsAttention.neverSwept.length} laborator
                    {needsAttention.neverSwept.length === 1 ? "y has" : "ies have"} never been
                    assessed
                  </p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    No compliance sweep has scored them, usually because they have not adopted a
                    standard from the library yet.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Filters */}
      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative flex-1 min-w-[220px] max-w-sm">
          <IconSearch className="absolute left-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Find a laboratory..."
            className="pl-8"
          />
        </div>
        {["all", "free", "pro", "max"].map((tier) => (
          <button
            key={tier}
            type="button"
            onClick={() => setTierFilter(tier)}
            className={`text-xs px-2.5 py-1.5 rounded-md border transition-colors ${
              tierFilter === tier
                ? "border-[var(--border-focus)] bg-muted text-foreground"
                : "border-border text-muted-foreground hover:text-foreground"
            }`}
          >
            {tier === "all" ? "All plans" : TIER_LABELS[tier]}
            {tier !== "all" && (
              <span className="ml-1.5 opacity-60">
                {totals.labsByTier[tier as "free" | "pro" | "max"]}
              </span>
            )}
          </button>
        ))}
      </div>

      {/* Laboratories */}
      {filtered.length === 0 ? (
        <div className="text-center py-16 text-muted-foreground">
          <IconBuildingHospital className="h-10 w-10 mx-auto mb-3 opacity-30" />
          <p className="text-sm">No laboratories match.</p>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {filtered.map((lab) => (
            <Card key={lab.id} className="shadow-none border-border">
              <CardContent className="p-4 space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <h3 className="text-sm font-semibold truncate">{lab.name}</h3>
                      <Badge variant="outline" className="text-[10px] px-1.5 py-0">
                        {TIER_LABELS[lab.tier]}
                      </Badge>
                      {lab.atLimit && (
                        <Badge
                          variant="outline"
                          className="text-[10px] px-1.5 py-0 text-[var(--accent-amber)] border-[var(--accent-amber)]"
                        >
                          At limit
                        </Badge>
                      )}
                    </div>
                    <p className="text-xs text-muted-foreground font-mono mt-0.5">/{lab.slug}</p>
                  </div>

                  <div className="text-right shrink-0">
                    <div className="flex items-center justify-end gap-1 text-[10px] text-muted-foreground">
                      Compliance
                      <InfoTooltip>
                        <InfoTooltipTrigger asChild>
                          <button type="button" className="hover:text-foreground">
                            <IconInfoCircle className="size-3" aria-label="What this score measures" />
                          </button>
                        </InfoTooltipTrigger>
                        <InfoTooltipContent className="max-w-64 text-wrap">
                          This laboratory&rsquo;s adopted frameworks&rsquo; requirements measured against the
                          evidence it has submitted, from its last compliance sweep — not an
                          overall-readiness score.
                        </InfoTooltipContent>
                      </InfoTooltip>
                    </div>
                    <p className={`text-lg font-bold leading-none ${scoreTone(lab.complianceScore)}`}>
                      {lab.complianceScore === null ? "—" : `${lab.complianceScore}%`}
                    </p>
                    <p className="text-[11px] text-muted-foreground mt-1">
                      {lab.lastSweptAt ? `swept ${relativeTime(lab.lastSweptAt)}` : "not assessed"}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-4 gap-2 text-center">
                  {[
                    { label: "People", value: lab.memberCount },
                    {
                      label: "Active",
                      value:
                        lab.researchLimit === null
                          ? `${lab.activeResearches}`
                          : `${lab.activeResearches}/${lab.researchLimit}`,
                    },
                    { label: "Samples", value: lab.sampleCount },
                    { label: "Systems", value: lab.connectedSystems },
                  ].map((stat) => (
                    <div key={stat.label} className="rounded border border-border py-1.5">
                      <p className="text-sm font-semibold leading-none">{stat.value}</p>
                      <p className="text-[10px] text-muted-foreground mt-1">{stat.label}</p>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="flex items-center gap-3">
                    <span className="inline-flex items-center gap-1">
                      <IconArchive className="h-3 w-3" />
                      {lab.archivedResearches} archived
                    </span>
                    <span>· active {relativeTime(lab.lastActivityAt)}</span>
                  </span>
                  <Link
                    href={`/${lab.slug}`}
                    className="text-[var(--accent-blue)] hover:underline inline-flex items-center gap-1"
                  >
                    Open
                    <IconExternalLink className="h-3 w-3" />
                  </Link>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
