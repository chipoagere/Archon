"use client";

import * as React from "react";
import Link from "next/link";
import {
  IconCheck,
  IconLoader2,
  IconAlertTriangle,
  IconKey,
  IconCircleCheck,
  IconExternalLink,
  IconTrash,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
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
import { installLicenceAction, removeLicenceAction } from "@/src/lib/actions/licence";
import {
  FEATURE_DESCRIPTIONS,
  TIER_FEATURES,
  TIER_LABELS,
  type Entitlements,
  type Tier,
} from "@/src/lib/licence/types";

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
  isOwner: boolean;
  isAdmin: boolean;
}

const PRICING: Record<Tier, { price: string; cadence: string; pitch: string }> = {
  community: {
    price: "Free",
    cadence: "self-hosted, unlimited users",
    pitch: "The full electronic lab notebook, sample pipeline and inventory. Yours permanently.",
  },
  professional: {
    price: "$600",
    cadence: "per laboratory / month",
    pitch: "Everything needed to assess and demonstrate compliance to an assessor.",
  },
  accredited: {
    price: "$2,200",
    cadence: "per laboratory / month",
    pitch: "Adds the validation documentation regulated buyers are required to hold.",
  },
};

const fmt = (d: Date | null) => (d ? new Date(d).toISOString().slice(0, 10) : "—");

export function BillingView({
  orgSlug,
  organizationId,
  organizationName,
  entitlements,
  verificationError,
  licence,
  isOwner,
  isAdmin,
}: Props) {
  const [token, setToken] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [confirmRemove, setConfirmRemove] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const install = async () => {
    setBusy(true);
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
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    setBusy(true);
    try {
      const result = await removeLicenceAction(orgSlug);
      if ("error" in result) {
        toast.error(result.error);
        return;
      }
      toast.success("Licence removed. This laboratory is now on the Community tier.");
      setConfirmRemove(false);
    } finally {
      setBusy(false);
    }
  };

  const copyOrgId = async () => {
    await navigator.clipboard.writeText(organizationId);
    setCopied(true);
    toast.success("Organization ID copied");
    setTimeout(() => setCopied(false), 2000);
  };

  const currentTier = entitlements.tier;

  return (
    <div className="flex flex-col gap-6 max-w-4xl">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Licence and billing</h1>
        <p className="text-sm text-muted-foreground mt-1">
          {organizationName}
        </p>
      </div>

      {verificationError && (
        <Card className="border-red-500/30 bg-red-500/[0.03]">
          <CardContent className="flex items-start gap-3 py-4">
            <IconAlertTriangle className="size-5 mt-0.5 shrink-0 text-red-500" />
            <div>
              <p className="font-medium text-sm">This licence could not be verified</p>
              <p className="text-sm text-muted-foreground mt-0.5">{verificationError}</p>
              <p className="text-sm text-muted-foreground mt-1">
                The laboratory has been returned to the Community tier. Your records are unaffected.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {entitlements.expired && (
        <Card className="border-amber-500/30 bg-amber-500/[0.04]">
          <CardContent className="flex items-start gap-3 py-4">
            <IconAlertTriangle className="size-5 mt-0.5 shrink-0 text-amber-500" />
            <div>
              <p className="font-medium text-sm">Your licence expired on {fmt(entitlements.expiresAt)}</p>
              <p className="text-sm text-muted-foreground mt-0.5">
                Compliance features are paused. Every record, the audit trail and all signatures
                remain intact and fully accessible &mdash; renew whenever you are ready.
              </p>
            </div>
          </CardContent>
        </Card>
      )}

      {entitlements.expiringSoon && !entitlements.expired && (
        <Card className="border-amber-500/25 bg-amber-500/[0.03]">
          <CardContent className="flex items-center gap-3 py-3.5">
            <IconAlertTriangle className="size-4 shrink-0 text-amber-500" />
            <p className="text-sm">
              Your licence expires on <strong>{fmt(entitlements.expiresAt)}</strong>. Renew to avoid
              interruption to compliance reporting.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Current plan */}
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
                currentTier === "community"
                  ? "bg-slate-500/10 text-slate-500 border-slate-500/25"
                  : "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/25",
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
              <Row label="Expires" value={fmt(licence.expiresAt)} />
              {licence.reference && <Row label="Reference" value={licence.reference} />}
              <Row
                label="Source"
                value={licence.source === "manual" ? "Invoice / manual" : licence.source}
              />
              {licence.note && <Row label="Note" value={licence.note} />}
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              This laboratory is running the free Community tier. The notebook, samples, protocols,
              inventory, audit trail and electronic signatures are all fully available.
            </p>
          )}

          {isOwner && licence && !entitlements.expired && (
            <Button variant="outline" size="sm" onClick={() => setConfirmRemove(true)} className="gap-1.5">
              <IconTrash className="size-3.5" />
              Remove licence
            </Button>
          )}
        </CardContent>
      </Card>

      {/* Plans */}
      <div>
        <h2 className="text-lg font-semibold tracking-tight mb-3">Plans</h2>
        <div className="grid gap-4 md:grid-cols-3">
          {(["community", "professional", "accredited"] as Tier[]).map((tier) => {
            const isCurrent = tier === currentTier;
            return (
              <Card
                key={tier}
                className={cn(
                  "flex flex-col",
                  isCurrent && "border-2 border-primary/40",
                  tier === "professional" && !isCurrent && "border-primary/20",
                )}
              >
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between gap-2">
                    <CardTitle className="text-base">{TIER_LABELS[tier]}</CardTitle>
                    {isCurrent && (
                      <Badge variant="outline" className="text-[10px]">
                        Current
                      </Badge>
                    )}
                  </div>
                  <div className="mt-2">
                    <span className="text-2xl font-bold tracking-tight">{PRICING[tier].price}</span>
                    <span className="text-xs text-muted-foreground ml-1.5">
                      {PRICING[tier].cadence}
                    </span>
                  </div>
                  <CardDescription className="mt-1.5">{PRICING[tier].pitch}</CardDescription>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col justify-between gap-4">
                  <ul className="space-y-2">
                    <li className="flex items-start gap-2 text-sm">
                      <IconCheck className="size-4 mt-0.5 shrink-0 text-emerald-500" />
                      <span>
                        {tier === "community"
                          ? "ELN, samples, protocols, SOPs, inventory"
                          : "Everything in " + TIER_LABELS[tier === "professional" ? "community" : "professional"]}
                      </span>
                    </li>
                    <li className="flex items-start gap-2 text-sm">
                      <IconCheck className="size-4 mt-0.5 shrink-0 text-emerald-500" />
                      <span>Tamper-evident audit trail &amp; e-signatures</span>
                    </li>
                    {TIER_FEATURES[tier]
                      .filter((f) => !TIER_FEATURES[tier === "accredited" ? "professional" : "community"].includes(f))
                      .map((f) => (
                        <li key={f} className="flex items-start gap-2 text-sm">
                          <IconCheck className="size-4 mt-0.5 shrink-0 text-emerald-500" />
                          <span>{FEATURE_DESCRIPTIONS[f].title}</span>
                        </li>
                      ))}
                  </ul>

                  {tier !== "community" && !isCurrent && isAdmin && (
                    <Button asChild variant={tier === "professional" ? "default" : "outline"} className="w-full gap-1.5">
                      <Link href={`/pricing?tier=${tier}&org=${encodeURIComponent(organizationId)}`} target="_blank">
                        Get {TIER_LABELS[tier]} <IconExternalLink className="size-3.5" />
                      </Link>
                    </Button>
                  )}
                </CardContent>
              </Card>
            );
          })}
        </div>
      </div>

      {/* Licence key entry */}
      {isAdmin && (
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base flex items-center gap-2">
              <IconKey className="size-4 text-muted-foreground" />
              Activate a licence key
            </CardTitle>
            <CardDescription>
              Paid by invoice or purchase order? Paste the licence key you were sent. It is verified
              offline &mdash; this deployment makes no outbound connection to activate.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="rounded-lg border bg-muted/30 p-3">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Your organization ID
              </p>
              <div className="flex items-center gap-2 mt-1.5">
                <code className="font-mono text-xs break-all">{organizationId}</code>
                <Button variant="ghost" size="sm" onClick={copyOrgId} className="h-6 shrink-0 px-2 text-xs">
                  {copied ? <IconCircleCheck className="size-3.5" /> : "Copy"}
                </Button>
              </div>
              <p className="text-xs text-muted-foreground mt-1.5">
                Quote this when requesting a quotation &mdash; licences are bound to it.
              </p>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="licence-key">Licence key</Label>
              <Textarea
                id="licence-key"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                rows={4}
                disabled={busy}
                placeholder="eyJ2IjoxLCJvcmciOiJvcmdf…"
                className="font-mono text-xs"
              />
            </div>

            <Button onClick={install} disabled={busy || !token.trim()} className="gap-2">
              {busy && <IconLoader2 className="size-4 animate-spin" />}
              Activate
            </Button>
          </CardContent>
        </Card>
      )}

      <AlertDialog open={confirmRemove} onOpenChange={setConfirmRemove}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remove this licence?</AlertDialogTitle>
            <AlertDialogDescription>
              This laboratory will return to the Community tier and compliance features will be
              paused. No records, audit entries or signatures are deleted, and you can re-activate
              the same key at any time before it expires.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={remove} disabled={busy}>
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
      <dt className="text-muted-foreground text-xs uppercase tracking-wider">{label}</dt>
      <dd className="font-medium sm:mt-0.5">{value}</dd>
    </div>
  );
}
