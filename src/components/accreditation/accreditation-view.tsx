"use client";

import * as React from "react";
import Link from "next/link";
import {
  IconShieldCheck,
  IconShieldExclamation,
  IconAlertTriangle,
  IconCircleCheck,
  IconCircleDashed,
  IconFileText,
  IconLoader2,
  IconChevronRight,
  IconArrowRight,
  IconLock,
  IconDownload,
  IconServer,
  IconInfoCircle,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "@/components/ui/accordion";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { toast } from "sonner";
import { cn } from "@/src/lib/utils";
import { generateEvidencePackAction, getAnchorBundleAction } from "@/src/lib/actions/accreditation";
import type { OrgReadiness, RequirementAssessment, RequirementState } from "@/src/lib/compliance/readiness";
import type { getDeploymentReadiness } from "@/src/lib/env";

type Gap = RequirementAssessment & { framework: string };

interface Props {
  orgSlug: string;
  readiness: OrgReadiness;
  gaps: Gap[];
  deployment: ReturnType<typeof getDeploymentReadiness>;
  canGenerate: boolean;
}

// ──────────────────────────────────────────────
// Presentation helpers
// ──────────────────────────────────────────────

const STATE_META: Record<
  RequirementState,
  { label: string; className: string; Icon: typeof IconCircleCheck }
> = {
  SATISFIED: {
    label: "Satisfied",
    className: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20",
    Icon: IconCircleCheck,
  },
  PARTIAL: {
    label: "Partial",
    className: "bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20",
    Icon: IconAlertTriangle,
  },
  NOT_SATISFIED: {
    label: "Not satisfied",
    className: "bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20",
    Icon: IconShieldExclamation,
  },
  MANUAL: {
    label: "Needs your attestation",
    className: "bg-slate-500/10 text-slate-600 dark:text-slate-400 border-slate-500/20",
    Icon: IconCircleDashed,
  },
};

function scoreTone(score: number): string {
  if (score >= 90) return "text-emerald-500";
  if (score >= 70) return "text-amber-500";
  if (score >= 40) return "text-orange-500";
  return "text-red-500";
}

function scoreVerdict(score: number): string {
  if (score >= 90) return "Assessment-ready";
  if (score >= 70) return "Close — a few gaps remain";
  if (score >= 40) return "Substantial gaps to close";
  return "Not yet ready for assessment";
}

// ──────────────────────────────────────────────
// View
// ──────────────────────────────────────────────

export function AccreditationView({ orgSlug, readiness, gaps, deployment, canGenerate }: Props) {
  const [generating, setGenerating] = React.useState<string | null>(null);
  const [emailChainHead, setEmailChainHead] = React.useState(false);
  const [downloadingAnchor, setDownloadingAnchor] = React.useState(false);

  const chainValid = readiness.facts.auditChainValid;

  /**
   * Generation returns the pack HTML rather than a file: opening it in a new
   * tab lets the user read it, then print to PDF with the browser, which keeps
   * the whole feature free of a headless-browser dependency.
   */
  const handleGenerate = async (frameworkCode: string, frameworkName: string) => {
    setGenerating(frameworkCode);
    try {
      const result = await generateEvidencePackAction({ orgSlug, frameworkCode, emailChainHead });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      if (emailChainHead) {
        if (result.chainHeadEmailed) {
          toast.success("Chain anchor emailed to the laboratory contact");
        } else if (result.chainHeadEmailError) {
          toast.warning(result.chainHeadEmailError);
        }
      }

      const blob = new Blob([result.html], { type: "text/html;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const win = window.open(url, "_blank");
      if (!win) {
        // Popup blocked — fall back to a direct download.
        const a = document.createElement("a");
        a.href = url;
        a.download = `${frameworkCode}-evidence-pack-${new Date().toISOString().slice(0, 10)}.html`;
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 60_000);

      toast.success(`${frameworkName} evidence pack generated`, {
        description: `Readiness ${result.readinessScore}% · digest ${result.contentHash.slice(0, 16)}…`,
      });
    } catch {
      toast.error("Could not generate the evidence pack.");
    } finally {
      setGenerating(null);
    }
  };

  /**
   * Downloads the four plain-text files (`message.txt`, `signature.b64`,
   * `anchor_public_key.pem`, `VERIFY.txt`) that let a holder verify the
   * most recent anchor independently with OpenSSL — see
   * `buildAnchorBundleFiles` in `src/lib/audit/anchor.ts`. Byte-exact: no
   * JSZip dependency, just four sequential blob downloads, so `message.txt`
   * is written with exactly the signed bytes and nothing added.
   */
  const handleDownloadAnchorBundle = async () => {
    setDownloadingAnchor(true);
    try {
      const result = await getAnchorBundleAction(orgSlug);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      for (const [filename, content] of Object.entries(result.files)) {
        const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
      }
      toast.success("Anchor bundle downloaded", {
        description: "message.txt, signature.b64, anchor_public_key.pem, VERIFY.txt",
      });
    } catch {
      toast.error("Could not download the anchor bundle.");
    } finally {
      setDownloadingAnchor(false);
    }
  };

  return (
    <div className="flex flex-col gap-6 p-6 max-w-[1400px] mx-auto w-full">
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Accreditation readiness</h1>
          <p className="text-sm text-muted-foreground mt-1 max-w-2xl">
            Assessed continuously from your laboratory&rsquo;s live records — not a self-assessment
            questionnaire. Every status below is derived from data currently in the system.
          </p>
        </div>
        {canGenerate && (
          <div className="flex flex-col items-end gap-2">
            <Button
              onClick={() => handleGenerate("ALL", "Combined")}
              disabled={generating !== null}
              size="lg"
              className="gap-2"
            >
              {generating === "ALL" ? (
                <IconLoader2 className="size-4 animate-spin" />
              ) : (
                <IconDownload className="size-4" />
              )}
              Generate assessor evidence pack
            </Button>
            <label className="flex items-center gap-2 text-xs text-muted-foreground cursor-pointer">
              <Checkbox
                checked={emailChainHead}
                onCheckedChange={(checked) => setEmailChainHead(checked === true)}
              />
              Also email the signed chain anchor to the laboratory contact
            </label>
            <Button
              onClick={handleDownloadAnchorBundle}
              disabled={downloadingAnchor}
              variant="outline"
              size="sm"
              className="gap-2"
            >
              {downloadingAnchor ? (
                <IconLoader2 className="size-4 animate-spin" />
              ) : (
                <IconDownload className="size-4" />
              )}
              Download anchor bundle
            </Button>
          </div>
        )}
      </div>

      {/* Integrity banner — the single most important fact on the page */}
      <Card
        className={cn(
          "border-2",
          chainValid ? "border-emerald-500/30 bg-emerald-500/[0.03]" : "border-red-500/40 bg-red-500/[0.04]",
        )}
      >
        <CardContent className="flex flex-wrap items-center gap-4 py-5">
          <div
            className={cn(
              "flex size-11 shrink-0 items-center justify-center rounded-full",
              chainValid ? "bg-emerald-500/15 text-emerald-500" : "bg-red-500/15 text-red-500",
            )}
          >
            {chainValid ? <IconLock className="size-5" /> : <IconShieldExclamation className="size-5" />}
          </div>
          <div className="min-w-[240px] flex-1">
            <p className="font-medium">
              {chainValid
                ? "Record integrity verified — the audit trail is intact"
                : `Audit trail integrity FAILED — ${readiness.facts.auditChainBreaks} break(s) detected`}
            </p>
            <p className="text-sm text-muted-foreground mt-0.5">
              {chainValid
                ? `${readiness.facts.auditEntryCount.toLocaleString()} cryptographically chained entries re-hashed and confirmed unaltered.`
                : "Records may have been altered or removed outside the application. Investigate before relying on any record."}
            </p>
          </div>
          <Button variant={chainValid ? "outline" : "destructive"} asChild>
            <Link href={`/${orgSlug}/audit/integrity`} className="gap-1.5">
              View integrity report <IconChevronRight className="size-4" />
            </Link>
          </Button>
        </CardContent>
      </Card>

      {/* Overall score + gaps */}
      <div className="grid gap-6 lg:grid-cols-[340px_1fr]">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-1.5">
              Overall readiness
              <MetricInfo text="Overall accreditation readiness — the weakest adopted framework's compliance score, shown alongside the operational facts below it (users, SOPs, calibration, competencies, nonconformities, signatures). Not a blend of those facts into the number itself." />
            </CardTitle>
            <CardDescription>
              The lowest of {readiness.frameworks.length} framework{readiness.frameworks.length === 1 ? "" : "s"}
              {readiness.lowestFramework ? ` — currently ${readiness.lowestFramework.name}` : ""} — never a mean,
              so one weak framework is never hidden behind a stronger one. An item still awaiting attestation
              counts as not yet evidenced, same as on an exported pack.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex items-baseline gap-3">
              <span
                className={cn(
                  "text-6xl font-bold tracking-tighter",
                  scoreTone(readiness.evidencedOverallScore),
                )}
              >
                {readiness.evidencedOverallScore}
              </span>
              <span className="text-2xl font-medium text-muted-foreground">%</span>
            </div>
            <p className="text-sm font-medium mt-1">{scoreVerdict(readiness.evidencedOverallScore)}</p>
            <Progress value={readiness.evidencedOverallScore} className="mt-4 h-2" />

            <dl className="mt-6 space-y-2.5 text-sm">
              <Stat label="Authorised users" value={readiness.facts.memberCount} />
              <Stat label="Controlled SOPs" value={readiness.facts.sopCount} />
              <Stat
                label="Instruments in calibration"
                value={`${readiness.facts.equipmentInCalibration} / ${readiness.facts.equipmentRequiringCalibration}`}
                warn={readiness.facts.equipmentOverdue > 0}
              />
              <Stat
                label="Current competencies"
                value={readiness.facts.competentRecordCount}
                warn={readiness.facts.expiredCompetencyCount > 0}
              />
              <Stat
                label="Open nonconformities"
                value={readiness.facts.openNonconformityCount}
                warn={readiness.facts.overdueNonconformityCount > 0}
              />
              <Stat label="Electronic signatures" value={readiness.facts.signatureCount} />
            </dl>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <IconArrowRight className="size-4 text-muted-foreground" />
              Close these gaps first
            </CardTitle>
            <CardDescription>
              Ranked by impact. Each is a finding an assessor is likely to raise.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2.5">
            {gaps.length === 0 ? (
              <div className="flex items-center gap-3 rounded-lg border border-emerald-500/20 bg-emerald-500/[0.04] px-4 py-6">
                <IconShieldCheck className="size-5 text-emerald-500" />
                <div>
                  <p className="font-medium text-sm">No automated gaps remain.</p>
                  <p className="text-sm text-muted-foreground">
                    What is left requires a documented laboratory attestation — see each framework below.
                  </p>
                </div>
              </div>
            ) : (
              gaps.map((gap) => {
                const meta = STATE_META[gap.state];
                return (
                  <div
                    key={`${gap.framework}-${gap.key}`}
                    className="flex items-start gap-3 rounded-lg border bg-card px-4 py-3"
                  >
                    <meta.Icon
                      className={cn(
                        "size-4 mt-0.5 shrink-0",
                        gap.state === "NOT_SATISFIED" ? "text-red-500" : "text-amber-500",
                      )}
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-medium text-sm">{gap.title}</span>
                        <Badge variant="outline" className="text-[10px] font-normal">
                          {gap.framework}
                        </Badge>
                      </div>
                      <p className="text-sm text-muted-foreground mt-1">{gap.remediation}</p>
                    </div>
                    {gap.actionPath && (
                      <Button variant="ghost" size="sm" asChild className="shrink-0">
                        <Link href={`/${orgSlug}${gap.actionPath}`}>Fix</Link>
                      </Button>
                    )}
                  </div>
                );
              })
            )}
          </CardContent>
        </Card>
      </div>

      {/* Deployment controls */}
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-base flex items-center gap-2">
            <IconServer className="size-4 text-muted-foreground" />
            Deployment controls
          </CardTitle>
          <CardDescription>
            Configuration of this installation. An assessor will ask about these.
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-2.5 sm:grid-cols-2">
          {deployment.map((control) => (
            <div key={control.key} className="flex items-start gap-3 rounded-lg border bg-card px-4 py-3">
              {control.ok ? (
                <IconCircleCheck className="size-4 mt-0.5 shrink-0 text-emerald-500" />
              ) : (
                <IconAlertTriangle className="size-4 mt-0.5 shrink-0 text-amber-500" />
              )}
              <div className="min-w-0">
                <p className="font-medium text-sm">{control.label}</p>
                <p className="text-sm text-muted-foreground mt-0.5">
                  {control.ok ? control.detail : control.remediation}
                </p>
              </div>
            </div>
          ))}
        </CardContent>
      </Card>

      {/* Per-framework detail */}
      <div>
        <h2 className="text-lg font-semibold tracking-tight mb-3">Frameworks</h2>
        <div className="space-y-3">
          {readiness.frameworks.map((framework) => (
            <Card key={framework.code}>
              <CardHeader className="pb-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <CardTitle className="text-base">{framework.name}</CardTitle>
                    <CardDescription className="mt-0.5">
                      {framework.satisfied} satisfied · {framework.partial} partial ·{" "}
                      {framework.notSatisfied} not satisfied · {framework.manual} not yet evidenced
                      (awaiting attestation)
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-4">
                    <div className="text-right">
                      <div className="flex items-center justify-end gap-1 text-[11px] text-muted-foreground">
                        Compliance
                        <MetricInfo text={`This framework's own requirements measured against the evidence this laboratory has actually submitted for them — not the lab's overall readiness.`} />
                      </div>
                      <div
                        className={cn(
                          "text-2xl font-bold tracking-tight",
                          scoreTone(framework.evidencedScore),
                        )}
                      >
                        {framework.evidencedScore}%
                      </div>
                    </div>
                    {canGenerate && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => handleGenerate(framework.code, framework.name)}
                        disabled={generating !== null}
                        className="gap-1.5"
                      >
                        {generating === framework.code ? (
                          <IconLoader2 className="size-3.5 animate-spin" />
                        ) : (
                          <IconFileText className="size-3.5" />
                        )}
                        Evidence pack
                      </Button>
                    )}
                  </div>
                </div>
                <Progress value={framework.evidencedScore} className="h-1.5 mt-2" />
              </CardHeader>

              <CardContent className="pt-0">
                <Accordion type="single" collapsible>
                  <AccordionItem value="requirements" className="border-none">
                    <AccordionTrigger className="py-2 text-sm hover:no-underline">
                      Clause-by-clause evidence ({framework.total})
                    </AccordionTrigger>
                    <AccordionContent className="space-y-2 pt-2">
                      {framework.requirements.map((req) => (
                        <RequirementRow key={req.key} req={req} orgSlug={orgSlug} />
                      ))}
                    </AccordionContent>
                  </AccordionItem>
                </Accordion>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    </div>
  );
}

/**
 * A plain-language explainer next to a score, so "readiness" and
 * "compliance" never have to be inferred from context. Purely presentational
 * — it never touches how either number is calculated.
 */
function MetricInfo({ text }: { text: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button type="button" className="text-muted-foreground hover:text-foreground align-middle">
          <IconInfoCircle className="size-3.5" aria-label={text} />
        </button>
      </TooltipTrigger>
      <TooltipContent className="max-w-64 text-wrap">{text}</TooltipContent>
    </Tooltip>
  );
}

function Stat({ label, value, warn }: { label: string; value: React.ReactNode; warn?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className={cn("font-medium tabular-nums", warn && "text-amber-500")}>{value}</dd>
    </div>
  );
}

function RequirementRow({ req, orgSlug }: { req: RequirementAssessment; orgSlug: string }) {
  const meta = STATE_META[req.state];

  return (
    <div className="rounded-lg border bg-card/50 px-4 py-3">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[10px] uppercase tracking-wider text-muted-foreground">
            {req.section} · {req.key}
          </p>
          <p className="font-medium text-sm mt-0.5">{req.title}</p>
        </div>
        <Badge variant="outline" className={cn("shrink-0 text-[10px]", meta.className)}>
          {meta.label}
        </Badge>
      </div>

      <p className="text-sm text-muted-foreground mt-2">{req.description}</p>

      <div className="mt-2.5 rounded-md border-l-2 border-l-primary/60 bg-muted/40 px-3 py-2">
        <p className="text-sm">
          <span className="font-medium">Evidence: </span>
          {req.evidence}
        </p>
      </div>

      {req.remediation && (
        <div className="mt-2 flex items-start gap-2 rounded-md border-l-2 border-l-amber-500/60 bg-amber-500/[0.06] px-3 py-2">
          <p className="text-sm flex-1">
            <span className="font-medium">Action required: </span>
            {req.remediation}
          </p>
          {req.actionPath && (
            <Button variant="ghost" size="sm" asChild className="h-6 shrink-0 px-2 text-xs">
              <Link href={`/${orgSlug}${req.actionPath}`}>Go</Link>
            </Button>
          )}
        </div>
      )}
    </div>
  );
}
