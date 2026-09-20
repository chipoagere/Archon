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
import { toast } from "sonner";
import { verifySampleReportAction } from "@/src/lib/actions/sample-reports";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  sampleId: string;
  sampleExternalId: string;
  onVerified: () => void;
}

/**
 * Second-scientist sign-off on a sample report.
 *
 * A dedicated dialog rather than the generic `SignRecordDialog` because
 * verifying a report carries one extra rule a generic signer must not
 * enforce for everything it signs: the verifier cannot be whoever ran the
 * test. That check happens server-side in `verifySampleReportAction`, which
 * then signs through the same `signRecordAction` every other signature in
 * Archon goes through — see that action's comment for why.
 */
export function VerifyReportDialog({
  open,
  onOpenChange,
  orgSlug,
  sampleId,
  sampleExternalId,
  onVerified,
}: Props) {
  const [busy, setBusy] = React.useState(false);
  const [password, setPassword] = React.useState("");
  const [reason, setReason] = React.useState("");

  React.useEffect(() => {
    if (!open) {
      setPassword("");
      setReason("");
    }
  }, [open]);

  const submit = async () => {
    setBusy(true);
    try {
      const result = await verifySampleReportAction({
        sampleId,
        orgSlug,
        password,
        reason: reason || undefined,
      });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      toast.success("Report verified", {
        description: "Signed and bound to the current results. It can now be delivered.",
      });
      onOpenChange(false);
      onVerified();
    } catch {
      toast.error("The report could not be verified.");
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
            Verify &amp; sign report
          </DialogTitle>
          <DialogDescription>{sampleExternalId}</DialogDescription>
        </DialogHeader>

        <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2.5">
          <IconAlertTriangle className="size-4 mt-0.5 shrink-0 text-amber-500" />
          <p className="text-sm">
            You must not be the scientist who ran this test — Archon checks and refuses the
            signature if you are. This releases the report to be emailed or printed.
          </p>
        </div>

        <div className="space-y-4">
          <div className="rounded-lg border bg-muted/40 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
              You are affirming
            </p>
            <p className="text-sm italic">
              &ldquo;I certify that I have independently verified the contents of this record
              against the source data.&rdquo;
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="verify-reason">Reason / notes (optional)</Label>
            <Textarea
              id="verify-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              disabled={busy}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="verify-password" className="flex items-center gap-1.5">
              <IconLock className="size-3.5" />
              Confirm your password
            </Label>
            <Input
              id="verify-password"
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
              Your name, role, the time, your IP address and a digest of the results are recorded
              permanently with the signature.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !password} className="gap-2">
            {busy ? <IconLoader2 className="size-4 animate-spin" /> : <IconSignature className="size-4" />}
            Verify &amp; sign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
