"use client";

import * as React from "react";
import {
  IconCheck,
  IconPlayerSkipForward,
  IconClock,
  IconPlayerPlay,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/src/lib/utils";
import { toast } from "sonner";
import {
  updateProtocolStepAction,
  completeProtocolExecutionAction,
  abortProtocolExecutionAction,
} from "@/src/lib/actions/protocol-executions";
import { evaluateReferenceRange, formatReferenceRange } from "@/src/lib/protocols/reference-range";
import type {
  ProtocolExecution,
  ProtocolTemplate,
  User,
  ProtocolStep,
  ProtocolStepField,
  StepExecutionData,
} from "@/src/types";

type ExecutionWithDetails = ProtocolExecution & {
  template: ProtocolTemplate;
  executor: User | null;
};

export function ProtocolExecutionView({
  execution: initialExecution,
  orgSlug,
}: {
  execution: ExecutionWithDetails;
  orgSlug: string;
}) {
  const [execution, setExecution] = React.useState(initialExecution);
  const [activeStepIndex, setActiveStepIndex] = React.useState(0);
  const [fieldValues, setFieldValues] = React.useState<Record<string, unknown>>({});
  const [stepNotes, setStepNotes] = React.useState("");
  const [isSaving, setIsSaving] = React.useState(false);

  const steps = (execution.template.steps as ProtocolStep[]).sort(
    (a, b) => a.order - b.order,
  );
  const stepData = (execution.stepData as Record<string, StepExecutionData>) || {};
  const activeStep = steps[activeStepIndex];

  // Load step data when active step changes
  React.useEffect(() => {
    if (activeStep) {
      const existing = stepData[activeStep.id];
      setFieldValues(existing?.fieldValues || {});
      setStepNotes(existing?.notes || "");
    }
  }, [activeStepIndex]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleCompleteStep = async (status: "completed" | "skipped") => {
    if (!activeStep) return;

    setIsSaving(true);
    const result = await updateProtocolStepAction(execution.id, {
      stepId: activeStep.id,
      status,
      fieldValues,
      notes: stepNotes,
      orgSlug,
    });
    setIsSaving(false);

    if (result.success) {
      toast.success(
        status === "completed" ? "Step completed" : "Step skipped",
      );

      // Update local state
      const newStepData = { ...stepData };
      newStepData[activeStep.id] = {
        status,
        fieldValues,
        completedAt: new Date().toISOString(),
        notes: stepNotes,
      };
      setExecution((prev) => ({ ...prev, stepData: newStepData }));

      // Auto-advance to next step
      if (activeStepIndex < steps.length - 1) {
        setActiveStepIndex(activeStepIndex + 1);
      }
    } else {
      toast.error(result.error || "Failed to update step");
    }
  };

  const handleCompleteExecution = async () => {
    const result = await completeProtocolExecutionAction(execution.id, orgSlug);
    if (result.success) {
      toast.success("Protocol completed");
      setExecution((prev) => ({ ...prev, status: "COMPLETED" }));
    } else {
      toast.error(result.error || "Failed to complete");
    }
  };

  const handleAbort = async () => {
    const result = await abortProtocolExecutionAction(execution.id, orgSlug);
    if (result.success) {
      toast.success("Protocol aborted");
      setExecution((prev) => ({ ...prev, status: "ABORTED" }));
    } else {
      toast.error(result.error || "Failed to abort");
    }
  };

  const completedSteps = steps.filter(
    (s) => stepData[s.id]?.status === "completed" || stepData[s.id]?.status === "skipped",
  ).length;

  const allStepsCompleted = completedSteps === steps.length;
  const isFinished = execution.status === "COMPLETED" || execution.status === "ABORTED";

  return (
    <div className="p-6 h-full flex flex-col gap-6 overflow-auto bg-muted/5">
      <div className="flex items-start justify-between">
        <div className="space-y-1">
          <h1 className="text-3xl font-bold tracking-tight">
            {execution.template.name}
          </h1>
          <p className="text-sm text-muted-foreground">
            {execution.template.description}
            {execution.template.category && (
              <> &middot; {execution.template.category}</>
            )}
          </p>
        </div>
        <div className="flex gap-2">
          {!isFinished && (
            <Button variant="outline" onClick={handleAbort} className="text-destructive">
              Abort
            </Button>
          )}
          {!isFinished && allStepsCompleted && (
            <Button onClick={handleCompleteExecution}>
              <IconCheck className="h-4 w-4 mr-1" />
              Complete Protocol
            </Button>
          )}
        </div>
      </div>

      {/* Progress */}
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <div className="flex-1 h-2 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-green-500 transition-all"
            style={{ width: `${(completedSteps / steps.length) * 100}%` }}
          />
        </div>
        <span>
          {completedSteps}/{steps.length} steps
        </span>
      </div>

      {/* Step navigation */}
      <div className="flex gap-1 overflow-x-auto pb-2">
        {steps.map((step, i) => {
          const status = stepData[step.id]?.status || "pending";
          return (
            <button
              key={step.id}
              onClick={() => setActiveStepIndex(i)}
              className={cn(
                "flex items-center gap-2 px-3 py-2 rounded-lg border text-sm font-medium transition-colors whitespace-nowrap",
                i === activeStepIndex
                  ? "border-primary bg-primary/5 text-primary"
                  : "border-transparent hover:bg-muted",
              )}
            >
              <div
                className={cn(
                  "w-6 h-6 rounded-full flex items-center justify-center text-xs",
                  status === "completed"
                    ? "bg-green-500 text-white"
                    : status === "skipped"
                      ? "bg-yellow-500 text-white"
                      : "bg-muted text-muted-foreground",
                )}
              >
                {status === "completed" ? (
                  <IconCheck className="h-3.5 w-3.5" />
                ) : status === "skipped" ? (
                  <IconPlayerSkipForward className="h-3.5 w-3.5" />
                ) : (
                  step.order
                )}
              </div>
              {step.title}
            </button>
          );
        })}
      </div>

      {/* Active step content */}
      {activeStep && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="lg:col-span-2 space-y-6">
            <Card className="shadow-none border-muted/60">
              <CardHeader>
                <CardTitle>{activeStep.title}</CardTitle>
                <CardDescription>
                  Step {activeStep.order} of {steps.length}
                  {activeStep.duration && (
                    <>
                      {" "}
                      &middot; <IconClock className="inline h-3 w-3" />{" "}
                      {activeStep.duration}
                    </>
                  )}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-6">
                {/* Instructions */}
                <div className="p-4 rounded-lg bg-muted/50 text-sm">
                  {activeStep.instructions}
                </div>

                {/* Fields */}
                {activeStep.fields.length > 0 && (
                  <div className="grid gap-4">
                    {activeStep.fields.map((field) =>
                      renderProtocolField(
                        field,
                        fieldValues[field.id],
                        (val) =>
                          setFieldValues((prev) => ({
                            ...prev,
                            [field.id]: val,
                          })),
                        isFinished ||
                          stepData[activeStep.id]?.status === "completed" ||
                          stepData[activeStep.id]?.status === "skipped",
                      ),
                    )}
                  </div>
                )}

                <Separator />

                <div className="grid gap-2">
                  <Label>Notes</Label>
                  <Textarea
                    value={stepNotes}
                    onChange={(e) => setStepNotes(e.target.value)}
                    placeholder="Step notes or observations..."
                    rows={2}
                    disabled={
                      isFinished ||
                      stepData[activeStep.id]?.status === "completed" ||
                      stepData[activeStep.id]?.status === "skipped"
                    }
                  />
                </div>

                {/* Actions */}
                {!isFinished &&
                  stepData[activeStep.id]?.status !== "completed" &&
                  stepData[activeStep.id]?.status !== "skipped" && (
                    <div className="flex gap-2 justify-end">
                      <Button
                        variant="outline"
                        onClick={() => handleCompleteStep("skipped")}
                        disabled={isSaving}
                      >
                        <IconPlayerSkipForward className="h-4 w-4 mr-1" />
                        Skip
                      </Button>
                      <Button
                        onClick={() => handleCompleteStep("completed")}
                        disabled={isSaving}
                      >
                        {isSaving ? (
                          "Saving..."
                        ) : (
                          <>
                            <IconCheck className="h-4 w-4 mr-1" />
                            Complete Step
                          </>
                        )}
                      </Button>
                    </div>
                  )}
              </CardContent>
            </Card>
          </div>

          {/* Sidebar */}
          <div className="space-y-4">
            <Card className="shadow-none border-muted/60">
              <CardHeader>
                <CardTitle className="text-sm">Execution Info</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Status</span>
                  <span className="font-medium">{execution.status}</span>
                </div>
                {execution.executor && (
                  <div className="flex justify-between">
                    <span className="text-muted-foreground">Executed by</span>
                    <span className="font-medium">
                      {execution.executor.name}
                    </span>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

/** "Normal" / "Abnormal" next to a result, evaluated against the field's reference range. */
function ResultFlag({ field, value }: { field: ProtocolStepField; value: unknown }) {
  const flag = evaluateReferenceRange(field, value);
  if (!flag) return null;
  return (
    <span
      className={cn(
        "ml-2 inline-flex items-center rounded-full px-2 py-0.5 text-[10px] font-medium",
        flag === "normal"
          ? "bg-green-500/10 text-green-600 dark:text-green-400"
          : "bg-red-500/10 text-red-600 dark:text-red-400",
      )}
    >
      {flag === "normal" ? "Normal" : "Abnormal"}
    </span>
  );
}

function renderProtocolField(
  field: ProtocolStepField,
  value: unknown,
  onChange: (value: unknown) => void,
  disabled: boolean,
) {
  const label = (
    <Label key={`label-${field.id}`} htmlFor={field.id}>
      {field.name}
      {field.required && <span className="text-destructive ml-1">*</span>}
      {field.unit && (
        <span className="text-muted-foreground ml-1 text-xs font-normal">
          ({field.unit})
        </span>
      )}
      {field.referenceRange && (
        <span className="text-muted-foreground ml-1 text-xs font-normal">
          &middot; ref: {formatReferenceRange(field.referenceRange, field.unit)}
        </span>
      )}
      <ResultFlag field={field} value={value} />
    </Label>
  );

  switch (field.type) {
    case "checkbox":
      return (
        <div key={field.id} className="flex items-center gap-2">
          <Checkbox
            id={field.id}
            checked={(value as boolean) || false}
            onCheckedChange={onChange}
            disabled={disabled}
          />
          <Label htmlFor={field.id}>{field.name}</Label>
        </div>
      );
    case "temperature":
    case "volume":
    case "concentration":
    case "number":
      return (
        <div key={field.id} className="grid gap-2">
          {label}
          <Input
            id={field.id}
            type="number"
            value={(value as string) || ""}
            onChange={(e) =>
              onChange(e.target.value ? Number(e.target.value) : "")
            }
            disabled={disabled}
            placeholder={`Enter ${field.name.toLowerCase()}...`}
          />
        </div>
      );
    case "select":
      return (
        <div key={field.id} className="grid gap-2">
          {label}
          <Select
            value={(value as string) || ""}
            onValueChange={onChange}
            disabled={disabled}
          >
            <SelectTrigger>
              <SelectValue placeholder={`Select ${field.name.toLowerCase()}`} />
            </SelectTrigger>
            <SelectContent>
              {field.options?.map((opt) => (
                <SelectItem key={opt} value={opt}>
                  {opt}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      );
    case "image":
      return (
        <div key={field.id} className="grid gap-2">
          {label}
          <Input
            id={field.id}
            type="file"
            accept="image/*"
            disabled={disabled}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) onChange(file.name);
            }}
          />
        </div>
      );
    default:
      return (
        <div key={field.id} className="grid gap-2">
          {label}
          <Input
            id={field.id}
            value={(value as string) || ""}
            onChange={(e) => onChange(e.target.value)}
            disabled={disabled}
            placeholder={`Enter ${field.name.toLowerCase()}...`}
          />
        </div>
      );
  }
}
