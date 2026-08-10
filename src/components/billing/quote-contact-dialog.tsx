"use client";

import * as React from "react";
import { IconCopy, IconCircleCheck } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";

interface Props {
  planName: string;
  salesEmail: string;
  children: React.ReactNode;
  /** Shown when the request comes from inside a deployment. */
  organizationName?: string;
  organizationId?: string;
}

/**
 * Asking for a quotation, by showing an address rather than collecting a form.
 *
 * Deliberately does nothing server-side. It replaced a form that stored the
 * request and tried to email it, which was a reasonable design and the wrong
 * one for right now: the notification depended on SMTP that is not configured,
 * so in practice a lead landed in a console nobody was watching and the
 * business found out about it late or not at all.
 *
 * Showing the address moves the whole exchange somewhere that already works —
 * a mailbox that is definitely read — at the cost of no record inside Archon.
 * That trade is right while there is one person handling every sale by hand,
 * and wrong once there is enough volume to lose track of one. The form is in
 * the git history for when that day comes.
 *
 * It shows the address rather than opening a `mailto:` link, because a
 * `mailto:` does nothing at all on a machine with no mail client configured —
 * which is most Windows desktops and every webmail user — and failing silently
 * is exactly what this is meant to stop.
 */
export function QuoteContactDialog({
  planName,
  salesEmail,
  children,
  organizationName,
  organizationId,
}: Props) {
  const [copied, setCopied] = React.useState<string | null>(null);

  const copy = async (value: string, what: string) => {
    await navigator.clipboard.writeText(value);
    setCopied(what);
    setTimeout(() => setCopied((current) => (current === what ? null : current)), 2000);
  };

  return (
    <Dialog>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[460px]">
        <DialogHeader>
          <DialogTitle>Request a quotation &mdash; {planName}</DialogTitle>
          <DialogDescription>
            Email us and we will reply with a written quotation and an invoice. No card, no account
            needed, and nothing is charged automatically.
          </DialogDescription>
        </DialogHeader>

        <div className="mt-2 rounded-lg border bg-muted/30 p-4">
          <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            Email us at
          </p>
          <div className="mt-2 flex flex-wrap items-center gap-2">
            <code className="text-sm font-medium break-all">{salesEmail}</code>
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1.5 px-2 text-xs"
              onClick={() => copy(salesEmail, "email")}
            >
              {copied === "email" ? (
                <IconCircleCheck className="size-3.5 text-emerald-500" />
              ) : (
                <IconCopy className="size-3.5" />
              )}
              {copied === "email" ? "Copied" : "Copy"}
            </Button>
          </div>
        </div>

        <div className="mt-1">
          <p className="text-sm font-medium">Please include</p>
          <ul className="mt-2 space-y-1.5 text-sm text-muted-foreground">
            <li>&middot; The plan you want &mdash; {planName}</li>
            <li>&middot; Your laboratory or institution, and country</li>
            <li>&middot; Number of sites</li>
            <li>&middot; Whether a purchase order is required</li>
          </ul>
        </div>

        {/* The identifier a licence is bound to. Including it means the key can
            be issued the moment payment clears, rather than after an exchange
            asking for it. Only known inside a deployment. */}
        {organizationId && (
          <div className="rounded-lg border bg-muted/30 p-4">
            <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
              And your organization ID
            </p>
            {organizationName && (
              <p className="mt-1 text-sm font-medium">{organizationName}</p>
            )}
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              <code className="font-mono text-xs break-all">{organizationId}</code>
              <Button
                size="sm"
                variant="ghost"
                className="h-6 shrink-0 gap-1.5 px-2 text-xs"
                onClick={() => copy(organizationId, "org")}
              >
                {copied === "org" ? (
                  <IconCircleCheck className="size-3.5 text-emerald-500" />
                ) : (
                  <IconCopy className="size-3.5" />
                )}
                {copied === "org" ? "Copied" : "Copy"}
              </Button>
            </div>
            <p className="mt-2 text-xs text-muted-foreground">
              Your licence is bound to this, so quoting it means we can issue your key as soon as
              payment clears.
            </p>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
