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
  IconMessageExclamation,
  IconBan,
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
  getVerificationContextAction,
  requestResultCorrectionAction,
  retractSampleReportAction,
  generateRetractionNoticeAction,
  emailRetractionNoticeAction,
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

type VerificationContext = {
  cannotVerify: boolean;
  pendingCorrections: { id: string; testName: string | null; note: string; requestedAt: Date }[];
  isRetracted: boolean;
  canRetract: boolean;
};

/**
 * The report card on a sample's detail page: generate/preview, verify (a
 * different scientist signs off), then email or print. Delivery buttons are
 * disabled until verified — the server enforces the same rule, this is just
 * so the reason is visible rather than discovered as an error.
 *
 * Also where a verifier who spots an error chooses a path instead of
 * silently editing the result themselves: "Request correction" sends it
 * back to whoever entered it, with a note; correcting it directly ("correct
 * and escalate") happens on the worksheet itself (see `WorksheetView`) and
 * automatically routes the report to a different, second verifier, since the
 * corrector becomes a performer the moment their fix lands.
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
  const [working, setWorking] = React.useState<"preview" | "print" | "notice-preview" | "notice-print" | null>(null);
  const [verCtx, setVerCtx] = React.useState<VerificationContext | null>(null);
  const [requestOpen, setRequestOpen] = React.useState(false);
  const [retractOpen, setRetractOpen] = React.useState(false);
  const [noticeEmailOpen, setNoticeEmailOpen] = React.useState(false);
  const [noticeEmailTo, setNoticeEmailTo] = React.useState("");
  const [sendingNotice, setSendingNotice] = React.useState(false);

  const refreshVerificationContext = React.useCallback(async () => {
    const result = await getVerificationContextAction(sampleId, orgSlug);
    if (result.success) setVerCtx(result);
  }, [sampleId, orgSlug]);

  React.useEffect(() => {
    if (eligible) refreshVerificationContext();
  }, [eligible, refreshVerificationContext]);

  const cannotVerify = verCtx?.cannotVerify ?? (!!currentUserId && testPerformerIds.includes(currentUserId));
  const isRetracted = verCtx?.isRetracted ?? false;
  const canRetract = verCtx?.canRetract ?? false;
  const pendingCorrections = verCtx?.pendingCorrections ?? [];

  const fetchHtml = async (): Promise<string | null> => {
    const result = await generateSampleReportAction(sampleId, orgSlug);
    if ("error" in result) {
      toast.error(result.error);
      return null;
    }
    return result.html;
  };

  const openHtmlInNewTab = (html: string, filename: string) => {
    const blob = new Blob([html], { type: "text/html;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const win = window.open(url, "_blank");
    if (!win) {
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60_000);
  };

  const printHtml = (html: string) => {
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

  const handlePreview = async () => {
    setWorking("preview");
    const html = await fetchHtml();
    setWorking(null);
    if (html) openHtmlInNewTab(html, `${sampleExternalId}-report.html`);
  };

  const handlePrint = async () => {
    setWorking("print");
    const html = await fetchHtml();
    setWorking(null);
    if (html) printHtml(html);
  };

  const handlePreviewNotice = async () => {
    setWorking("notice-preview");
    const result = await generateRetractionNoticeAction(sampleId, orgSlug);
    setWorking(null);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    openHtmlInNewTab(result.html, `${sampleExternalId}-retraction-notice.html`);
  };

  const handlePrintNotice = async () => {
    setWorking("notice-print");
    const result = await generateRetractionNoticeAction(sampleId, orgSlug);
    setWorking(null);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    printHtml(result.html);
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

  const handleSendNotice = async () => {
    if (!noticeEmailTo.trim()) return;
    setSendingNotice(true);
    const result = await emailRetractionNoticeAction({ sampleId, orgSlug, to: noticeEmailTo.trim() });
    setSendingNotice(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success(`Retraction notice sent to ${noticeEmailTo.trim()}`);
    setNoticeEmailOpen(false);
    setNoticeEmailTo("");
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
        {isRetracted && (
          <div className="flex items-start gap-2 rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2.5 text-sm">
            <IconBan className="h-4 w-4 mt-0.5 shrink-0 text-destructive" />
            <span className="text-destructive font-medium">
              RETRACTED — this report was pulled back after release. A corrected report must be
              verified and signed fresh before it can be delivered again.
            </span>
          </div>
        )}

        <div
          className={`flex items-start gap-2 rounded-lg border px-3 py-2.5 text-sm ${
            isVerified && !isRetracted
              ? "border-green-500/30 bg-green-500/5"
              : "border-amber-500/30 bg-amber-500/5"
          }`}
        >
          {isVerified && !isRetracted ? (
            <IconCircleCheck className="h-4 w-4 mt-0.5 shrink-0 text-green-600" />
          ) : (
            <IconAlertTriangle className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
          )}
          <span>
            {isVerified && !isRetracted
              ? "Verified by a different scientist. Ready to deliver."
              : "Not yet verified — a different scientist must review and sign before this can be emailed or printed."}
          </span>
        </div>

        {pendingCorrections.length > 0 && (
          <div className="space-y-2">
            {pendingCorrections.map((c) => (
              <div
                key={c.id}
                className="flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-500/[0.07] px-3 py-2.5 text-sm"
              >
                <IconMessageExclamation className="h-4 w-4 mt-0.5 shrink-0 text-amber-600" />
                <div>
                  <p className="font-medium">
                    Correction requested{c.testName ? ` — ${c.testName}` : ""}
                  </p>
                  <p className="text-muted-foreground">{c.note}</p>
                </div>
              </div>
            ))}
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" onClick={handlePreview} disabled={working !== null} className="gap-1.5">
            {working === "preview" ? (
              <IconLoader2 className="h-4 w-4 animate-spin" />
            ) : (
              <IconEye className="h-4 w-4" />
            )}
            Preview
          </Button>

          {!isVerified && !isRetracted && (
            <>
              <Button
                size="sm"
                onClick={() => setVerifyOpen(true)}
                disabled={cannotVerify || pendingCorrections.length > 0}
                title={
                  cannotVerify
                    ? "You performed or corrected testing on this sample — a different scientist must verify it."
                    : pendingCorrections.length > 0
                      ? "A correction is pending — it must be resolved before this report can be verified."
                      : undefined
                }
                className="gap-1.5"
              >
                <IconSignature className="h-4 w-4" />
                Verify &amp; Sign
              </Button>

              <Button variant="outline" size="sm" onClick={() => setRequestOpen(true)} className="gap-1.5">
                <IconMessageExclamation className="h-4 w-4" />
                Request correction
              </Button>
            </>
          )}

          <Button
            variant="outline"
            size="sm"
            onClick={handlePrint}
            disabled={!isVerified || isRetracted || working !== null}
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
            disabled={!isVerified || isRetracted}
            className="gap-1.5"
          >
            <IconMail className="h-4 w-4" />
            Email
          </Button>

          {isVerified && !isRetracted && canRetract && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setRetractOpen(true)}
              className="gap-1.5 text-destructive hover:text-destructive"
            >
              <IconBan className="h-4 w-4" />
              Retract
            </Button>
          )}

          {isRetracted && (
            <>
              <Button variant="outline" size="sm" onClick={handlePreviewNotice} disabled={working !== null} className="gap-1.5">
                {working === "notice-preview" ? <IconLoader2 className="h-4 w-4 animate-spin" /> : <IconEye className="h-4 w-4" />}
                Preview notice
              </Button>
              <Button variant="outline" size="sm" onClick={handlePrintNotice} disabled={working !== null} className="gap-1.5">
                {working === "notice-print" ? <IconLoader2 className="h-4 w-4 animate-spin" /> : <IconPrinter className="h-4 w-4" />}
                Print notice
              </Button>
              <Button variant="outline" size="sm" onClick={() => setNoticeEmailOpen(true)} className="gap-1.5">
                <IconMail className="h-4 w-4" />
                Email notice
              </Button>
            </>
          )}
        </div>

        {cannotVerify && !isVerified && !isRetracted && (
          <p className="text-xs text-muted-foreground">
            You performed or corrected testing on this sample, so you cannot also verify its report.
          </p>
        )}
      </CardContent>

      <VerifyReportDialog
        open={verifyOpen}
        onOpenChange={setVerifyOpen}
        orgSlug={orgSlug}
        sampleId={sampleId}
        sampleExternalId={sampleExternalId}
        onVerified={() => {
          setIsVerified(true);
          refreshVerificationContext();
        }}
      />

      <RequestCorrectionDialog
        open={requestOpen}
        onOpenChange={setRequestOpen}
        orgSlug={orgSlug}
        sampleId={sampleId}
        sampleExternalId={sampleExternalId}
        onRequested={refreshVerificationContext}
      />

      <RetractReportDialog
        open={retractOpen}
        onOpenChange={setRetractOpen}
        orgSlug={orgSlug}
        sampleId={sampleId}
        sampleExternalId={sampleExternalId}
        onRetracted={() => {
          setIsVerified(false);
          refreshVerificationContext();
        }}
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

      <Dialog open={noticeEmailOpen} onOpenChange={setNoticeEmailOpen}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Email retraction notice</DialogTitle>
            <DialogDescription>{sampleExternalId}</DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="notice-email-to">Recipient email</Label>
            <Input
              id="notice-email-to"
              type="email"
              value={noticeEmailTo}
              onChange={(e) => setNoticeEmailTo(e.target.value)}
              placeholder="clinician@hospital.org"
              disabled={sendingNotice}
              onKeyDown={(e) => {
                if (e.key === "Enter" && noticeEmailTo.trim() && !sendingNotice) handleSendNotice();
              }}
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setNoticeEmailOpen(false)} disabled={sendingNotice}>
              Cancel
            </Button>
            <Button onClick={handleSendNotice} disabled={sendingNotice || !noticeEmailTo.trim()}>
              {sendingNotice ? "Sending..." : "Send"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </Card>
  );
}

function RequestCorrectionDialog({
  open,
  onOpenChange,
  orgSlug,
  sampleId,
  sampleExternalId,
  onRequested,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  sampleId: string;
  sampleExternalId: string;
  onRequested: () => void;
}) {
  const [note, setNote] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) setNote("");
  }, [open]);

  const submit = async () => {
    setBusy(true);
    const result = await requestResultCorrectionAction({ sampleId, orgSlug, note });
    setBusy(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success("Correction requested. The report cannot be verified until it is resolved.");
    onOpenChange(false);
    onRequested();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <IconMessageExclamation className="size-5" />
            Request correction
          </DialogTitle>
          <DialogDescription>{sampleExternalId}</DialogDescription>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          Sends this back to whoever entered the result, with your note. They correct and resave
          it; the report cannot be verified until then. You will not need to touch the result
          yourself.
        </p>
        <div className="space-y-1.5">
          <Label htmlFor="correction-note">What is wrong, and what should change</Label>
          <Textarea
            id="correction-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            rows={4}
            disabled={busy}
            placeholder="e.g. Haemoglobin entered as 15.0 g/dL — worksheet reads 11.5. Please re-check and resave."
          />
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={submit} disabled={busy || !note.trim()}>
            {busy ? "Sending..." : "Send request"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function RetractReportDialog({
  open,
  onOpenChange,
  orgSlug,
  sampleId,
  sampleExternalId,
  onRetracted,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orgSlug: string;
  sampleId: string;
  sampleExternalId: string;
  onRetracted: () => void;
}) {
  const [reason, setReason] = React.useState("");
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    if (!open) setReason("");
  }, [open]);

  const submit = async () => {
    setBusy(true);
    const result = await retractSampleReportAction({ sampleId, orgSlug, reason });
    setBusy(false);
    if ("error" in result) {
      toast.error(result.error);
      return;
    }
    toast.success("Report retracted.", {
      description: "It stays visible, clearly flagged. Deliver a retraction notice to whoever already received it.",
    });
    onOpenChange(false);
    onRetracted();
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !busy && onOpenChange(v)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-destructive">
            <IconBan className="size-5" />
            Retract report
          </DialogTitle>
          <DialogDescription>{sampleExternalId}</DialogDescription>
        </DialogHeader>
        <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5">
          <IconAlertTriangle className="size-4 mt-0.5 shrink-0 text-destructive" />
          <p className="text-sm">
            This pulls back a released report. Nothing is deleted — the original signature and
            results stay on the record, and this report will go on showing a RETRACTED banner
            permanently. A corrected report can then be verified and released normally.
          </p>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="retract-reason">Reason (required)</Label>
          <Textarea
            id="retract-reason"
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
          <Button variant="destructive" onClick={submit} disabled={busy || !reason.trim()}>
            {busy ? "Retracting..." : "Retract report"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
