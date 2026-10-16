"use client";

/**
 * A sample's worksheet: the test entry page assembled from its sample type's
 * tree, not hard-coded.
 *
 * This is the direct answer to the specification's routing requirement —
 * clicking a sample opens the sheet for *its* type, built from whatever the
 * admin has configured for that type right now. Add a test under "Blood" in
 * Settings and the very next time somebody opens a blood worksheet, it is
 * there.
 */

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { format } from "date-fns";
import {
  IconAlertTriangle,
  IconArrowLeft,
  IconBan,
  IconDeviceFloppy,
  IconEdit,
  IconFunction,
  IconUser,
} from "@tabler/icons-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { cn } from "@/src/lib/utils";
import { formatAge, formatRange } from "@/src/lib/lab/reference-range";
import { coerceFieldValue } from "@/src/lib/lab/field-types";
import { resultValue, type Worksheet, type WorksheetTest } from "@/src/lib/lab/worksheet";
import { saveResultsAction } from "@/src/lib/actions/lab-results";
import { advanceSampleAction } from "@/src/lib/actions/samples";
import {
  DynamicFieldInput,
  type DynamicFieldDefinition,
} from "./dynamic-field-form";
import { RejectSampleDialog } from "@/src/components/samples/reject-sample-dialog";
import { ResultFlagBadge } from "./result-flag-badge";
import { SampleReportPanel } from "@/src/components/samples/sample-report-panel";
import { CorrectAndEscalateDialog } from "./correct-and-escalate-dialog";
import type { LabFieldDefinition, SampleResult } from "@/src/lib/db/schema";

export type WorksheetSampleInfo = {
  id: string;
  externalId: string;
  status: string;
  currentStage: string;
  collectedAt: Date | null;
  createdAt: Date;
};

export type WorksheetPatientInfo = {
  id: string;
  fullName: string;
  sex: string;
  dateOfBirth: string | Date | null;
  hospitalNumber: string | null;
};

export function WorksheetView({
  orgSlug,
  sample,
  patient,
  worksheet,
  fields,
  fieldValues,
  canReject,
  reportVerified,
  currentUserId,
  testPerformerIds,
}: {
  orgSlug: string;
  sample: WorksheetSampleInfo;
  patient: WorksheetPatientInfo | null;
  worksheet: Worksheet;
  fields: LabFieldDefinition[];
  fieldValues: Record<string, unknown>;
  canReject: boolean;
  reportVerified: boolean;
  currentUserId?: string;
  testPerformerIds: string[];
}) {
  const router = useRouter();
  const [values, setValues] = React.useState<Record<string, unknown>>(() => {
    const initial: Record<string, unknown> = {};
    for (const test of worksheet.allTests) {
      const result = findResult(worksheet, test.id);
      initial[test.id] = resultValue(result);
    }
    return initial;
  });
  const [dirty, setDirty] = React.useState<Set<string>>(new Set());
  const [saving, setSaving] = React.useState(false);
  const [rejectOpen, setRejectOpen] = React.useState(false);
  const [escalateOpen, setEscalateOpen] = React.useState(false);

  const rejected = sample.status === "REJECTED";
  const locked = rejected;

  const set = (testId: string, value: unknown) => {
    setValues((prev) => ({ ...prev, [testId]: value }));
    setDirty((prev) => new Set(prev).add(testId));
  };

  const save = async () => {
    if (dirty.size === 0) {
      toast.info("Nothing to save.");
      return;
    }
    setSaving(true);
    const entries = [...dirty].map((testId) => ({ testId, value: values[testId] }));
    const result = await saveResultsAction({ orgSlug, sampleId: sample.id, entries });
    setSaving(false);

    if (!("success" in result) || !result.success) {
      toast.error(("error" in result && result.error) || "Failed to save results");
      return;
    }

    setDirty(new Set());
    if (result.criticals.length) {
      toast.error(
        `Critical: ${result.criticals.map((c) => `${c.test} (${c.flag.replace("CRITICAL_", "")})`).join(", ")}`,
        { duration: 8000 },
      );
    } else {
      toast.success(`${result.saved} result${result.saved === 1 ? "" : "s"} saved.`);
    }
    router.refresh();
  };

  const advance = async () => {
    setSaving(true);
    const result = await advanceSampleAction(sample.id, orgSlug);
    setSaving(false);
    if ("error" in result && result.error) toast.error(result.error);
    else {
      toast.success("Moved to the next stage.");
      router.refresh();
    }
  };

  const progress = worksheet.totalTests
    ? Math.round((worksheet.completedTests / worksheet.totalTests) * 100)
    : 0;

  return (
    <div className="p-6 h-full flex flex-col gap-5 overflow-auto bg-muted/5">
      <div className="flex items-start justify-between gap-4">
        <div className="space-y-1">
          <Link
            href={`/${orgSlug}/clinical`}
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <IconArrowLeft className="h-3 w-3" />
            Worklist
          </Link>
          <h1 className="text-2xl font-bold tracking-tight font-mono">{sample.externalId}</h1>
          <p className="text-sm text-muted-foreground">
            {worksheet.sampleType.name} worksheet · Registered{" "}
            {format(new Date(sample.createdAt), "PPp")}
            {sample.collectedAt && ` · Collected ${format(new Date(sample.collectedAt), "PPp")}`}
          </p>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          {rejected ? (
            <Badge variant="destructive" className="gap-1">
              <IconBan className="h-3 w-3" />
              Rejected
            </Badge>
          ) : (
            <Badge variant={sample.status === "COMPLETED" ? "default" : "secondary"}>
              {sample.status === "COMPLETED" ? "Complete" : sample.currentStage}
            </Badge>
          )}
        </div>
      </div>

      {patient && (
        <Card className="shadow-none border-muted/60">
          <CardContent className="py-3 flex items-center gap-4 flex-wrap">
            <div className="flex items-center gap-1.5">
              <IconUser className="h-4 w-4 text-muted-foreground" />
              <Link
                href={`/${orgSlug}/clinical/patients/${patient.id}`}
                className="text-sm font-medium hover:underline"
              >
                {patient.fullName}
              </Link>
            </div>
            <span className="text-xs text-muted-foreground">
              {patient.hospitalNumber ?? "No hospital number"}
            </span>
            <span className="text-xs text-muted-foreground">{patient.sex.toLowerCase()}</span>
            <span className="text-xs text-muted-foreground">{formatAge(patient.dateOfBirth)}</span>
          </CardContent>
        </Card>
      )}

      {rejected && (
        <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-4 py-3">
          <IconBan className="h-4 w-4 mt-0.5 shrink-0 text-destructive" />
          <p className="text-sm text-destructive">
            This sample was rejected at the quality gate. Results cannot be entered.
          </p>
        </div>
      )}

      {fields.length > 0 && (
        <Card className="shadow-none">
          <CardHeader>
            <CardTitle className="text-sm">Specimen details</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-xs text-muted-foreground">
              {fieldSummary(fields, fieldValues)}
            </p>
          </CardContent>
        </Card>
      )}

      <div className="flex items-center gap-3">
        <div className="flex-1 h-1.5 rounded-full bg-muted overflow-hidden">
          <div
            className="h-full bg-primary transition-all"
            style={{ width: `${progress}%` }}
          />
        </div>
        <span className="text-xs text-muted-foreground shrink-0">
          {worksheet.completedTests} / {worksheet.totalTests} resulted
        </span>
      </div>

      <div className="space-y-4">
        {worksheet.sections.map((section) => (
          <Card key={section.group?.id ?? "__ungrouped"} className="shadow-none">
            {section.group && (
              <CardHeader className="pb-3">
                <CardTitle className="text-sm">{section.group.name}</CardTitle>
              </CardHeader>
            )}
            <CardContent className={cn(!section.group && "pt-5")}>
              <div className="divide-y">
                {section.tests.map((node) => (
                  <TestNodeRow
                    key={node.test.id}
                    node={node}
                    values={values}
                    onChange={set}
                    disabled={locked}
                  />
                ))}
              </div>
            </CardContent>
          </Card>
        ))}

        {worksheet.sections.length === 0 && (
          <Card className="shadow-none border-dashed">
            <CardContent className="py-8 text-center text-sm text-muted-foreground">
              No tests are configured for {worksheet.sampleType.name} yet.
            </CardContent>
          </Card>
        )}
      </div>

      <div className="flex items-center gap-2 sticky bottom-4 z-10">
        <Button onClick={save} disabled={saving || locked || dirty.size === 0} className="gap-2">
          <IconDeviceFloppy className="h-4 w-4" />
          {saving ? "Saving…" : `Save results${dirty.size ? ` (${dirty.size})` : ""}`}
        </Button>
        {!locked && sample.status !== "COMPLETED" && (
          <Button variant="outline" onClick={advance} disabled={saving}>
            Advance to next stage
          </Button>
        )}
        {canReject && !locked && (
          <Button
            variant="outline"
            className="text-destructive hover:text-destructive gap-2"
            onClick={() => setRejectOpen(true)}
          >
            <IconBan className="h-4 w-4" />
            Reject
          </Button>
        )}
      </div>

      <SampleReportPanel
        orgSlug={orgSlug}
        sampleId={sample.id}
        sampleExternalId={sample.externalId}
        eligible={!rejected}
        isVerified={reportVerified}
        currentUserId={currentUserId}
        testPerformerIds={testPerformerIds}
      />

      {!rejected && !reportVerified && (
        <div>
          <Button variant="outline" size="sm" className="gap-1.5" onClick={() => setEscalateOpen(true)}>
            <IconEdit className="h-4 w-4" />
            Correct a result &amp; escalate
          </Button>
          <p className="text-xs text-muted-foreground mt-1">
            Reviewing and found an error? Fix it here with a reason — it will route to a
            different, second verifier instead of sending it back to whoever entered it.
          </p>
        </div>
      )}

      <CorrectAndEscalateDialog
        open={escalateOpen}
        onOpenChange={setEscalateOpen}
        orgSlug={orgSlug}
        sampleId={sample.id}
        worksheet={worksheet}
        onCorrected={() => router.refresh()}
      />

      <RejectSampleDialog
        open={rejectOpen}
        onOpenChange={setRejectOpen}
        orgSlug={orgSlug}
        sampleId={sample.id}
        sampleExternalId={sample.externalId}
        stageName={sample.currentStage}
        onRejected={() => window.location.reload()}
      />
    </div>
  );
}

function TestNodeRow({
  node,
  values,
  onChange,
  disabled,
  indent = false,
}: {
  node: WorksheetTest;
  values: Record<string, unknown>;
  onChange: (testId: string, value: unknown) => void;
  disabled: boolean;
  indent?: boolean;
}) {
  const { test } = node;
  const field: DynamicFieldDefinition = {
    id: test.id,
    label: test.name,
    fieldType: test.resultType,
    config: {
      options: test.options,
      precision: test.precision ?? undefined,
      helpText: test.formula ? "Calculated — not entered by hand." : undefined,
    },
    required: false,
  };

  const coerced = coerceFieldValue(field, values[test.id]);

  return (
    <div className={cn("py-2.5", indent && "pl-6 border-l ml-2")}>
      <div className="grid gap-2 sm:grid-cols-[1fr_auto] sm:items-start">
        <div>
          <Label htmlFor={test.id} className="text-sm flex items-center gap-1.5 flex-wrap">
            {test.name}
            {test.unit && <span className="text-muted-foreground font-normal text-xs">({test.unit})</span>}
            {test.formula && (
              <Badge variant="secondary" className="text-[10px] gap-1">
                <IconFunction className="h-2.5 w-2.5" />
                Calculated
              </Badge>
            )}
            {node.requested && <Badge variant="outline" className="text-[10px]">Requested</Badge>}
          </Label>
          {test.referenceRanges.length > 0 && (
            <p className="text-[11px] text-muted-foreground">
              Ref: {test.referenceRanges.map((r) => formatRange(r, test.unit)).join(" / ")}
            </p>
          )}
          {!test.formula && test.referenceRanges.length === 0 && (test.resultType === "INTEGER" || test.resultType === "DECIMAL") && (
            <p className="text-[11px] text-amber-700 flex items-center gap-1">
              <IconAlertTriangle className="h-3 w-3" />
              No reference range configured
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 sm:min-w-[220px]">
          <div className="flex-1">
            <DynamicFieldInput
              field={field}
              value={coerced}
              onChange={(v) => onChange(test.id, v)}
              disabled={disabled || !!test.formula}
            />
          </div>
          {node.result && <ResultFlagBadge flag={node.result.flag} />}
        </div>
      </div>

      {node.children.length > 0 && (
        <div className="mt-2 space-y-2">
          {node.children.map((child) => (
            <TestNodeRow
              key={child.test.id}
              node={child}
              values={values}
              onChange={onChange}
              disabled={disabled}
              indent
            />
          ))}
        </div>
      )}
    </div>
  );
}

function findResult(worksheet: Worksheet, testId: string): SampleResult | null {
  for (const section of worksheet.sections) {
    for (const node of section.tests) {
      if (node.test.id === testId) return node.result;
      for (const child of node.children) {
        if (child.test.id === testId) return child.result;
      }
    }
  }
  return null;
}

function fieldSummary(fields: LabFieldDefinition[], values: Record<string, unknown>): string {
  const parts = fields
    .map((f) => {
      const v = values[f.id];
      if (v === undefined || v === null || v === "") return null;
      const display = Array.isArray(v) ? v.join(", ") : v === true ? "Yes" : v === false ? "No" : String(v);
      return `${f.label}: ${display}`;
    })
    .filter(Boolean);
  return parts.length ? parts.join(" · ") : "Nothing recorded.";
}
