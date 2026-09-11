"use client";

import * as React from "react";
import {
  IconShieldCheck,
  IconShieldX,
  IconFlask,
  IconFileText,
  IconCheck,
  IconExternalLink,
  IconLoader2,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/src/lib/utils";
import Link from "next/link";
import { toast } from "sonner";
import { updateSopCompletionAction } from "@/src/lib/actions/sops";
import type { StageDefinition, ProtocolTemplate, Sop, SopCompletion, ProtocolExecution, SopStepCompletion } from "@/src/types";

// ─── Types ────────────────────────────────────────────────────────────────────

type ProtocolExecWithTemplate = ProtocolExecution & {
  template: ProtocolTemplate;
};

type SopCompletionWithSop = SopCompletion & {
  sop: Sop;
};

export interface StageCompliancePanelProps {
  /** The key of the stage being viewed */
  stageKey: string;
  /** All stage definitions from the workflow */
  workflowStages: StageDefinition[];
  /** Row ID of the current sample stage */
  sampleStageId: string | undefined;
  /** Organisation slug for building links */
  orgSlug: string;
  /** Current user ID (for SOP completion ownership) */
  currentUserId: string;
  /** Protocol executions already loaded for this stage */
  protocolExecutions: ProtocolExecWithTemplate[];
  /** SOP completions already loaded for this stage */
  sopCompletions: SopCompletionWithSop[];
  /** Called whenever compliance state changes so parent can re-gate the advance button */
  onComplianceChange?: (isCompliant: boolean) => void;
}

// ─── Helpers ─────────────────────────────────────────────────────────────────

function statusBadgeVariant(status: string): "default" | "secondary" | "destructive" | "outline" {
  if (status === "COMPLETED" || status === "completed") return "default";
  if (status === "ABORTED") return "destructive";
  return "secondary";
}

// ─── Component ────────────────────────────────────────────────────────────────

export function StageCompliancePanel({
  stageKey,
  workflowStages,
  sampleStageId,
  orgSlug,
  currentUserId,
  protocolExecutions,
  sopCompletions: initialSopCompletions,
  onComplianceChange,
}: StageCompliancePanelProps) {
  const [sopCompletions, setSopCompletions] = React.useState<SopCompletionWithSop[]>(initialSopCompletions);
  const [savingStep, setSavingStep] = React.useState<string | null>(null);

  // Find the current stage definition to get required protocolIds / sopIds
  const stageDef = workflowStages.find((s) => s.key === stageKey);
  const requiredProtocolIds = stageDef?.protocolIds ?? [];
  const requiredSopIds = stageDef?.sopIds ?? [];

  // Nothing to show if the stage has no compliance requirements
  const hasRequirements = requiredProtocolIds.length > 0 || requiredSopIds.length > 0;

  // Filter executions / completions to only the required ones
  const relevantExecutions = protocolExecutions.filter((e) =>
    requiredProtocolIds.includes(e.templateId),
  );

  const relevantCompletions = sopCompletions.filter((c) =>
    requiredSopIds.includes(c.sopId),
  );

  // Derive compliance
  const completedProtocols = relevantExecutions.filter((e) => e.status === "COMPLETED").length;
  const completedSops = relevantCompletions.filter((c) => c.status === "completed").length;
  const totalRequired = requiredProtocolIds.length + requiredSopIds.length;
  const totalCompleted = completedProtocols + completedSops;
  const isCompliant = totalCompleted === totalRequired && totalRequired > 0;

  // Notify parent when compliance state changes
  React.useEffect(() => {
    onComplianceChange?.(isCompliant);
  }, [isCompliant, onComplianceChange]);

  if (!hasRequirements) return null;

  // ── SOP step toggle ────────────────────────────────────────────────────────

  const handleStepToggle = async (
    completion: SopCompletionWithSop,
    stepId: string,
    checked: boolean,
  ) => {
    if (!sampleStageId) return;

    const stepKey = `${completion.id}-${stepId}`;
    setSavingStep(stepKey);

    const newStepData: Record<string, SopStepCompletion> = {
      ...(completion.stepData as Record<string, SopStepCompletion> ?? {}),
      [stepId]: { stepId, checked, checkedAt: checked ? new Date().toISOString() : undefined },
    };

    // Determine overall completion: all steps must be checked
    const allSteps = completion.sop.steps ?? [];
    const allChecked = allSteps.every((s) => {
      if (s.id === stepId) return checked;
      return (newStepData[s.id] as SopStepCompletion | undefined)?.checked === true;
    });

    const result = await updateSopCompletionAction(completion.id, {
      stepData: newStepData,
      status: allChecked ? "completed" : "pending",
      completedAt: allChecked ? new Date() : null,
      orgSlug,
    });

    setSavingStep(null);

    if (result.success && result.data) {
      setSopCompletions((prev) =>
        prev.map((c) =>
          c.id === completion.id
            ? { ...c, stepData: newStepData, status: allChecked ? "completed" : "pending" }
            : c,
        ),
      );
      if (allChecked) toast.success(`SOP "${completion.sop.title}" marked complete`);
    } else {
      toast.error(result.error ?? "Failed to save step");
    }
  };

  return (
    <Card className="shadow-none border-muted/60">
      <CardHeader className="pb-3">
        <CardTitle className="text-sm flex items-center gap-2">
          {isCompliant ? (
            <IconShieldCheck className="h-4 w-4 text-green-500" />
          ) : (
            <IconShieldX className="h-4 w-4 text-amber-500" />
          )}
          Stage Compliance
          <Badge
            variant={isCompliant ? "default" : "outline"}
            className={cn(
              "ml-auto text-xs",
              isCompliant
                ? "bg-green-500/10 text-green-700 border-green-500/20 dark:text-green-400"
                : "border-amber-500/30 text-amber-700 dark:text-amber-400",
            )}
          >
            {totalCompleted} / {totalRequired} complete
          </Badge>
        </CardTitle>
      </CardHeader>

      <CardContent className="space-y-4 pt-0">
        {/* ── Protocols ── */}
        {requiredProtocolIds.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Required Protocols
            </p>
            <div className="space-y-2">
              {relevantExecutions.map((exec) => (
                <div
                  key={exec.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-muted/60 bg-muted/20 px-3 py-2"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <IconFlask className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                    <span className="text-sm font-medium truncate">{exec.template?.name ?? exec.templateId}</span>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <Badge
                      variant={statusBadgeVariant(exec.status)}
                      className="text-xs"
                    >
                      {exec.status === "COMPLETED" ? (
                        <><IconCheck className="h-3 w-3 mr-1" />Done</>
                      ) : (
                        exec.status
                      )}
                    </Badge>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="h-7 px-2 text-xs gap-1"
                      asChild
                    >
                      <Link href={`/${orgSlug}/protocols/executions/${exec.id}`}>
                        <IconExternalLink className="h-3 w-3" />
                        Open
                      </Link>
                    </Button>
                  </div>
                </div>
              ))}

              {/* Protocol IDs with no execution yet (edge case) */}
              {requiredProtocolIds
                .filter((id) => !relevantExecutions.find((e) => e.templateId === id))
                .map((id) => (
                  <div
                    key={id}
                    className="flex items-center justify-between gap-2 rounded-md border border-muted/60 bg-muted/20 px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <IconFlask className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="text-sm text-muted-foreground truncate">Protocol not yet started</span>
                    </div>
                    <Badge variant="outline" className="text-xs shrink-0">Pending</Badge>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ── SOPs ── */}
        {requiredSopIds.length > 0 && (
          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground uppercase tracking-wide">
              Required SOPs
            </p>
            <div className="space-y-3">
              {relevantCompletions.map((comp) => {
                const steps = comp.sop.steps ?? [];
                const stepData = (comp.stepData as Record<string, SopStepCompletion>) ?? {};
                const isFileType = comp.sop.sopType === "file";

                return (
                  <div
                    key={comp.id}
                    className="rounded-md border border-muted/60 bg-muted/20 overflow-hidden"
                  >
                    <div className="flex items-center justify-between gap-2 px-3 py-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <IconFileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                        <span className="text-sm font-medium truncate">{comp.sop.title}</span>
                        {comp.sop.version && (
                          <span className="text-xs text-muted-foreground shrink-0">
                            {comp.sop.version}
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <Badge
                          variant={statusBadgeVariant(comp.status)}
                          className="text-xs"
                        >
                          {comp.status === "completed" ? (
                            <><IconCheck className="h-3 w-3 mr-1" />Done</>
                          ) : (
                            "Pending"
                          )}
                        </Badge>
                        {isFileType && comp.sop.fileUrl && (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-7 px-2 text-xs gap-1"
                            asChild
                          >
                            <a href={comp.sop.fileUrl} target="_blank" rel="noopener noreferrer">
                              <IconExternalLink className="h-3 w-3" />
                              View
                            </a>
                          </Button>
                        )}
                      </div>
                    </div>

                    {/* Step-by-step checklist for "steps" type SOPs */}
                    {!isFileType && steps.length > 0 && (
                      <div className="border-t border-muted/40 px-3 py-2 space-y-2 bg-muted/10">
                        {steps.map((step) => {
                          const stepCompletion = stepData[step.id];
                          const isChecked = stepCompletion?.checked === true;
                          const stepKey = `${comp.id}-${step.id}`;
                          const isSaving = savingStep === stepKey;

                          return (
                            <div key={step.id} className="flex items-start gap-2.5">
                              <div className="flex items-center justify-center h-4 w-4 mt-0.5 shrink-0">
                                {isSaving ? (
                                  <IconLoader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                                ) : (
                                  <Checkbox
                                    id={stepKey}
                                    checked={isChecked}
                                    disabled={!!savingStep}
                                    onCheckedChange={(checked) =>
                                      handleStepToggle(comp, step.id, !!checked)
                                    }
                                  />
                                )}
                              </div>
                              <label
                                htmlFor={stepKey}
                                className={cn(
                                  "text-xs cursor-pointer leading-relaxed",
                                  isChecked
                                    ? "line-through text-muted-foreground"
                                    : "text-foreground",
                                )}
                              >
                                <span className="font-medium">{step.order}. {step.title}</span>
                                {step.instructions && (
                                  <span className="block text-muted-foreground font-normal mt-0.5">
                                    {step.instructions}
                                  </span>
                                )}
                              </label>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}

              {/* SOP IDs with no completion record yet */}
              {requiredSopIds
                .filter((id) => !relevantCompletions.find((c) => c.sopId === id))
                .map((id) => (
                  <div
                    key={id}
                    className="flex items-center justify-between gap-2 rounded-md border border-muted/60 bg-muted/20 px-3 py-2"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <IconFileText className="h-3.5 w-3.5 text-muted-foreground shrink-0" />
                      <span className="text-sm text-muted-foreground truncate">SOP not yet started</span>
                    </div>
                    <Badge variant="outline" className="text-xs shrink-0">Pending</Badge>
                  </div>
                ))}
            </div>
          </div>
        )}

        {/* ── Non-compliant warning ── */}
        {!isCompliant && (
          <div className="rounded-md border border-amber-500/20 bg-amber-500/5 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
            Complete all required protocols and SOPs before marking this stage complete.
          </div>
        )}
      </CardContent>
    </Card>
  );
}
