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
import { signRecordAction } from "@/src/lib/actions/signatures";
import {
  MEANING_STATEMENTS,
  MEANING_LABELS,
  type SignatureMeaning,
} from "@/src/lib/signatures/meanings";
import type { ResourceKind } from "@/src/lib/auth/access";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  resourceKind: ResourceKind;
  resourceType: string;
  resourceId: string;
  /** Exact content being signed — hashed to bind the signature to it. */
  content: string;
  recordLabel: string;
  /** Meanings offered. Defaults to the full set. */
  meanings?: SignatureMeaning[];
  defaultMeaning?: SignatureMeaning;
  /** Extra warning shown above the form, e.g. "this also finalizes the entry". */
  consequenceNote?: string;
  onSigned?: () => void;
}

const ALL_MEANINGS: SignatureMeaning[] = [
  "AUTHORSHIP",
  "REVIEW",
  "APPROVAL",
  "VERIFICATION",
  "RESPONSIBILITY",
  "WITNESS",
];

/**
 * Electronic signature capture — 21 CFR Part 11 §11.50 / §11.200.
 *
 * The password field is not a formality. Part 11 requires a signature executed
 * in a session to use at least two identification components; the session is
 * one, re-entering the password is the second. The affirmation text is shown
 * verbatim because it is stored verbatim and reproduced in the evidence pack.
 */
export function SignRecordDialog({
  open,
  onOpenChange,
  orgSlug,
  resourceKind,
  resourceType,
  resourceId,
  content,
  recordLabel,
  meanings = ALL_MEANINGS,
  defaultMeaning = "AUTHORSHIP",
  consequenceNote,
  onSigned,
}: Props) {
  const [busy, setBusy] = React.useState(false);
  const [meaning, setMeaning] = React.useState<SignatureMeaning>(defaultMeaning);
  const [password, setPassword] = React.useState("");
  const [reason, setReason] = React.useState("");

  React.useEffect(() => {
    if (!open) {
      setPassword("");
      setReason("");
      setMeaning(defaultMeaning);
    }
  }, [open, defaultMeaning]);

  const submit = async () => {
    setBusy(true);
    try {
      const result = await signRecordAction({
        orgSlug,
        resourceKind,
        resourceType,
        resourceId,
        content,
        meaning,
        password,
        reason: reason || undefined,
      });

      if ("error" in result) {
        toast.error(result.error);
        return;
      }

      toast.success("Record signed", {
        description: `${MEANING_LABELS[meaning]} · bound to a SHA-256 digest of the content.`,
      });
      onOpenChange(false);
      onSigned?.();
    } catch {
      toast.error("The record could not be signed.");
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
            Sign electronically
          </DialogTitle>
          <DialogDescription>{recordLabel}</DialogDescription>
        </DialogHeader>

        {consequenceNote && (
          <div className="flex items-start gap-2 rounded-lg border border-amber-500/25 bg-amber-500/[0.06] px-3 py-2.5">
            <IconAlertTriangle className="size-4 mt-0.5 shrink-0 text-amber-500" />
            <p className="text-sm">{consequenceNote}</p>
          </div>
        )}

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label>Meaning of this signature</Label>
            <Select
              value={meaning}
              onValueChange={(v) => setMeaning(v as SignatureMeaning)}
              disabled={busy}
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {meanings.map((m) => (
                  <SelectItem key={m} value={m}>
                    {MEANING_LABELS[m]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Shown verbatim because it is stored verbatim and reproduced to an assessor. */}
          <div className="rounded-lg border bg-muted/40 px-4 py-3">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground mb-1.5">
              You are affirming
            </p>
            <p className="text-sm italic">&ldquo;{MEANING_STATEMENTS[meaning]}&rdquo;</p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sig-reason">Reason (optional)</Label>
            <Textarea
              id="sig-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              disabled={busy}
              placeholder="Any context to record alongside the signature."
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="sig-password" className="flex items-center gap-1.5">
              <IconLock className="size-3.5" />
              Confirm your password
            </Label>
            <Input
              id="sig-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              disabled={busy}
              autoComplete="current-password"
              placeholder="Your account password"
              onKeyDown={(e) => {
                if (e.key === "Enter" && password && !busy) submit();
              }}
            />
            <p className="text-xs text-muted-foreground">
              Re-authentication is required at the moment of signing. Your name, role, the time, your
              IP address, and a digest of the exact content are recorded permanently.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !password} className="gap-2">
            {busy ? <IconLoader2 className="size-4 animate-spin" /> : <IconSignature className="size-4" />}
            Sign
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
