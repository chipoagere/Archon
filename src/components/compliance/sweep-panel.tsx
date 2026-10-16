"use client";

import * as React from "react";
import {
  IconRadar,
  IconLoader2,
  IconArrowUpRight,
  IconArrowDownRight,
  IconMinus,
  IconPlugConnected,
  IconChevronDown,
  IconChevronUp,
  IconInfoCircle,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { runComplianceSweepAction } from "@/src/lib/actions/compliance-monitor";
import type { ComplianceScan } from "@/src/types";

/**
 * Continuous monitoring, shown as history rather than a single number.
 *
 * The score on its own says little — a laboratory at 84% is not obviously
 * better or worse run than one at 84% last month that has since slipped to 71%.
 * What an assessor asks is whether anything changed and whether anybody
 * noticed, so drift is given the prominence and the score is context around it.
 */

type Drift = {
  framework: string;
  key: string;
  title: string;
  from: string;
  to: string;
  evidence: string;
};

const STATE_LABEL: Record<string, string> = {
  SATISFIED: "Satisfied",
  MET: "Satisfied",
  PARTIAL: "Partial",
  NOT_SATISFIED: "Not satisfied",
  NOT_MET: "Not satisfied",
  MANUAL: "Awaiting attestation",
  NOT_ASSESSED: "Not assessed",
};

/** Rank states so a move can be called an improvement or a regression. */
const STATE_RANK: Record<string, number> = {
  NOT_SATISFIED: 0,
  NOT_MET: 0,
  MANUAL: 1,
  NOT_ASSESSED: 1,
  PARTIAL: 2,
  SATISFIED: 3,
  MET: 3,
};

function stateLabel(s: string): string {
  return STATE_LABEL[s] ?? s;
}

function driftDirection(d: Drift): "up" | "down" | "flat" {
  const from = STATE_RANK[d.from] ?? 1;
  const to = STATE_RANK[d.to] ?? 1;
  if (to > from) return "up";
  if (to < from) return "down";
  return "flat";
}

function relativeTime(value: Date | string): string {
  const then = new Date(value).getTime();
  const seconds = Math.round((Date.now() - then) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d ago`;
  return new Date(value).toLocaleDateString();
}

function scoreColor(score: number): string {
  if (score >= 90) return "text-[var(--accent-green)]";
  if (score >= 60) return "text-[var(--accent-amber)]";
  return "text-[var(--accent-red)]";
}

/**
 * Score history as a sparkline.
 *
 * Drawn oldest-to-newest left-to-right, which is the only order anybody reads a
 * trend in, and scaled to the observed range rather than 0–100 so a five-point
 * slide is visible instead of being flattened into a straight line.
 */
function Sparkline({ scores }: { scores: number[] }) {
  if (scores.length < 2) return null;

  const width = 120;
  const height = 32;
  const min = Math.min(...scores);
  const max = Math.max(...scores);
  const span = max - min || 1;

  const points = scores.map((s, i) => {
    const x = (i / (scores.length - 1)) * width;
    const y = height - ((s - min) / span) * (height - 4) - 2;
    return `${x.toFixed(1)},${y.toFixed(1)}`;
  });

  const last = scores[scores.length - 1];
  const first = scores[0];
  const stroke =
    last > first
      ? "var(--accent-green)"
      : last < first
        ? "var(--accent-red)"
        : "var(--accent-blue)";

  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      className="overflow-visible"
      role="img"
      aria-label={`Score trend across the last ${scores.length} sweeps, ${first}% to ${last}%`}
    >
      <polyline
        points={points.join(" ")}
        fill="none"
        stroke={stroke}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle
        cx={width}
        cy={height - ((last - min) / span) * (height - 4) - 2}
        r="2.5"
        fill={stroke}
      />
    </svg>
  );
}

function DriftRow({ drift }: { drift: Drift }) {
  const [open, setOpen] = React.useState(false);
  const direction = driftDirection(drift);

  const Icon =
    direction === "up"
      ? IconArrowUpRight
      : direction === "down"
        ? IconArrowDownRight
        : IconMinus;

  const tone =
    direction === "up"
      ? "text-[var(--accent-green)]"
      : direction === "down"
        ? "text-[var(--accent-red)]"
        : "text-muted-foreground";

  return (
    <div className="border-b border-border last:border-0">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="w-full flex items-start gap-3 py-2.5 text-left hover:bg-muted/40 px-2 -mx-2 rounded-sm transition-colors"
      >
        <Icon className={`h-4 w-4 mt-0.5 shrink-0 ${tone}`} />
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium truncate">{drift.title}</span>
            <Badge variant="outline" className="text-[10px] px-1.5 py-0 font-mono">
              {drift.framework}
            </Badge>
          </div>
          <p className="text-xs text-muted-foreground mt-0.5">
            {stateLabel(drift.from)} → <span className={tone}>{stateLabel(drift.to)}</span>
          </p>
        </div>
        {open ? (
          <IconChevronUp className="h-3.5 w-3.5 mt-1 shrink-0 text-muted-foreground" />
        ) : (
          <IconChevronDown className="h-3.5 w-3.5 mt-1 shrink-0 text-muted-foreground" />
        )}
      </button>
      {open && (
        <p className="text-xs text-muted-foreground whitespace-pre-wrap pb-3 pl-7 pr-2">
          {drift.evidence || "No evidence was recorded for this change."}
        </p>
      )}
    </div>
  );
}

export function SweepPanel({
  orgSlug,
  scans,
}: {
  orgSlug: string;
  scans: ComplianceScan[];
}) {
  const [isSweeping, setIsSweeping] = React.useState(false);

  const latest = scans[0] ?? null;
  const previous = scans[1] ?? null;
  const delta = latest && previous ? latest.overallScore - previous.overallScore : null;

  // Oldest first, so the sparkline reads left to right.
  const scoreHistory = React.useMemo(
    () => [...scans].reverse().map((s) => s.overallScore),
    [scans],
  );

  // Drift across the recent sweeps, newest first, capped so the panel stays a
  // summary rather than becoming a second audit log.
  const recentDrift = React.useMemo(() => {
    const rows: { scanId: string; at: Date; drift: Drift }[] = [];
    for (const scan of scans) {
      for (const d of (scan.drift as Drift[]) ?? []) {
        rows.push({ scanId: scan.id, at: new Date(scan.createdAt), drift: d });
      }
      if (rows.length >= 12) break;
    }
    return rows.slice(0, 12);
  }, [scans]);

  const handleSweep = async () => {
    setIsSweeping(true);
    try {
      const res = await runComplianceSweepAction(orgSlug);
      if (!res.success) {
        toast.error(res.error);
        return;
      }

      const { result } = res;
      if (result.drift.length > 0) {
        toast.success(
          `Sweep complete — ${result.overallScore}%, ${result.drift.length} requirement${
            result.drift.length === 1 ? "" : "s"
          } changed.`,
        );
      } else {
        toast.success(`Sweep complete — ${result.overallScore}%, nothing changed.`);
      }

      // Reload so the framework cards reflect the freshly written statuses.
      window.location.reload();
    } catch {
      toast.error("Compliance sweep failed");
    } finally {
      setIsSweeping(false);
    }
  };

  return (
    <Card className="shadow-none border-border">
      <CardContent className="p-4 space-y-4">
        {/* Header row */}
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-md bg-muted">
              <IconRadar className="h-5 w-5 text-muted-foreground" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold">Continuous monitoring</h2>
              <p className="text-xs text-muted-foreground">
                {latest
                  ? `Last swept ${relativeTime(latest.createdAt)} · ${latest.requirementCount} requirements across ${latest.frameworkCount} framework${latest.frameworkCount === 1 ? "" : "s"}`
                  : "No sweep has run yet. Run one to measure this laboratory against its adopted frameworks."}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-4">
            {latest && (
              <div className="flex items-center gap-3">
                <Sparkline scores={scoreHistory} />
                <div className="text-right">
                  <div className="flex items-center justify-end gap-1 text-[10px] text-muted-foreground">
                    Compliance
                    <Tooltip>
                      <TooltipTrigger asChild>
                        <button type="button" className="hover:text-foreground">
                          <IconInfoCircle className="size-3" aria-label="What this score measures" />
                        </button>
                      </TooltipTrigger>
                      <TooltipContent className="max-w-64 text-wrap">
                        Adopted frameworks&rsquo; requirements measured against submitted evidence, averaged
                        across every framework in this sweep — not the lab&rsquo;s overall readiness score.
                      </TooltipContent>
                    </Tooltip>
                  </div>
                  <p className={`text-2xl font-bold leading-none ${scoreColor(latest.overallScore)}`}>
                    {latest.overallScore}%
                  </p>
                  {delta !== null && (
                    <p className="text-xs text-muted-foreground mt-1">
                      {delta > 0 ? `+${delta}` : delta === 0 ? "no change" : delta} since last
                    </p>
                  )}
                </div>
              </div>
            )}
            <Button variant="outline" size="sm" onClick={handleSweep} disabled={isSweeping}>
              {isSweeping ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                  Sweeping...
                </>
              ) : (
                <>
                  <IconRadar className="h-4 w-4 mr-1" />
                  Run sweep
                </>
              )}
            </Button>
          </div>
        </div>

        {/* Counts */}
        {latest && (
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { label: "Satisfied", value: latest.satisfiedCount, tone: "text-[var(--accent-green)]" },
              { label: "Partial", value: latest.partialCount, tone: "text-[var(--accent-amber)]" },
              { label: "Not satisfied", value: latest.notSatisfiedCount, tone: "text-[var(--accent-red)]" },
              { label: "Awaiting attestation", value: latest.manualCount, tone: "text-muted-foreground" },
            ].map((stat) => (
              <div key={stat.label} className="rounded-md border border-border px-3 py-2">
                <p className={`text-lg font-semibold leading-none ${stat.tone}`}>{stat.value}</p>
                <p className="text-[11px] text-muted-foreground mt-1">{stat.label}</p>
              </div>
            ))}
          </div>
        )}

        {/* Drift — the part worth reading */}
        {latest && (
          <div>
            <div className="flex items-center justify-between mb-1">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Recent changes
              </h3>
              {latest.systemsProbed > 0 && (
                <Badge variant="outline" className="text-[10px] gap-1 px-1.5 py-0">
                  <IconPlugConnected className="h-3 w-3" />
                  {latest.systemsProbed} system{latest.systemsProbed === 1 ? "" : "s"} checked
                  {latest.systemsUnreachable > 0
                    ? ` · ${latest.systemsUnreachable} unreachable`
                    : ""}
                </Badge>
              )}
            </div>

            {recentDrift.length === 0 ? (
              <p className="text-xs text-muted-foreground py-2">
                Nothing has changed across the last {scans.length} sweep
                {scans.length === 1 ? "" : "s"}. A stable posture is the expected
                state; this list fills only when something moves.
              </p>
            ) : (
              <div className="mt-1">
                {recentDrift.map((row, i) => (
                  <DriftRow key={`${row.scanId}-${row.drift.key}-${i}`} drift={row.drift} />
                ))}
              </div>
            )}

            {latest.externalFailures > 0 && (
              <p className="text-[11px] text-muted-foreground mt-3 leading-relaxed">
                {latest.externalFailures} failing check
                {latest.externalFailures === 1 ? "" : "s"} in connected systems are reducing the
                requirements they bear on.
              </p>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
