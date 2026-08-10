"use client";

import * as React from "react";
import { IconLoader2, IconCircleCheck, IconMail } from "@tabler/icons-react";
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
  DialogTrigger,
} from "@/components/ui/dialog";
import { submitQuoteRequestAction } from "@/src/lib/actions/quotes";
import type { PlanId } from "@/src/lib/licence/plans";

interface Props {
  planId: PlanId;
  planName: string;
  /** Rendered as the trigger. */
  children: React.ReactNode;
  /** Prefilled when the request comes from inside a deployment. */
  defaults?: { laboratory?: string; contactName?: string; email?: string };
  /** Present only from the billing page — binds the request to the laboratory. */
  orgSlug?: string;
  salesEmail?: string;
}

/**
 * Asking for a quotation.
 *
 * This replaced a `mailto:` link, which looked like it worked and frequently
 * did not: it depends on the visitor having a mail client configured, does
 * nothing at all on the machines that do not, and leaves no record either way.
 * A lead lost that way is indistinguishable from no interest — and with every
 * paid plan sold by quotation, this form is the only revenue path there is.
 *
 * The submission is stored server-side before any email is attempted, so a
 * request survives a deployment with no mail configured.
 */
export function QuoteRequestDialog({
  planId,
  planName,
  children,
  defaults,
  orgSlug,
  salesEmail,
}: Props) {
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [done, setDone] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  const [form, setForm] = React.useState({
    contactName: defaults?.contactName ?? "",
    email: defaults?.email ?? "",
    laboratory: defaults?.laboratory ?? "",
    country: "",
    message: "",
    website: "", // honeypot
  });

  const set = (key: keyof typeof form) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => ({ ...f, [key]: e.target.value }));

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const result = await submitQuoteRequestAction({ plan: planId, orgSlug, ...form });
      if ("error" in result && result.error) {
        setError(result.error);
        return;
      }
      setDone(true);
    } catch {
      setError(
        salesEmail
          ? `Something went wrong. Email ${salesEmail} and we will pick it up from there.`
          : "Something went wrong. Please try again.",
      );
    } finally {
      setBusy(false);
    }
  };

  const reset = (nextOpen: boolean) => {
    setOpen(nextOpen);
    if (!nextOpen) {
      // Let the close animation finish before clearing.
      setTimeout(() => {
        setDone(false);
        setError(null);
      }, 200);
    }
  };

  return (
    <Dialog open={open} onOpenChange={reset}>
      <DialogTrigger asChild>{children}</DialogTrigger>
      <DialogContent className="sm:max-w-[480px]">
        {done ? (
          <>
            <DialogHeader>
              <DialogTitle className="flex items-center gap-2">
                <IconCircleCheck className="size-5 text-emerald-500" />
                Request received
              </DialogTitle>
              <DialogDescription>
                We have your request for {planName}. Expect a written quotation by email within two
                business days &mdash; it will come from{" "}
                {salesEmail ? <strong>{salesEmail}</strong> : "us"}, so add that to your safe
                senders if your institution filters heavily.
              </DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button onClick={() => reset(false)}>Close</Button>
            </DialogFooter>
          </>
        ) : (
          <form onSubmit={submit}>
            <DialogHeader>
              <DialogTitle>Request a quotation &mdash; {planName}</DialogTitle>
              <DialogDescription>
                We reply with a written quotation and an invoice. No card, no account needed, and
                nothing is charged automatically.
              </DialogDescription>
            </DialogHeader>

            <div className="grid gap-4 py-5">
              <div className="grid gap-1.5">
                <Label htmlFor="q-lab">Laboratory or institution</Label>
                <Input
                  id="q-lab"
                  required
                  value={form.laboratory}
                  onChange={set("laboratory")}
                  placeholder="Harare Central Laboratory"
                  disabled={busy}
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="q-name">Your name</Label>
                  <Input
                    id="q-name"
                    required
                    value={form.contactName}
                    onChange={set("contactName")}
                    disabled={busy}
                  />
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="q-country">Country</Label>
                  <Input
                    id="q-country"
                    value={form.country}
                    onChange={set("country")}
                    placeholder="Zimbabwe"
                    disabled={busy}
                  />
                </div>
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="q-email">Email</Label>
                <Input
                  id="q-email"
                  type="email"
                  required
                  value={form.email}
                  onChange={set("email")}
                  placeholder="you@laboratory.org"
                  disabled={busy}
                />
              </div>

              <div className="grid gap-1.5">
                <Label htmlFor="q-message">
                  Anything else <span className="text-muted-foreground">(optional)</span>
                </Label>
                <Textarea
                  id="q-message"
                  rows={3}
                  value={form.message}
                  onChange={set("message")}
                  placeholder="Number of sites, accreditation you are working to, whether a purchase order is required…"
                  disabled={busy}
                />
              </div>

              {/* Honeypot — off-screen rather than display:none, which some bots
                  detect. Never announced to assistive technology. */}
              <div aria-hidden className="absolute left-[-9999px] top-auto h-px w-px overflow-hidden">
                <label htmlFor="q-website">Website</label>
                <input
                  id="q-website"
                  tabIndex={-1}
                  autoComplete="off"
                  value={form.website}
                  onChange={set("website")}
                />
              </div>

              {error && (
                <p className="rounded-md border border-red-500/30 bg-red-500/[0.04] px-3 py-2 text-sm text-red-600 dark:text-red-400">
                  {error}
                </p>
              )}
            </div>

            <DialogFooter>
              <Button type="submit" disabled={busy} className="gap-2">
                {busy ? <IconLoader2 className="size-4 animate-spin" /> : <IconMail className="size-4" />}
                Send request
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
