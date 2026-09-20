"use client";

import * as React from "react";
import { createPortal } from "react-dom";
import {
  IconArrowRight,
  IconCheck,
  IconClock,
  IconPlayerSkipForward,
  IconChevronLeft,
  IconFlask,
  IconExternalLink,
  IconBan,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/src/lib/utils";
import { format } from "date-fns";
import Link from "next/link";
import { toast } from "sonner";
import { useBreadcrumbOverride } from "@/src/components/providers/breadcrumb-provider";
import {
  updateSampleStageAction,
  advanceSampleAction,
} from "@/src/lib/actions/samples";
import { SampleStageBadge } from "./sample-stage-badge";
import { StageDataForm } from "./stage-data-form";
import { RejectSampleDialog } from "./reject-sample-dialog";
import { SampleReportPanel } from "./sample-report-panel";
import { Badge } from "@/components/ui/badge";
import type {
  Sample,
  SampleStage,
  SampleAttachment,
  Workflow,
  User,
  StageDefinition,
  ProtocolExecution,
  ProtocolTemplate,
  SopCompletion,
  Sop,
} from "@/src/types";
import { StageCompliancePanel } from "./stage-compliance-panel";

type ProtocolExecutionWithTemplate = ProtocolExecution & {
  template: ProtocolTemplate;
  executor: User | null;
};

type SopCompletionWithSop = SopCompletion & {
  sop: Sop;
  user: User | null;
};

type SampleStageWithDetails = SampleStage & {
  attachments: SampleAttachment[];
  starter: User | null;
  completer: User | null;
  protocolExecutions: ProtocolExecutionWithTemplate[];
  sopCompletions: SopCompletionWithSop[];
};

type SampleWithDetails = Sample & {
  workflow: Workflow;
  creator: User | null;
  stages: SampleStageWithDetails[];
};

function HeaderActions({ orgSlug }: { orgSlug: string }) {
  const [mounted, setMounted] = React.useState(false);
  React.useEffect(() => setMounted(true), []);
  if (!mounted) return null;

  const container = document.getElementById("header-actions");
  if (!container) return null;

  return createPortal(
    <Button variant="outline" size="sm" className="h-9 gap-2" asChild>
      <Link href={`/${orgSlug}/samples`}>
        <IconChevronLeft className="h-4 w-4" />
        Back to Samples
      </Link>
    </Button>,
    container,
  );
}

export function SampleDetailView({
  sample: initialSample,
  orgSlug,
  currentUserId,
  reportVerified = false,
}: {
  sample: SampleWithDetails;
  orgSlug: string;
  currentUserId?: string;
  /** A non-stale VERIFICATION signature already exists on this sample's report. */
  reportVerified?: boolean;
}) {
  const [sample, setSample] = React.useState(initialSample);
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const { setOverride } = useBreadcrumbOverride();
  React.useEffect(() => {
    setOverride(sample.id, sample.externalId);
  }, [sample.id, sample.externalId, setOverride]);
  const [selectedStageKey, setSelectedStageKey] = React.useState(
    sample.currentStage,
  );
  const [stageData, setStageData] = React.useState<Record<string, unknown>>(
    {},
  );
  const [stageNotes, setStageNotes] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);
  const [isAdvancing, setIsAdvancing] = React.useState(false);
  // Compliance tracking — updated by StageCompliancePanel whenever steps change
  const [isStageCompliant, setIsStageCompliant] = React.useState<boolean | null>(null);

  const stages = (sample.workflow.stages as StageDefinition[]).sort(
    (a, b) => a.order - b.order,
  );

  const selectedStage = stages.find((s) => s.key === selectedStageKey);
  const selectedStageRow = sample.stages.find(
    (s) => s.stageKey === selectedStageKey,
  );

  // Load data when stage selection changes
  React.useEffect(() => {
    if (selectedStageRow) {
      setStageData(
        (selectedStageRow.data as Record<string, unknown>) || {},
      );
      setStageNotes(selectedStageRow.notes || "");
    } else {
      setStageData({});
      setStageNotes("");
    }
  }, [selectedStageKey, selectedStageRow]);

  const handleSaveStage = async () => {
    if (!selectedStageRow) return;

    setIsSaving(true);
    const newStatus =
      selectedStageRow.status === "PENDING" ? "IN_PROGRESS" : undefined;

    try {
      const result = await updateSampleStageAction(selectedStageRow.id, {
        data: stageData,
        notes: stageNotes,
        status: newStatus,
        orgSlug,
      });

      if (result.success) {
        toast.success("Stage data saved");
        setSample((prev) => ({
          ...prev,
          stages: prev.stages.map((s) =>
            s.id === selectedStageRow.id
              ? {
                  ...s,
                  data: stageData,
                  notes: stageNotes,
                  status: newStatus || s.status,
                }
              : s,
          ),
        }));
      } else {
        toast.error((result as any).error || "Failed to save");
      }
    } catch (err) {
      console.error("Save stage error:", err);
      toast.error("Unexpected error saving stage data");
    } finally {
      setIsSaving(false);
    }
  };

  const handleAdvance = async () => {
    setIsAdvancing(true);
    try {
      // Auto-save current stage data before advancing so nothing is lost
      if (selectedStageRow && selectedStageRow.status !== "COMPLETED" && selectedStageRow.status !== "SKIPPED") {
        await updateSampleStageAction(selectedStageRow.id, {
          data: stageData,
          notes: stageNotes,
          status: selectedStageRow.status === "PENDING" ? "IN_PROGRESS" : undefined,
          orgSlug,
        });
      }

      const result = await advanceSampleAction(sample.id, orgSlug);

      if (result.success) {
        toast.success(isLastStage ? "Sample completed" : "Advanced to next stage");
        window.location.reload();
      } else {
        toast.error((result as any).error || "Failed to advance");
      }
    } catch (err) {
      console.error("Advance error:", err);
      toast.error("Unexpected error advancing sample");
    } finally {
      setIsAdvancing(false);
    }
  };

  const handleSkipStage = async () => {
    if (!selectedStageRow) return;

    setIsSaving(true);
    const result = await updateSampleStageAction(selectedStageRow.id, {
      status: "SKIPPED",
      orgSlug,
    });
    setIsSaving(false);

    if (result.success) {
      toast.success("Stage skipped");
      setSample((prev) => ({
        ...prev,
        stages: prev.stages.map((s) =>
          s.id === selectedStageRow.id ? { ...s, status: "SKIPPED" } : s,
        ),
      }));
    } else {
      toast.error(result.error || "Failed to skip stage");
    }
  };

  const currentStageIndex = stages.findIndex(
    (s) => s.key === sample.currentStage,
  );
  const isLastStage = currentStageIndex >= stages.length - 1;
  const isRejected = sample.status === "REJECTED";
  const rejectedStageRow = isRejected
    ? sample.stages.find((s) => s.status === "REJECTED")
    : undefined;

  // Same rule as the server enforces in verifySampleReportAction — computed
  // here too so the "Verify & Sign" button can be disabled up front rather
  // than only failing after a password prompt. Keyed off `completedBy`, not
  // the execution's `executedBy` — see that function's comment for why.
  const testPerformerIds = React.useMemo(() => {
    const ids = new Set<string>();
    for (const stage of sample.stages) {
      if (stage.protocolExecutions.length > 0 && stage.completedBy) {
        ids.add(stage.completedBy);
      }
    }
    return Array.from(ids);
  }, [sample.stages]);

  // Once the sample itself is rejected, nothing on it is editable any more —
  // not just the stage that rejected it. A stage individually marked
  // COMPLETED/SKIPPED/REJECTED is locked the same way it always was.
  const stageLocked =
    isRejected ||
    selectedStageRow?.status === "COMPLETED" ||
    selectedStageRow?.status === "SKIPPED" ||
    selectedStageRow?.status === "REJECTED";

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <HeaderActions orgSlug={orgSlug} />

      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight font-mono">
            {sample.externalId}
          </h1>
          <p className="text-sm text-muted-foreground">
            Workflow: {sample.workflow.name} &middot; Created{" "}
            {format(new Date(sample.createdAt), "PPp")}
            {sample.creator && ` by ${sample.creator.name}`}
          </p>
        </div>
        <SampleStageBadge status={sample.status} className="text-sm" />
      </div>

      {isRejected && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3">
          <IconBan className="h-4 w-4 mt-0.5 shrink-0 text-destructive" />
          <div className="text-sm">
            <p className="font-medium text-destructive">
              Rejected{rejectedStageRow ? ` at ${stages.find((s) => s.key === rejectedStageRow.stageKey)?.name ?? rejectedStageRow.stageKey}` : ""}
            </p>
            {rejectedStageRow?.notes && (
              <p className="text-muted-foreground mt-0.5">{rejectedStageRow.notes}</p>
            )}
            {rejectedStageRow?.completer && rejectedStageRow.completedAt && (
              <p className="text-xs text-muted-foreground mt-1">
                By {rejectedStageRow.completer.name} &middot; {format(new Date(rejectedStageRow.completedAt), "PPp")}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Stage Timeline */}
      <div className="flex items-center gap-1 overflow-x-auto pb-2">
        {stages.map((stage, i) => {
          const stageRow = sample.stages.find(
            (s) => s.stageKey === stage.key,
          );
          const isActive = stage.key === selectedStageKey;
          const isCurrent = stage.key === sample.currentStage;
          const status = stageRow?.status || "PENDING";

          return (
            <React.Fragment key={stage.key}>
              {i > 0 && (
                <div
                  className={cn(
                    "h-px w-6 flex-shrink-0",
                    status === "COMPLETED" || status === "SKIPPED"
                      ? "bg-green-500"
                      : "bg-border",
                  )}
                />
              )}
              <button
                onClick={() => setSelectedStageKey(stage.key)}
                className={cn(
                  "flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors whitespace-nowrap flex-shrink-0",
                  isActive
                    ? "border-primary bg-primary/5 text-primary"
                    : "border-transparent hover:bg-muted",
                  isCurrent && !isActive && "border-blue-500/30 bg-blue-500/5",
                )}
              >
                <div
                  className={cn(
                    "w-6 h-6 rounded-full flex items-center justify-center text-xs",
                    status === "COMPLETED"
                      ? "bg-green-500 text-white"
                      : status === "REJECTED"
                        ? "bg-red-500 text-white"
                        : status === "SKIPPED"
                          ? "bg-yellow-500 text-white"
                          : status === "IN_PROGRESS"
                            ? "bg-blue-500 text-white"
                            : "bg-muted text-muted-foreground",
                  )}
                >
                  {status === "COMPLETED" ? (
                    <IconCheck className="h-3.5 w-3.5" />
                  ) : status === "REJECTED" ? (
                    <IconBan className="h-3.5 w-3.5" />
                  ) : status === "SKIPPED" ? (
                    <IconPlayerSkipForward className="h-3.5 w-3.5" />
                  ) : (
                    stage.order
                  )}
                </div>
                {stage.name}
              </button>
            </React.Fragment>
          );
        })}
      </div>

      {/* Selected Stage Detail */}
      {selectedStage && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Main form area */}
          <div className="lg:col-span-2 space-y-6">
            <Card className="shadow-none border-muted/60">
              <CardHeader>
                <div className="flex items-center justify-between">
                  <div>
                    <CardTitle>{selectedStage.name}</CardTitle>
                    <CardDescription>
                      Stage {selectedStage.order} of {stages.length}
                      {selectedStageRow?.status && (
                        <> &middot; <SampleStageBadge status={selectedStageRow.status} /></>
                      )}
                    </CardDescription>
                  </div>
                  {selectedStage.skippable && !stageLocked && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={handleSkipStage}
                        disabled={isSaving}
                      >
                        <IconPlayerSkipForward className="h-4 w-4 mr-1" />
                        Skip
                      </Button>
                    )}
                </div>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Structured fields */}
                {selectedStage.fields.length > 0 && (
                  <StageDataForm
                    fields={selectedStage.fields}
                    values={stageData}
                    onChange={setStageData}
                    disabled={stageLocked}
                    sampleStageId={selectedStageRow?.id}
                  />
                )}

                <Separator />

                {/* Notes */}
                <div className="grid gap-2">
                  <Label>Notes</Label>
                  <Textarea
                    value={stageNotes}
                    onChange={(e) => setStageNotes(e.target.value)}
                    placeholder="Add any observations or notes..."
                    rows={3}
                    disabled={stageLocked}
                  />
                </div>

                {/* Save button */}
                {!stageLocked && (
                    <div className="flex gap-2 justify-end">
                      <Button
                        onClick={handleSaveStage}
                        disabled={isSaving}
                      >
                        {isSaving ? "Saving..." : "Save Stage Data"}
                      </Button>
                    </div>
                  )}
              </CardContent>
            </Card>

            {/* Advance button, or Accept/Reject at a quality-gate stage */}
            {selectedStageKey === sample.currentStage &&
              sample.status !== "COMPLETED" &&
              !isRejected && (
                <Card className="shadow-none border-muted/60">
                  <CardContent className="pt-6">
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="font-medium">
                          {selectedStage.allowReject
                            ? "Accept or reject this sample"
                            : isLastStage
                              ? "Complete Sample"
                              : "Advance to Next Stage"}
                        </p>
                        <p className="text-sm text-muted-foreground">
                          {selectedStage.allowReject
                            ? "This is a quality gate — reject stops the workflow here, with a reason recorded."
                            : isLastStage
                              ? "Mark this sample as fully completed."
                              : `Move to: ${stages[currentStageIndex + 1]?.name}`}
                        </p>
                      </div>
                      <div className="flex gap-2">
                        {selectedStage.allowReject && (
                          <Button
                            variant="outline"
                            className="text-destructive gap-2"
                            onClick={() => setRejectOpen(true)}
                            disabled={isAdvancing}
                          >
                            <IconBan className="h-4 w-4" />
                            Reject
                          </Button>
                        )}
                        <Button
                          onClick={handleAdvance}
                          disabled={isAdvancing}
                          className="gap-2"
                        >
                          {isAdvancing ? (
                            "Processing..."
                          ) : selectedStage.allowReject ? (
                            <>
                              <IconCheck className="h-4 w-4" />
                              Accept &amp; Continue
                            </>
                          ) : isLastStage ? (
                            <>
                              <IconCheck className="h-4 w-4" />
                              Complete
                            </>
                          ) : (
                            <>
                              Advance
                              <IconArrowRight className="h-4 w-4" />
                            </>
                          )}
                        </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>
              )}
          </div>

          {/* Sidebar - stage info */}
          <div className="space-y-6">
            <Card className="shadow-none border-muted/60">
              <CardHeader>
                <CardTitle className="text-sm">Stage Activity</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                {selectedStageRow?.startedBy && selectedStageRow.starter && (
                  <div className="flex items-center gap-2 text-sm">
                    <IconClock className="h-4 w-4 text-muted-foreground" />
                    <div>
                      <p className="font-medium">Started by {selectedStageRow.starter.name}</p>
                      {selectedStageRow.startedAt && (
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(selectedStageRow.startedAt), "PPp")}
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {selectedStageRow?.completedBy && selectedStageRow.completer && (
                  <div className="flex items-center gap-2 text-sm">
                    {selectedStageRow.status === "REJECTED" ? (
                      <IconBan className="h-4 w-4 text-destructive" />
                    ) : (
                      <IconCheck className="h-4 w-4 text-green-500" />
                    )}
                    <div>
                      <p className="font-medium">
                        {selectedStageRow.status === "REJECTED" ? "Rejected by" : "Completed by"}{" "}
                        {selectedStageRow.completer.name}
                      </p>
                      {selectedStageRow.completedAt && (
                        <p className="text-xs text-muted-foreground">
                          {format(new Date(selectedStageRow.completedAt), "PPp")}
                        </p>
                      )}
                    </div>
                  </div>
                )}
                {!selectedStageRow?.startedBy && !selectedStageRow?.completedBy && (
                  <p className="text-sm text-muted-foreground">No activity yet.</p>
                )}
              </CardContent>
            </Card>

            {/* Attachments */}
            {selectedStageRow && selectedStageRow.attachments.length > 0 && (
              <Card className="shadow-none border-muted/60">
                <CardHeader>
                  <CardTitle className="text-sm">Attachments</CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-2">
                    {selectedStageRow.attachments.map((att) => (
                      <div
                        key={att.id}
                        className="flex items-center justify-between text-sm p-2 rounded bg-muted/50"
                      >
                        <span className="truncate">{att.originalName}</span>
                        <span className="text-xs text-muted-foreground">
                          {(att.size / 1024).toFixed(0)} KB
                        </span>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            {/* Protocol Executions */}
            {selectedStageRow && selectedStageRow.protocolExecutions.length > 0 && (
              <Card className="shadow-none border-muted/60">
                <CardHeader>
                  <CardTitle className="text-sm flex items-center gap-2">
                    <IconFlask className="h-4 w-4" />
                    Protocol Executions
                  </CardTitle>
                </CardHeader>
                <CardContent>
                  <div className="space-y-3">
                    {selectedStageRow.protocolExecutions.map((exec) => (
                      <div
                        key={exec.id}
                        className="p-3 rounded-lg border border-muted/60 space-y-2"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm font-medium leading-tight">
                            {exec.template.name}
                          </p>
                          <Badge
                            variant={
                              exec.status === "COMPLETED"
                                ? "default"
                                : exec.status === "ABORTED"
                                  ? "destructive"
                                  : "secondary"
                            }
                            className="text-xs shrink-0"
                          >
                            {exec.status}
                          </Badge>
                        </div>
                        {exec.executor && (
                          <p className="text-xs text-muted-foreground">
                            By {exec.executor.name}
                          </p>
                        )}
                        {exec.completedAt && (
                          <p className="text-xs text-muted-foreground">
                            Completed {format(new Date(exec.completedAt), "PPp")}
                          </p>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="h-7 gap-1 px-2 text-xs w-full justify-start"
                          asChild
                        >
                          <Link href={`/${orgSlug}/protocols/executions/${exec.id}`}>
                            <IconExternalLink className="h-3 w-3" />
                            View execution
                          </Link>
                        </Button>
                      </div>
                    ))}
                  </div>
                </CardContent>
              </Card>
            )}

            <SampleReportPanel
              orgSlug={orgSlug}
              sampleId={sample.id}
              sampleExternalId={sample.externalId}
              eligible={!isRejected}
              isVerified={reportVerified}
              currentUserId={currentUserId}
              testPerformerIds={testPerformerIds}
            />
          </div>
        </div>
      )}

      <RejectSampleDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        orgSlug={orgSlug}
        sampleId={sample.id}
        sampleExternalId={sample.externalId}
        stageName={selectedStage?.name ?? sample.currentStage}
        onRejected={() => window.location.reload()}
      />
    </div>
  );
}
