"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  IconCheck,
  IconLoader2,
  IconAlertTriangle,
  IconKey,
  IconCircleCheck,
  IconTrash,
  IconTicket,
  IconCreditCard,
  IconFileInvoice,
  IconMail,
  IconSparkles,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { toast } from "sonner";
import { cn } from "@/src/lib/utils";
import {
  installLicenceAction,
  removeLicenceAction,
  startTrialAction,
} from "@/src/lib/actions/licence";
import { redeemPilotCodeAction } from "@/src/lib/actions/pilot";
import { startCheckoutAction, confirmPendingOrderAction } from "@/src/lib/actions/checkout";
import { PLANS, addedFeatures, type PlanId } from "@/src/lib/licence/plans";
import {
  FEATURE_DESCRIPTIONS,
  TIER_LABELS,
  type Entitlements,
} from "@/src/lib/licence/types";
import type { ProviderId } from "@/src/lib/payments/types";
import { COMPANY } from "@/src/lib/legal/company";
import { QuoteContactDialog } from "./quote-contact-dialog";

interface ProviderSummary {
  id: ProviderId;
  label: string;
  blurb: string;
}

interface Props {
  orgSlug: string;
  organizationId: string;
  organizationName: string;
  entitlements: Entitlements;
  verificationError: string | null;
  licence: {
    tier: string;
    issuedAt: Date;
    expiresAt: Date;
    reference: string | null;
    note: string | null;
    source: string;
  } | null;
  providers: ProviderSummary[];
  // No `code` here on purpose: this is a client component, so anything in it is
  // shipped to every administrator of every laboratory — see PILOT_CODE.
  pilot: {
    remaining: number;
    total: number;
    durationDays: number;
    available: boolean;
    alreadyRedeemed: boolean;
  };
  latestOrder: {
    id: string;
    status: string;
    provider: string;
    failureReason: string | null;
  } | null;
  returnedOrderId: string | null;
  returnedStatus: string | null;
  isOwner: boolean;
  isAdmin: boolean;
  /** False once this laboratory has ever held a licence - one trial per lab. */
  trialAvailable: boolean;
  trialDays: number;
}

/** Where every quotation request goes. One place to change it. */
const SALES_EMAIL = COMPANY.email.sales.value ?? "";

const fmt = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "—");

const SOURCE_LABELS: Record<string, string> = {
  trial: "Evaluation period",
  manual: "Invoice / licence key",
  pilot: "Pilot programme",
  stripe: "Card (Stripe)",
  paynow: "Paynow",
};

export function BillingView({
  orgSlug,
  organizationId,
  organizationName,
  entitlements,
  verificationError,
  licence,
  providers,
  pilot,
  latestOrder,
  returnedOrderId,
  returnedStatus,
  isOwner,
  isAdmin,
  trialAvailable,
  trialDays,
}: Props) {
  const router = useRouter();
  const [token, setToken] = React.useState("");
  const [pilotInput, setPilotInput] = React.useState("");
  const [busy, setBusy] = React.useState<string | null>(null);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const currentTier = entitlements.tier;
  /**
   * Read-only, rather than "on the free tier": there is no free tier any more.
   * This is a laboratory that has not started its evaluation, or whose licence
   * has run out. Those two read very differently to the person looking at the
   * page, so `trialAvailable` separates them wherever it matters.
   */
  const readOnly = entitlements.readOnly;
  const onTrial = licence?.source === "trial" && !entitlements.expired;

  /**
   * Confirm a payment the customer has just returned from.
   *
   * Paynow's result callback can be delayed, or blocked entirely by a firewall
   * in front of a self-hosted deployment — in which case the customer is
   * looking at a page that says read-only immediately after paying. Polling on
   * return closes that window. Idempotent server-side, so it cannot double-grant.
   */
  React.useEffect(() => {
    if (!returnedOrderId || returnedStatus === "cancelled") return;
    if (latestOrder?.status === "paid") return;

    let cancelled = false;
    void (async () => {
      const result = await confirmPendingOrderAction(orgSlug, returnedOrderId);
      if (cancelled) return;
      if ("success" in result && result.status === "paid") {
        toast.success("Payment confirmed — your licence is active.");
        router.refresh();
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [orgSlug, returnedOrderId, returnedStatus, latestOrder?.status, router]);

  const install = async () => {
    setBusy("install");
    try {
      const result = await installLicenceAction(orgSlug, token);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`${result.tierLabel} licence activated`, {
        description: `Valid until ${result.expiresAt.slice(0, 10)}.`,
      });
      setToken("");
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  /**
   * Start the evaluation period.
   *
   * Only reachable when `trialAvailable`, and refused on the server as well -
   * `startTrial` decides inside its own transaction, so two administrators
   * clicking at once cannot produce two trials.
   */
  const beginTrial = async () => {
    setBusy("trial");
    try {
      const result = await startTrialAction(orgSlug);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`${result.tierLabel} unlocked for ${result.days} days`, {
        description: result.expiresAt
          ? `Your evaluation runs until ${result.expiresAt.slice(0, 10)}.`
          : undefined,
      });
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  const redeemPilot = async () => {
    setBusy("pilot");
    try {
      const result = await redeemPilotCodeAction(orgSlug, pilotInput);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success(`${result.tierLabel} unlocked for ${result.durationDays} days`, {
        description: `Your pilot runs until ${result.expiresAt.slice(0, 10)}; after that the laboratory is read-only until a licence is installed.`,
      });
      setPilotInput("");
      router.refresh();
    } finally {
      setBusy(null);
    }
  };

  const buy = async (planId: PlanId, providerId: ProviderId) => {
    setBusy(`${planId}:${providerId}`);
    try {
      const result = await startCheckoutAction(orgSlug, planId, providerId);
      if ("error" in result) {
        toast.error(result.error);
        setBusy(null);
        return;
      }
      // Leaving the app entirely — keep the spinner until navigation happens.
      window.location.href = result.redirectUrl;
    } catch {
      toast.error("Could not start checkout.");
      setBusy(null);
    }
  };

  const remove = async () => {
    setBusy("remove");
    try {
      const result = await removeLicenceAction(orgSlug);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Licence removed. This laboratory is now read-only.", {
        description: "Its records stay readable and exportable. Install a licence to resume work.",
      });
      setConfirmRemove(false);
      router.refresh();
    } finally {
      setBusy(null);
    }
  };



  const copyOrgId = async () => {
    await navigator.clipboard.writeText(organizationId);
    setCopied(true);
    toast.success("Organization ID copied");
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="flex max-w-4xl flex-col gap-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Licence and billing</h1>
        <p className="mt-1 text-sm text-muted-foreground">{organizationName}</p>
      </div>

      {/* ── Alerts ─────────────────────────────────────────────────────── */}

      {returnedStatus === "cancelled" && (
        <Notice tone="muted">
          Checkout was cancelled. Nothing has been charged and your laboratory is unchanged.
        </Notice>
      )}

      {latestOrder?.status === "pending" && returnedStatus !== "cancelled" && (
        <Notice tone="amber" icon>
          <p className="text-sm font-medium">A payment is still being confirmed</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Your {SOURCE_LABELS[latestOrder.provider] ?? latestOrder.provider} payment has not been
            confirmed yet. Mobile money can take a few minutes. This page updates itself when it
            arrives, and your licence activates automatically.
          </p>
        </Notice>
      )}

      {latestOrder?.status === "failed" && (
        <Notice tone="red" icon>
          <p className="text-sm font-medium">The last payment attempt did not complete</p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            {latestOrder.failureReason ?? "No further detail was returned."} Nothing has been
            charged. You can try again below, or pay by invoice.
          </p>
        </Notice>
      )}

      {verificationError && (
        <Notice tone="red" icon>
          <p className="text-sm font-medium">This licence could not be verified</p>
          <p className="mt-0.5 text-sm text-muted-foreground">{verificationError}</p>
          <p className="mt-1 text-sm text-muted-foreground">
            The laboratory is read-only meanwhile. Your records are unaffected and stay readable
            and exportable.
          </p>
        </Notice>
      )}

      {entitlements.expired && (
        <Notice tone="red" icon>
          <p className="text-sm font-medium">
            {entitlements.source === "trial"
              ? `Your evaluation ended on ${fmt(entitlements.expiresAt)}`
              : `Your licence expired on ${fmt(entitlements.expiresAt)}`}{" "}
            &mdash; this laboratory is read-only
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            Recording new work is paused. Every record, the audit trail and all signatures remain
            intact, readable, searchable and exportable &mdash; indefinitely, with no deletion and
            no time limit. A licence resumes exactly where you left off.
          </p>
        </Notice>
      )}

      {entitlements.inGrace && (
        <Notice tone="amber" icon>
          <p className="text-sm font-medium">
            Your licence expired on {fmt(entitlements.expiresAt)} — everything still works until{" "}
            {fmt(entitlements.graceEndsAt)}
          </p>
          <p className="mt-0.5 text-sm text-muted-foreground">
            We hold capabilities open for a short grace period so a renewal moving through
            procurement does not interrupt your work. Request a quotation below and we will invoice
            you. After {fmt(entitlements.graceEndsAt)} the laboratory becomes read-only &mdash; your
            records, audit trail and signatures are unaffected either way.
          </p>
        </Notice>
      )}

      {entitlements.expiringSoon && !entitlements.expired && !entitlements.inGrace && (
        <Notice tone="amber" icon>
          <p className="text-sm">
            {onTrial ? "Your evaluation ends on " : "Your licence expires on "}
            <strong>{fmt(entitlements.expiresAt)}</strong>.{" "}
            {onTrial
              ? "After that the laboratory is read-only until a licence is installed. Institutional purchase orders take weeks, so it is worth asking for the invoice now."
              : "Renew to avoid an interruption to recording and to compliance reporting."}
          </p>
        </Notice>
      )}

      {/* ── Current plan ───────────────────────────────────────────────── */}

      <Card>
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="text-base">Current plan</CardTitle>
              <CardDescription>What this laboratory can use today.</CardDescription>
            </div>
            <Badge
              variant="outline"
              className={cn(
                "text-xs",
                readOnly
                  ? "border-slate-500/25 bg-slate-500/10 text-slate-500"
                  : "border-emerald-500/25 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
              )}
            >
              {TIER_LABELS[currentTier]}
            </Badge>
          </div>
        </CardHeader>
        <CardContent className="space-y-4">
          {licence && !entitlements.expired ? (
            <dl className="grid gap-2 text-sm sm:grid-cols-2">
              <Row label="Issued" value={fmt(licence.issuedAt)} />
              <Row
                label={entitlements.inGrace ? "Expired" : "Expires"}
                value={fmt(licence.expiresAt)}
              />
              {entitlements.inGrace && (
                <Row label="Grace ends" value={fmt(entitlements.graceEndsAt)} />
              )}
              {licence.reference && <Row label="Reference" value={licence.reference} />}
              <Row label="Source" value={SOURCE_LABELS[licence.source] ?? licence.source} />
              {licence.note && <Row label="Note" value={licence.note} />}
            </dl>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">
                This laboratory holds no current licence, so it is{" "}
                <strong className="font-medium text-foreground">read-only</strong>. Everything it
                has already recorded &mdash; entries, samples, protocols, inventory, the audit
                trail and every signature &mdash; stays readable, searchable and exportable,
                indefinitely. Recording new work needs a licence.
              </p>

              {isAdmin && trialAvailable && (
                <div className="rounded-lg border bg-muted/30 p-4">
                  <p className="text-sm font-medium">
                    This laboratory has not used its evaluation period
                  </p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    {trialDays} days of {TIER_LABELS.max}, with nothing to pay and nothing to
                    cancel. One per laboratory.
                  </p>
                  <Button
                    size="sm"
                    className="mt-3 gap-1.5"
                    disabled={busy !== null}
                    onClick={beginTrial}
                  >
                    <IconSparkles className="size-3.5" />
                    {busy === "trial" ? "Starting..." : `Start the ${trialDays}-day evaluation`}
                  </Button>
                </div>
              )}
            </div>
          )}

          {isOwner && licence && !entitlements.expired && (
            <Button
              variant="outline"
              size="sm"
              onClick={() => setConfirmRemove(true)}
              className="gap-1.5"
            >
              <IconTrash className="size-3.5" />
              Remove licence
            </Button>
          )}
        </CardContent>
      </Card>

      {/* ── Pilot programme ────────────────────────────────────────────── */}

      {isAdmin && readOnly && !pilot.alreadyRedeemed && pilot.available && (
        <Card className="border-2 border-dashed">
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <IconTicket className="size-4 text-primary" />
              Have a pilot code?
              <Badge variant="outline" className="ml-1 text-[10px]">
                {pilot.remaining} of {pilot.total} left
              </Badge>
            </CardTitle>
            <CardDescription>
              Unlocks every capability for {pilot.durationDays} days, free &mdash; twice the
              standard evaluation. It expires on its own and leaves this laboratory read-only;
              nothing is lost and nothing auto-renews.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-wrap gap-2">
              <Input
                value={pilotInput}
                onChange={(e) => setPilotInput(e.target.value)}
                placeholder="Enter your pilot code"
                disabled={busy !== null}
                className="max-w-xs font-mono"
                aria-label="Pilot code"
              />
              <Button onClick={redeemPilot} disabled={busy !== null || !pilotInput.trim()} className="gap-2">
                {busy === "pilot" && <IconLoader2 className="size-4 animate-spin" />}
                Redeem
              </Button>
            </div>
            <p className="text-xs text-muted-foreground">
              One pilot per laboratory. Codes are issued directly rather than published &mdash; if
              you would like one of the {pilot.total} places, write to{" "}
              {SALES_EMAIL ? (
                <a href={`mailto:${SALES_EMAIL}`} className="underline underline-offset-4">
                  {SALES_EMAIL}
                </a>
              ) : (
                "our sales address"
              )}
              .
            </p>
          </CardContent>
        </Card>
      )}

      {pilot.alreadyRedeemed && readOnly && (
        <Notice tone="muted">
          This laboratory has already used its pilot. To continue with the paid capabilities, choose
          a plan below or ask us for an invoice.
        </Notice>
      )}

      {/* ── Plans ──────────────────────────────────────────────────────── */}

      <div>
        <h2 className="mb-1 text-lg font-semibold tracking-tight">Plans</h2>
        <p className="mb-4 text-sm text-muted-foreground">
          Unlimited users at every tier, priced per laboratory per year. Professional is invoiced at
          its published price; Accredited and Network are quoted, because both include work scoped
          to your deployment. Either way we invoice you, then send a licence key.
        </p>

        <div className="grid gap-4 md:grid-cols-2">
          {PLANS.map((plan) => {
            const isCurrent = plan.tier === currentTier && plan.selfServe;
            const added = addedFeatures(plan);

            return (
              <Card
                key={plan.id}
                className={cn(
                  "flex flex-col",
                  isCurrent && "border-2 border-primary/40",
                  plan.featured && !isCurrent && "border-primary/25",
                )}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">{plan.name}</CardTitle>
                    {isCurrent && (
                      <Badge variant="outline" className="text-[10px]">
                        Current
                      </Badge>
                    )}
                    {!plan.selfServe && (
                      <Badge variant="outline" className="text-[10px]">
                        Quotation
                      </Badge>
                    )}
                  </div>
                  <div className="mt-2">
                    <span className="text-2xl font-bold tracking-tight">{plan.price}</span>
                    <span className="ml-1.5 text-xs text-muted-foreground">{plan.cadence}</span>
                  </div>
                  <CardDescription className="mt-1.5">{plan.buyer}</CardDescription>
                </CardHeader>

                <CardContent className="flex flex-1 flex-col gap-4">
                  <ul className="space-y-2">
                    {plan.inherits && (
                      <li className="text-sm font-medium">
                        Everything in {PLANS.find((p) => p.id === plan.inherits)?.name}, plus
                      </li>
                    )}
                    {added.map((f) => (
                      <li key={f} className="flex items-start gap-2 text-sm">
                        <IconCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                        <span>{FEATURE_DESCRIPTIONS[f].title}</span>
                      </li>
                    ))}
                    {added.length === 0 && (
                      <li className="flex items-start gap-2 text-sm">
                        <IconCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                        <span>{plan.highlights[0]}</span>
                      </li>
                    )}
                  </ul>

                  <div className="mt-auto space-y-2 border-t pt-4">
                    {plan.annualUsdCents === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Always available. Nothing to buy.
                      </p>
                    ) : isCurrent ? (
                      <p className="text-xs text-muted-foreground">
                        This is your current plan. To renew, request a quotation and we will send a
                        fresh licence key.
                      </p>
                    ) : plan.selfServe && providers.length > 0 ? (
                      /* Card checkout, shown only when the plan is sold self-serve
                         *and* a provider is configured. Both are currently false, so
                         this branch is dormant — flipping `selfServe` in plans.ts
                         brings it back with no code change here. */
                      <>
                        {providers.map((provider) => (
                          <Button
                            key={provider.id}
                            onClick={() => buy(plan.id, provider.id)}
                            disabled={busy !== null}
                            variant={provider.id === "stripe" ? "default" : "outline"}
                            className="w-full gap-2"
                          >
                            {busy === `${plan.id}:${provider.id}` ? (
                              <IconLoader2 className="size-4 animate-spin" />
                            ) : (
                              <IconCreditCard className="size-4" />
                            )}
                            {provider.label}
                          </Button>
                        ))}
                        <p className="text-[11px] leading-snug text-muted-foreground">
                          {providers.map((p) => p.blurb).join(" ")}
                        </p>
                      </>
                    ) : (
                      <>
                        <QuoteContactDialog
                          planName={plan.name}
                          salesEmail={SALES_EMAIL}
                          organizationName={organizationName}
                          organizationId={organizationId}
                        >
                          <Button
                            className="w-full gap-2"
                            variant={plan.featured ? "default" : "outline"}
                          >
                            <IconMail className="size-4" />
                            Request a quotation
                          </Button>
                        </QuoteContactDialog>
                        <p className="text-[11px] leading-snug text-muted-foreground">
                          We reply with a quotation and an invoice. Once it is settled we send a
                          licence key you paste in below.
                        </p>
                      </>
                    )}
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* ── Invoice / licence key ──────────────────────────────────────── */}

      {isAdmin && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="flex items-center gap-2 text-base">
              <IconFileInvoice className="size-4 text-muted-foreground" />
              Activating a licence you have been sent
            </CardTitle>
            <CardDescription>
              Every paid plan is sold by quotation and invoice. Once payment clears we email you a
              licence key &mdash; paste it below. Licences are bound to the identifier here, so
              quote it in any correspondence.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Your organization ID
              </p>
              <div className="mt-1.5 flex items-center gap-2">
                <code className="break-all font-mono text-xs">{organizationId}</code>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={copyOrgId}
                  className="h-6 shrink-0 px-2 text-xs"
                >
                  {copied ? <IconCircleCheck className="size-3.5" /> : "Copy"}
                </Button>
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="licence-key" className="flex items-center gap-1.5">
                <IconKey className="size-3.5 text-muted-foreground" />
                Activate a licence key
              </Label>
              <Textarea
                id="licence-key"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                rows={4}
                disabled={busy !== null}
                placeholder="eyJ2IjoxLCJvcmciOiJvcmdf…"
                className="font-mono text-xs"
              />
              <p className="text-xs text-muted-foreground">
                Verified offline &mdash; this deployment makes no outbound connection to activate.
              </p>
            </div>

            <Button onClick={install} disabled={busy !== null || !token.trim()} className="gap-2">
              {busy === "install" && <IconLoader2 className="size-4 animate-spin" />}
              Activate
            </Button>
          </CardContent>
        </Card>
      )}

      <p className="text-xs leading-relaxed text-muted-foreground">
        An expired or removed licence makes this laboratory read-only: new work cannot be recorded
        until a licence is installed. It never removes access to your records &mdash; every entry,
        sample, protocol, dataset, audit entry and signature stays readable and exportable,
        indefinitely, with no deletion and no time limit. See our{" "}
        <Link href="/legal/terms" className="underline underline-offset-4">
          terms
        </Link>
        .
      </p>

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this licence?</AlertDialogTitle>
            <AlertDialogDescription>
              This laboratory will become read-only: nobody will be able to record new work &mdash;
              no notebook entries, samples, inventory movements or attendance &mdash; and the
              compliance tooling will be paused. No records, audit entries or signatures are
              deleted, everything stays readable and exportable, and you can re-install the same
              key at any time before it expires.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy !== null}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={remove} disabled={busy !== null}>
              Remove licence
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 sm:block">
      <dt className="text-xs uppercase tracking-wider text-muted-foreground">{label}</dt>
      <dd className="font-medium sm:mt-0.5">{value}</dd>
    </div>
  );
}

function Notice({
  tone,
  icon,
  children,
}: {
  tone: "amber" | "red" | "muted";
  icon?: boolean;
  children: React.ReactNode;
}) {
  const tones = {
    amber: "border-amber-500/30 bg-amber-500/[0.04] text-amber-500",
    red: "border-red-500/30 bg-red-500/[0.03] text-red-500",
    muted: "border-border bg-muted/30 text-muted-foreground",
  } as const;

  return (
    <Card className={cn("border", tones[tone].split(" ").slice(0, 2).join(" "))}>
      <CardContent className="flex items-start gap-3 py-4">
        {icon && (
          <IconAlertTriangle className={cn("mt-0.5 size-5 shrink-0", tones[tone].split(" ")[2])} />
        )}
        <div className="min-w-0 text-sm">{children}</div>
      </CardContent>
    </Card>
  );
}
