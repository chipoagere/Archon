"use client";

/**
 * "Correct and escalate" — the verifier noticed an error while reviewing a
 * clinical worksheet and fixes it themselves, right here, instead of sending
 * it back to whoever entered it (that path is "Request correction" on the
 * report card). A mandatory reason is captured because this correction is
 * what the eventual second verifier reads to understand what changed and
 * why — see `correctAndEscalateResultAction`.
 *
 * Choosing this path does not require picking a second verifier by hand:
 * the moment the correction lands, this person becomes a test performer on
 * the sample and is excluded from verifying their own fix the same way any
 * other performer is, which is what routes the report to someone else.
 */

import * as React from "react";
import { IconAlertTriangle, IconEdit } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { coerceFieldValue } from "@/src/lib/lab/field-types";
import { resultValue, type Worksheet, type WorksheetTest } from "@/src/lib/lab/worksheet";
import { correctAndEscalateResultAction } from "@/src/lib/actions/lab-results";
import { DynamicFieldInput, type DynamicFieldDefinition } from "./dynamic-field-form";

function flattenTests(worksheet: Worksheet): WorksheetTest[] {
  const out: WorksheetTest[] = [];
  const walk = (nodes: WorksheetTest[]) => {
    for (const node of nodes) {
      out.push(node);
      if (node.children.length) walk(node.children);
    }
  };
  for (const section of worksheet.sections) walk(section.tests);
  return out;
}

export function CorrectAndEscalateDialog({
  open,
  onOpenChange,
  orgSlug,
  sampleId,
  worksheet,
  onCorrected,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  sampleId: string;
  worksheet: Worksheet;
  onCorrected: () => void;
}) {
  const nodes = React.useMemo(() => flattenTests(worksheet).filter((n) => !n.test.formula), [worksheet]);
  const [testId, setTestId] = React.useState<string>("");
  const [value, setValue] = React.useState<unknown>(null);
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setTestId("");
      setValue(null);
      setReason("");
    }
  }, [open]);

  const selected = nodes.find((n) => n.test.id === testId) ?? null;

  const field: DynamicFieldDefinition | null = selected
    ? {
        id: selected.test.id,
        label: selected.test.name,
        fieldType: selected.test.resultType,
        config: { options: selected.test.options, precision: selected.test.precision ?? undefined },
        required: false,
      }
    : null;

  const selectTest = (id: string) => {
    setTestId(id);
    const node = nodes.find((n) => n.test.id === id);
    setValue(node ? resultValue(node.result) : null);
  };

  const submit = async () => {
    if (!selected || !field) return;
    setBusy(true);
    const coerced = coerceFieldValue(field, value);
    const result = await correctAndEscalateResultAction({
      orgSlug,
      sampleId,
      testId: selected.test.id,
      value: coerced,
      reason,
    });
    setBusy(false);
    if ("error" in result && result.error) {
      toast.error(result.error);
      return;
    }
    toast.success(`${selected.test.name} corrected.`, {
      description: "This now needs sign-off from a different, second verifier.",
    });
    onOpenChange(false);
    onCorrected();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IconEdit className="size-5" />
            Correct and escalate
          </DialogTitle>
          <DialogDescription>{worksheet.sampleType.name}</DialogDescription>
        </DialogHeader>

        <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.06] px-3 py-2.5">
          <IconAlertTriangle className="size-4 mt-0.5 shrink-0 text-amber-600" />
          <p className="text-sm">
            You will be correcting this result yourself. Doing so means you can no longer verify
            this report — it will need sign-off from a different, second person.
          </p>
        </div>

        <div className="space-y-1.5">
          <Label>Test</Label>
          <Select value={testId} onValueChange={selectTest} disabled={busy}>
            <SelectTrigger>
              <SelectValue placeholder="Choose a test" />
            </SelectTrigger>
            <SelectContent>
              {nodes.map((n) => (
                <SelectItem key={n.test.id} value={n.test.id}>
                  {n.test.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {field && (
          <div className="space-y-1.5">
            <Label>Corrected value</Label>
            <DynamicFieldInput field={field} value={value} onChange={setValue} disabled={busy} />
          </div>
        )}

        <div className="space-y-1.5">
          <Label htmlFor="escalate-reason">What was wrong, and what you changed it to (required)</Label>
          <Textarea
            id="escalate-reason"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            rows={3}
            disabled={busy}
          />
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !selected || !reason.trim()}>
            {busy ? "Saving..." : "Save correction"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
