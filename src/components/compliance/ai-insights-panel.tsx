"use client";

import * as React from "react";
import { IconSparkles, IconLoader2, IconInfoCircle, IconX } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { toast } from "sonner";
import {
  runAiComplianceScanAction,
  dismissAiFindingAction,
} from "@/src/lib/actions/compliance-ai";
import type { ComplianceAiFinding } from "@/src/types";

/**
 * AI compliance insights — advisory only.
 *
 * Deliberately separate from `SweepPanel`: that panel reports the score, which
 * this must never touch. Everything shown here is a suggestion for a human to
 * evaluate, not a measurement — see `ai-scan.ts` for why that line is drawn
 * where it is drawn.
 */

const SOURCE_LABEL: Record<string, string> = {
  sop: "SOP",
  protocol: "Protocol",
  nonconformity: "Nonconformity",
  attestation: "Attestation note",
};

const SEVERITY_ORDER: Record<string, number> = { high: 0, medium: 1, low: 2, info: 3 };

function severityVisual(severity: string): { tone: string; label: string } {
  switch (severity) {
    case "high":
      return { tone: "text-[var(--accent-red)] border-[var(--accent-red)]", label: "High" };
    case "medium":
      return { tone: "text-[var(--accent-amber)] border-[var(--accent-amber)]", label: "Medium" };
    case "low":
      return { tone: "text-muted-foreground", label: "Low" };
    default:
      return { tone: "text-muted-foreground", label: "Info" };
  }
}

function FindingRow({
  finding,
  orgSlug,
  onDismissed,
}: {
  finding: ComplianceAiFinding;
  orgSlug: string;
  onDismissed: (id: string) => void;
}) {
  const [busy, setBusy] = React.useState(false);
  const visual = severityVisual(finding.severity);

  const handleDismiss = async () => {
    setBusy(true);
    try {
      const res = await dismissAiFindingAction(orgSlug, finding.id);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      onDismissed(finding.id);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="border-b border-border last:border-0 py-2.5">
      <div className="flex items-start gap-3">
        <Badge variant="outline" className={`text-[10px] px-1.5 py-0 shrink-0 mt-0.5 ${visual.tone}`}>
          {visual.label}
        </Badge>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="text-sm font-medium">{finding.title}</span>
            <span className="text-[10px] text-muted-foreground">
              {SOURCE_LABEL[finding.sourceType] ?? finding.sourceType} · {finding.sourceLabel}
            </span>
          </div>
          <p className="text-xs text-muted-foreground mt-1 whitespace-pre-wrap">{finding.summary}</p>
          {finding.frameworkCodes.length > 0 && (
            <div className="flex items-center gap-1 flex-wrap mt-1.5">
              {finding.frameworkCodes.map((code) => (
                <Badge key={code} variant="outline" className="text-[10px] px-1.5 py-0 font-mono">
                  {code}
                </Badge>
              ))}
            </div>
          )}
        </div>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleDismiss}
          disabled={busy}
          className="shrink-0 text-muted-foreground"
          title="Dismiss"
        >
          {busy ? <IconLoader2 className="h-3.5 w-3.5 animate-spin" /> : <IconX className="h-3.5 w-3.5" />}
        </Button>
      </div>
    </div>
  );
}

export function AiInsightsPanel({
  orgSlug,
  findings: initialFindings,
  aiEnabled,
  aiMode,
  isAdmin,
}: {
  orgSlug: string;
  findings: ComplianceAiFinding[];
  aiEnabled: boolean;
  aiMode: "cloud" | "local" | "off";
  isAdmin: boolean;
}) {
  const [findings, setFindings] = React.useState(initialFindings);
  const [scanning, setScanning] = React.useState(false);

  const open = React.useMemo(
    () =>
      findings
        .filter((f) => f.status === "open")
        .sort((a, b) => (SEVERITY_ORDER[a.severity] ?? 9) - (SEVERITY_ORDER[b.severity] ?? 9)),
    [findings],
  );

  const handleScan = async () => {
    setScanning(true);
    try {
      const res = await runAiComplianceScanAction(orgSlug);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(
        res.findingsCount > 0
          ? `Reviewed ${res.itemsScanned} document(s) — ${res.findingsCount} concern(s) flagged.`
          : `Reviewed ${res.itemsScanned} document(s) — nothing flagged.`,
      );
      window.location.reload();
    } finally {
      setScanning(false);
    }
  };

  const handleDismissed = (id: string) => {
    setFindings((prev) => prev.map((f) => (f.id === id ? { ...f, status: "dismissed" } : f)));
  };

  if (!aiEnabled) {
    return (
      <Card className="shadow-none border-border border-dashed">
        <CardContent className="p-4 flex items-start gap-3">
          <div className="p-2 rounded-md bg-muted">
            <IconSparkles className="h-5 w-5 text-muted-foreground" />
          </div>
          <div className="space-y-1">
            <h2 className="text-sm font-semibold">AI insights</h2>
            <p className="text-xs text-muted-foreground max-w-xl">
              AI can review your SOPs, protocols, nonconformities and attestation notes for concerns
              worth a second look — advisory only, it never affects your readiness score. Configure
              the AI assistant in Settings to turn it on.
            </p>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className="shadow-none border-border">
      <CardContent className="p-4 space-y-3">
        <div className="flex items-start justify-between gap-4 flex-wrap">
          <div className="flex items-start gap-3">
            <div className="p-2 rounded-md bg-muted">
              <IconSparkles className="h-5 w-5 text-[var(--accent-blue)]" />
            </div>
            <div className="space-y-0.5">
              <h2 className="text-sm font-semibold">AI insights</h2>
              <p className="text-xs text-muted-foreground max-w-xl">
                AI-generated, advisory only — these never set a requirement&apos;s status or affect
                your score. Review each one and act on it, dismiss it, or leave it for later.
                {aiMode === "cloud" && " Scanning sends the content below to your configured cloud model."}
              </p>
            </div>
          </div>
          {isAdmin && (
            <Button variant="outline" size="sm" onClick={handleScan} disabled={scanning}>
              {scanning ? (
                <>
                  <IconLoader2 className="h-4 w-4 mr-1 animate-spin" />
                  Scanning...
                </>
              ) : (
                <>
                  <IconSparkles className="h-4 w-4 mr-1" />
                  Run AI scan
                </>
              )}
            </Button>
          )}
        </div>

        {open.length === 0 ? (
          <p className="text-xs text-muted-foreground py-2 flex items-center gap-1.5">
            <IconInfoCircle className="h-3.5 w-3.5 shrink-0" />
            No open findings. Run a scan to review your SOPs, protocols, nonconformities and
            attestation notes.
          </p>
        ) : (
          <div>
            {open.map((finding) => (
              <FindingRow key={finding.id} finding={finding} orgSlug={orgSlug} onDismissed={handleDismissed} />
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
