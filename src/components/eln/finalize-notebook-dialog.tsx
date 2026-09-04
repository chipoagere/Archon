"use client";

import * as React from "react";
import { IconLoader2, IconSignature, IconLock, IconAlertTriangle } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { finalizeNotebookAction } from "@/src/lib/actions/notebooks";

type Meaning = "AUTHORSHIP" | "REVIEW" | "APPROVAL" | "VERIFICATION";

const STATEMENTS: Record<Meaning, string> = {
  AUTHORSHIP:
    "I certify that I am the author of this record and that it is a complete and accurate account of the work performed.",
  REVIEW:
    "I certify that I have reviewed this record and that it is complete, accurate and consistent with the supporting data.",
  APPROVAL: "I approve this record and authorise its use for its intended purpose.",
  VERIFICATION:
    "I certify that I have independently verified the contents of this record against the source data.",
};

const LABELS: Record<Meaning, string> = {
  AUTHORSHIP: "Authorship",
  REVIEW: "Review",
  APPROVAL: "Approval",
  VERIFICATION: "Verification",
};

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  notebookId: string;
  notebookTitle: string;
  /** Serialized editor content, so the signature binds to what is on screen. */
  content?: string;
  onFinalized: () => void;
}

/**
 * Finalization is the moment a laboratory asserts a record is complete and
 * accurate, so it is captured as an electronic signature rather than a plain
 * confirmation. Signing and finalizing happen in one server action: if
 * re-authentication fails, the entry stays in draft.
 */
export function FinalizeNotebookDialog({
  open,
  onOpenChange,
  orgSlug,
  notebookId,
  notebookTitle,
  content,
  onFinalized,
}: Props) {
  const [busy, setBusy] = React.useState(false);
  const [meaning, setMeaning] = React.useState<Meaning>("AUTHORSHIP");
  const [password, setPassword] = React.useState("");
  const [reason, setReason] = React.useState("");

  React.useEffect(() => {
    if (!open) {
      setPassword("");
      setReason("");
      setMeaning("AUTHORSHIP");
    }
  }, [open]);

  const submit = async () => {
    setBusy(true);
    try {
      const result = await finalizeNotebookAction({
        id: notebookId,
        orgSlug,
        content,
        password,
        meaning,
        reason: reason || undefined,
      });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      toast.success("Entry finalized and signed", {
        description: "The record is now immutable and bound to your signature.",
      });
      onOpenChange(false);
      onFinalized();
    } catch {
      toast.error("The entry could not be finalized.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IconSignature className="size-5" />
            Finalize and sign
          </DialogTitle>
          <DialogDescription>{notebookTitle}</DialogDescription>
        </DialogHeader>

        <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2.5">
          <IconAlertTriangle className="size-4 mt-0.5 shrink-0 text-amber-500" />
          <p className="text-sm">
            Finalizing locks this entry permanently. Only an administrator can reopen it, and doing
            so is recorded in the audit trail as an override.
          </p>
        </div>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Meaning of this signature</Label>
            <Select value={meaning} onValueChange={(v) => setMeaning(v as Meaning)} disabled={busy}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {(Object.keys(LABELS) as Meaning[]).map((m) => (
                  <SelectItem key={m} value={m}>
                    {LABELS[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-lg border bg-muted/40 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
              You are affirming
            </p>
            <p className="text-sm italic">&ldquo;{STATEMENTS[meaning]}&rdquo;</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fin-reason">Reason (optional)</Label>
            <Textarea
              id="fin-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              disabled={busy}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fin-password" className="flex items-center gap-1.5">
              <IconLock className="size-3.5" />
              Confirm your password
            </Label>
            <Input
              id="fin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
              autoComplete="current-password"
              onKeyDown={(e) => {
                if (e.key === "Enter" && password && !busy) submit();
              }}
            />
            <p className="text-xs text-muted-foreground">
              Your name, role, the time, your IP address and a SHA-256 digest of this entry are
              recorded permanently with the signature.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !password} className="gap-2">
            {busy ? <IconLoader2 className="size-4 animate-spin" /> : <IconSignature className="size-4" />}
            Finalize and sign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
