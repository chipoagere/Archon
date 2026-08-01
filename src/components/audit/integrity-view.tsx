"use client";

import * as React from "react";
import {
  IconLock,
  IconLockOpen,
  IconLoader2,
  IconRefresh,
  IconCopy,
  IconCheck,
  IconAlertTriangle,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { cn } from "@/src/lib/utils";
import { runIntegrityCheckAction } from "@/src/lib/actions/accreditation";
import type { ChainVerification } from "@/src/lib/audit/chain";

interface Props {
  orgSlug: string;
  initial: ChainVerification;
  canVerify: boolean;
}

const BREAK_LABEL: Record<string, string> = {
  HASH_MISMATCH: "Entry modified",
  BROKEN_LINK: "Chain link broken",
  MISSING_INDEX: "Entry removed",
  UNCHAINED_ENTRY: "Predates chaining",
};

export function IntegrityView({ orgSlug, initial, canVerify }: Props) {
  const [verification, setVerification] = React.useState(initial);
  const [running, setRunning] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const handleVerify = async () => {
    setRunning(true);
    try {
      const result = await runIntegrityCheckAction(orgSlug);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      const { verification: next } = result;
      setVerification(next);
      toast[next.valid ? "success" : "error"](
        next.valid
          ? `Audit trail verified — ${next.verifiedEntries.toLocaleString()} entries intact`
          : `Verification failed — ${next.breaks.length} break(s) found`,
      );
    } catch {
      toast.error("Verification could not be completed.");
    } finally {
      setRunning(false);
    }
  };

  const copyHead = async () => {
    if (!verification.head) return;
    await navigator.clipboard.writeText(verification.head);
    setCopied(true);
    toast.success("Chain head copied");
    setTimeout(() => setCopied(false), 2000);
  };

  // Entries that predate chaining are reported separately: they are not
  // evidence of tampering, only of a system upgraded mid-life.
  const tamperBreaks = verification.breaks.filter((b) => b.kind !== "UNCHAINED_ENTRY");
  const legacyCount = verification.breaks.length - tamperBreaks.length;
  const intact = tamperBreaks.length === 0;

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1200px] mx-auto w-full">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Audit trail integrity</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Every audit entry is chained to its predecessor with SHA-256. Re-computing the chain
            detects any record that has been altered, back-dated or removed &mdash; including by
            someone with direct database access.
          </p>
        </div>
        {canVerify && (
          <Button onClick={handleVerify} disabled={running} size="lg" className="gap-2">
            {running ? (
              <IconLoader2 className="size-4 animate-spin" />
            ) : (
              <IconRefresh className="size-4" />
            )}
            Re-verify now
          </Button>
        )}
      </div>

      <Card
        className={cn(
          "border-2",
          intact ? "border-emerald-500/30 bg-emerald-500/[0.03]" : "border-red-500/40 bg-red-500/[0.04]",
        )}
      >
        <CardContent className="py-6">
          <div className="flex flex-wrap items-start gap-4">
            <div
              className={cn(
                "flex size-12 shrink-0 items-center justify-center rounded-full",
                intact ? "bg-emerald-500/15 text-emerald-500" : "bg-red-500/15 text-red-500",
              )}
            >
              {intact ? <IconLock className="size-6" /> : <IconLockOpen className="size-6" />}
            </div>

            <div className="min-w-[280px] flex-1">
              <h2 className="text-lg font-semibold">
                {intact ? "The audit trail is intact." : "Integrity verification FAILED."}
              </h2>
              <p className="text-sm text-muted-foreground mt-1">
                {intact
                  ? `All ${verification.verifiedEntries.toLocaleString()} chained entries were re-hashed and every entry links correctly to its predecessor. No record has been altered or removed since it was written.`
                  : `${tamperBreaks.length} break(s) detected. Records may have been altered or removed outside the application. Each is listed below.`}
              </p>

              <div className="grid gap-4 sm:grid-cols-4 mt-5">
                <Metric label="Entries examined" value={verification.totalEntries.toLocaleString()} />
                <Metric label="Verified intact" value={verification.verifiedEntries.toLocaleString()} />
                <Metric
                  label="Breaks found"
                  value={tamperBreaks.length.toLocaleString()}
                  tone={tamperBreaks.length > 0 ? "bad" : "ok"}
                />
                <Metric
                  label="Chain length"
                  value={verification.headIndex ? `#${verification.headIndex.toLocaleString()}` : "—"}
                />
              </div>
            </div>
          </div>

          {verification.head && (
            <div className="mt-6 rounded-lg border bg-background/60 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium">Chain head</p>
                  <p className="text-sm text-muted-foreground mt-0.5">
                    The hash of the most recent entry. Record this externally &mdash; in minutes of a
                    management review, for example &mdash; and any later attempt to rewrite history
                    becomes provable.
                  </p>
                  <code className="mt-2 block break-all font-mono text-xs text-muted-foreground">
                    {verification.head}
                  </code>
                </div>
                <Button variant="outline" size="sm" onClick={copyHead} className="shrink-0 gap-1.5">
                  {copied ? <IconCheck className="size-3.5" /> : <IconCopy className="size-3.5" />}
                  Copy
                </Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {tamperBreaks.length > 0 && (
        <Card className="border-red-500/30">
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2 text-red-500">
              <IconAlertTriangle className="size-4" />
              Detected breaks
            </CardTitle>
            <CardDescription>
              Investigate each of these. A break means the database was modified outside Archon.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            {tamperBreaks.map((b, i) => (
              <div
                key={`${b.entryId}-${i}`}
                className="flex items-start gap-3 rounded-lg border border-red-500/20 bg-red-500/[0.04] px-4 py-3"
              >
                <Badge variant="outline" className="shrink-0 border-red-500/30 text-red-500 text-[10px]">
                  {BREAK_LABEL[b.kind] ?? b.kind}
                </Badge>
                <div className="min-w-0 flex-1">
                  <p className="text-sm">{b.detail}</p>
                  <p className="text-xs text-muted-foreground mt-1 font-mono">
                    Chain #{b.chainIndex ?? "—"}
                    {b.timestamp ? ` · ${new Date(b.timestamp).toISOString().slice(0, 19)}Z` : ""}
                    {b.entryId ? ` · ${b.entryId.slice(0, 8)}…` : ""}
                  </p>
                </div>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      {legacyCount > 0 && (
        <Card>
          <CardContent className="flex items-start gap-3 py-4">
            <IconAlertTriangle className="size-4 mt-0.5 shrink-0 text-muted-foreground" />
            <p className="text-sm text-muted-foreground">
              {legacyCount.toLocaleString()} entr{legacyCount === 1 ? "y" : "ies"} pre-date the
              introduction of chaining and carry no hash. They are retained and readable, but their
              integrity cannot be proven cryptographically. Everything written since chaining was
              enabled is covered.
            </p>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-base">How this works</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3 text-sm text-muted-foreground">
          <p>
            When an entry is written, Archon computes{" "}
            <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-xs text-foreground">
              SHA-256(previous entry hash + canonical entry content)
            </code>{" "}
            and stores it alongside the entry, together with the hash it chained from.
          </p>
          <p>
            Verification walks the chain from the first entry, recomputing each hash from the stored
            content. Editing a historical row changes its hash, so every subsequent link fails.
            Deleting a row leaves a gap in the sequence. Inserting a back-dated row cannot produce a
            valid chain without recomputing every hash after it &mdash; which is detectable against
            any chain head recorded earlier.
          </p>
          <p className="text-foreground">
            Period covered:{" "}
            {verification.firstEntryAt
              ? new Date(verification.firstEntryAt).toISOString().slice(0, 10)
              : "—"}{" "}
            to{" "}
            {verification.lastEntryAt
              ? new Date(verification.lastEntryAt).toISOString().slice(0, 10)
              : "—"}
            . Last verified {new Date(verification.checkedAt).toISOString().replace("T", " ").slice(0, 19)} UTC.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function Metric({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "ok" | "bad";
}) {
  return (
    <div>
      <div
        className={cn(
          "text-2xl font-bold tracking-tight tabular-nums",
          tone === "bad" && "text-red-500",
          tone === "ok" && "text-emerald-500",
        )}
      >
        {value}
      </div>
      <div className="text-xs text-muted-foreground mt-0.5">{label}</div>
    </div>
  );
}
