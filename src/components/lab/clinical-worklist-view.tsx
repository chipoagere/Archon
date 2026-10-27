"use client";

/**
 * The clinical worklist — every registered specimen, triage-ready.
 *
 * Distinct from the research sample list by design: a technologist clearing
 * today's requests needs a patient name, a critical count and a stage, not a
 * folder and an assignee.
 */

import Link from "next/link";
import { useRouter } from "next/navigation";
import * as React from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import {
  IconAlertTriangle,
  IconArrowRight,
  IconBan,
  IconFlask,
  IconLoader2,
  IconPlus,
  IconSearch,
  IconUser,
} from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { cn } from "@/src/lib/utils";
import type { WorklistRow } from "@/src/lib/db/queries/lab-results";
import { advanceSampleAction } from "@/src/lib/actions/samples";

export function ClinicalWorklistView({
  orgSlug,
  rows,
  summary,
  sampleTypes,
}: {
  orgSlug: string;
  rows: WorklistRow[];
  summary: { total: number; pending: number; critical: number; rejected: number };
  sampleTypes: { id: string; name: string }[];
}) {
  const router = useRouter();
  const [query, setQuery] = React.useState("");
  const [typeFilter, setTypeFilter] = React.useState<string | null>(null);
  const [pendingOnly, setPendingOnly] = React.useState(false);
  const [advancingId, setAdvancingId] = React.useState<string | null>(null);

  const advance = async (sampleId: string) => {
    setAdvancingId(sampleId);
    const result = await advanceSampleAction(sampleId, orgSlug);
    setAdvancingId(null);
    if ("error" in result && result.error) toast.error(result.error);
    else {
      toast.success("Moved to the next stage.");
      router.refresh();
    }
  };

  const filtered = rows.filter((row) => {
    if (typeFilter && row.sampleTypeId !== typeFilter) return false;
    if (pendingOnly && row.status === "COMPLETED") return false;
    if (!query.trim()) return true;
    const q = query.trim().toLowerCase();
    return (
      row.externalId.toLowerCase().includes(q) ||
      row.patientName?.toLowerCase().includes(q) ||
      row.hospitalNumber?.toLowerCase().includes(q)
    );
  });

  return (
    <div className="p-6 space-y-5 h-full flex flex-col">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Clinical worklist</h1>
          <p className="text-sm text-muted-foreground">
            Every specimen registered against a patient.
          </p>
        </div>
        <Button asChild className="gap-2">
          <Link href={`/${orgSlug}/clinical/register`}>
            <IconPlus className="h-4 w-4" />
            Register patient
          </Link>
        </Button>
      </div>

      <div className="flex gap-3 flex-wrap">
        <SummaryTile label="Total" value={summary.total} />
        <SummaryTile label="Pending" value={summary.pending} />
        <SummaryTile label="Critical" value={summary.critical} tone="critical" />
        <SummaryTile label="Rejected" value={summary.rejected} tone="muted" />
      </div>

      <div className="flex items-center gap-2 flex-wrap">
        <div className="relative w-full max-w-xs">
          <IconSearch className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
          <Input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Lab ID, patient name or hospital number"
            className="pl-8 h-9"
          />
        </div>
        <div className="flex gap-1.5 flex-wrap">
          <button
            onClick={() => setTypeFilter(null)}
            className={cn(
              "text-xs rounded-full border px-2.5 py-1",
              !typeFilter ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted",
            )}
          >
            All types
          </button>
          {sampleTypes.map((t) => (
            <button
              key={t.id}
              onClick={() => setTypeFilter(t.id)}
              className={cn(
                "text-xs rounded-full border px-2.5 py-1",
                typeFilter === t.id
                  ? "bg-primary text-primary-foreground border-primary"
                  : "hover:bg-muted",
              )}
            >
              {t.name}
            </button>
          ))}
        </div>
        <button
          onClick={() => setPendingOnly((v) => !v)}
          className={cn(
            "text-xs rounded-full border px-2.5 py-1 ml-auto",
            pendingOnly ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted",
          )}
        >
          Pending only
        </button>
      </div>

      <Card className="shadow-none flex-1 overflow-hidden">
        <CardContent className="p-0 overflow-y-auto h-full">
          {filtered.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <IconFlask className="h-7 w-7 mx-auto text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                {rows.length === 0 ? "No clinical samples registered yet." : "Nothing matches."}
              </p>
            </div>
          ) : (
            <div className="divide-y">
              {filtered.map((row) => (
                <div
                  key={row.sampleId}
                  role="button"
                  tabIndex={0}
                  onClick={() => router.push(`/${orgSlug}/clinical/samples/${row.sampleId}`)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      router.push(`/${orgSlug}/clinical/samples/${row.sampleId}`);
                    }
                  }}
                  className="flex w-full items-center gap-3 px-4 py-3 text-left hover:bg-muted/40 transition-colors cursor-pointer"
                >
                  <IconFlask className="h-4 w-4 text-muted-foreground shrink-0" />
                  <div className="w-36 shrink-0">
                    <p className="font-mono text-xs font-semibold">{row.externalId}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {row.sampleTypeName ?? "—"}
                    </p>
                  </div>
                  <div className="flex-1 min-w-0 flex items-center gap-1.5">
                    <IconUser className="h-3 w-3 text-muted-foreground shrink-0" />
                    <span className="text-sm truncate">{row.patientName}</span>
                    {row.hospitalNumber && (
                      <span className="text-[11px] text-muted-foreground shrink-0">
                        {row.hospitalNumber}
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-muted-foreground w-28 shrink-0 hidden sm:block">
                    {format(new Date(row.createdAt), "d MMM, HH:mm")}
                  </span>
                  <div className="flex items-center gap-1.5 shrink-0">
                    {row.status === "REJECTED" && (
                      <Badge variant="destructive" className="text-[10px] gap-1">
                        <IconBan className="h-2.5 w-2.5" />
                        Rejected
                      </Badge>
                    )}
                    {row.criticalCount > 0 && (
                      <Badge variant="destructive" className="text-[10px] gap-1">
                        <IconAlertTriangle className="h-2.5 w-2.5" />
                        {row.criticalCount} critical
                      </Badge>
                    )}
                    {row.status !== "REJECTED" && (
                      <Badge
                        variant={row.status === "COMPLETED" ? "default" : "secondary"}
                        className="text-[10px]"
                      >
                        {row.status === "COMPLETED" ? "Complete" : row.currentStage}
                      </Badge>
                    )}
                    {row.resultCount > 0 && (
                      <span className="text-[11px] text-muted-foreground w-16 text-right hidden md:block">
                        {row.resultCount} result{row.resultCount === 1 ? "" : "s"}
                      </span>
                    )}
                    {row.status !== "REJECTED" && row.status !== "COMPLETED" && (
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-6 gap-1 px-2 text-[11px]"
                        disabled={advancingId === row.sampleId}
                        onClick={(e) => {
                          e.stopPropagation();
                          advance(row.sampleId);
                        }}
                      >
                        {advancingId === row.sampleId ? (
                          <IconLoader2 className="h-3 w-3 animate-spin" />
                        ) : (
                          <IconArrowRight className="h-3 w-3" />
                        )}
                        Advance
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SummaryTile({
  label,
  value,
  tone = "default",
}: {
  label: string;
  value: number;
  tone?: "default" | "critical" | "muted";
}) {
  return (
    <div
      className={cn(
        "rounded-lg border px-4 py-2.5 min-w-[100px]",
        tone === "critical" && value > 0 && "border-destructive/40 bg-destructive/5",
      )}
    >
      <p
        className={cn(
          "text-xl font-bold tabular-nums",
          tone === "critical" && value > 0 && "text-destructive",
          tone === "muted" && "text-muted-foreground",
        )}
      >
        {value}
      </p>
      <p className="text-[11px] text-muted-foreground">{label}</p>
    </div>
  );
}
