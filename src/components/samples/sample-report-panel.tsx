"use client";

import * as React from "react";
import {
  IconFileText,
  IconEye,
  IconPrinter,
  IconMail,
  IconSignature,
  IconCircleCheck,
  IconAlertTriangle,
  IconLoader2,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import {
  generateSampleReportAction,
  emailSampleReportAction,
} from "@/src/lib/actions/sample-reports";
import { VerifyReportDialog } from "./verify-report-dialog";

interface Props {
  orgSlug: string;
  sampleId: string;
  sampleExternalId: string;
  /** True once the sample has reached a point where a report makes sense to show. */
  eligible: boolean;
  /** A verified, non-stale signature already exists — enables delivery. */
  isVerified: boolean;
  currentUserId?: string;
  /** Who ran the test(s) — the verifier must not be one of these. Empty when unknown/no tests yet. */
  testPerformerIds: string[];
}

/**
 * The report card on a sample's detail page: generate/preview, verify (a
 * different scientist signs off), then email or print. Delivery buttons are
 * disabled until verified — the server enforces the same rule, this is just
 * so the reason is visible rather than discovered as an error.
 */
export function SampleReportPanel({
  orgSlug,
  sampleId,
  sampleExternalId,
  eligible,
  isVerified: initialIsVerified,
  currentUserId,
  testPerformerIds,
}: Props) {
  const [isVerified, setIsVerified] = React.useState(initialIsVerified);
  const [verifyOpen, setVerifyOpen] = React.useState(false);
  const [emailOpen, setEmailOpen] = React.useState(false);
  const [emailTo, setEmailTo] = React.useState("");
  const [sendingEmail, setSendingEmail] = React.useState(false);
  const [working, setWorking] = React.useState<"preview" | "print" | null>(null);

  const cannotVerify = !!currentUserId && testPerformerIds.includes(currentUserId);

  const fetchHtml = async (): Promise<string | null> => {
    const result = await generateSampleReportAction(sampleId, orgSlug);
    if ("error" in result) {
      toast.error(result.error);
      return null;
    }
    return result.html;
  };

  const handlePreview = async () => {
    setWorking("preview");
    const html = await fetchHtml();
    setWorking(null);
    if (!html) return;

    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, "_blank");
    if (!win) {
      const a = document.createElement("a");
      a.href = url;
      a.download = `${sampleExternalId}-report.html`;
      a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const handlePrint = async () => {
    setWorking("print");
    const html = await fetchHtml();
    setWorking(null);
    if (!html) return;

    const win = window.open("", "_blank", "width=900,height=700");
    if (!win) {
      toast.error("Your browser blocked the print window — allow pop-ups for this site.");
      return;
    }
    // Print-on-load, written directly (not a blob URL) so the same-origin
    // script that triggers it is allowed to run — same approach as the
    // stockroom shelf labels.
    win.document.write(html.replace("<body>", '<body onload="window.print()">'));
    win.document.close();
  };

  const handleSendEmail = async () => {
    if (!emailTo.trim()) return;
    setSendingEmail(true);
    const result = await emailSampleReportAction({ sampleId, orgSlug, to: emailTo.trim() });
    setSendingEmail(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success(`Report sent to ${emailTo.trim()}`);
    setEmailOpen(false);
    setEmailTo("");
  };

  if (!eligible) return null;

  return (
    <Card className="shadow-none border-muted/60">
      <CardHeader>
        <CardTitle className="text-sm flex items-center gap-2">
          <IconFileText className="h-4 w-4" />
          Report
        </CardTitle>
        <CardDescription>Compiled from every stage and test result on this sample.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
            isVerified
              ? "border-green-500/30 bg-green-500/5"
              : "border-amber-500/30 bg-amber-500/5"
          }`}
        >
          {isVerified ? (
            <IconCircleCheck className="h-4 w-4 mt-0.5 shrink-0 text-green-600" />
          ) : (
            <IconAlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
          )}
          <span>
            {isVerified
              ? "Verified by a second scientist. Ready to deliver."
              : "Not yet verified — a different scientist must review and sign before this can be emailed or printed."}
          </span>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handlePreview} disabled={working !== null} className="gap-1.5">
            {working === "preview" ? (
              <IconLoader2 className="h-4 w-4 animate-spin" />
            ) : (
              <IconEye className="h-4 w-4" />
            )}
            Preview
          </Button>

          {!isVerified && (
            <Button
              size="sm"
              onClick={() => setVerifyOpen(true)}
              disabled={cannotVerify}
              title={cannotVerify ? "You performed testing on this sample — a different scientist must verify it." : undefined}
              className="gap-1.5"
            >
              <IconSignature className="h-4 w-4" />
              Verify &amp; Sign
            </Button>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            disabled={!isVerified || working !== null}
            className="gap-1.5"
          >
            {working === "print" ? (
              <IconLoader2 className="h-4 w-4 animate-spin" />
            ) : (
              <IconPrinter className="h-4 w-4" />
            )}
            Print
          </Button>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setEmailOpen(true)}
            disabled={!isVerified}
            className="gap-1.5"
          >
            <IconMail className="h-4 w-4" />
            Email
          </Button>
        </div>

        {cannotVerify && !isVerified && (
          <p className="text-xs text-muted-foreground">
            You ran a test on this sample, so you cannot also verify its report.
          </p>
        )}
      </CardContent>

      <VerifyReportDialog
        open={verifyOpen}
        onOpenChange={setVerifyOpen}
        orgSlug={orgSlug}
        sampleId={sampleId}
        sampleExternalId={sampleExternalId}
        onVerified={() => setIsVerified(true)}
      />

      <Dialog open={emailOpen} onOpenChange={setEmailOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Email report</DialogTitle>
            <DialogDescription>{sampleExternalId}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="report-email-to">Recipient email</Label>
            <Input
              id="report-email-to"
              type="email"
              value={emailTo}
              onChange={(e) => setEmailTo(e.target.value)}
              placeholder="clinician@hospital.org"
              disabled={sendingEmail}
              onKeyDown={(e) => {
                if (e.key === "Enter" && emailTo.trim() && !sendingEmail) handleSendEmail();
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setEmailOpen(false)} disabled={sendingEmail}>
              Cancel
            </Button>
            <Button onClick={handleSendEmail} disabled={sendingEmail || !emailTo.trim()}>
              {sendingEmail ? "Sending..." : "Send"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}
