"use client";

import * as React from "react";
import Link from "next/link";
import {
  IconMinus,
  IconPlus,
  IconCheck,
  IconAlertTriangle,
  IconLoader2,
  IconPackage,
  IconMapPin,
  IconArrowLeft,
  IconTruckDelivery,
} from "@tabler/icons-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/src/lib/utils";
import {
  takeOutStockAction,
  type TakeOutItem,
  type TakeOutResult,
} from "@/src/lib/actions/stock-takeout";

/**
 * Taking stock out, on a phone.
 *
 * One screen, one decision: how many. Everything else — what it is, who is
 * taking it, when — is already known, so asking for it again would be asking
 * somebody holding a box to type things the system can see.
 *
 * Sized for a thumb: large quantity controls and a full-width confirm, because
 * this is used standing in a store cupboard, not at a desk.
 */
export function TakeOutView({
  orgSlug,
  token,
  item,
  error,
}: {
  orgSlug: string;
  token: string;
  item: TakeOutItem | null;
  error: string | null;
}) {
  const [quantity, setQuantity] = React.useState(1);
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<TakeOutResult | null>(null);
  const [failure, setFailure] = React.useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    setFailure(null);
    const outcome = await takeOutStockAction({ orgSlug, token, quantity });
    setBusy(false);

    if ("error" in outcome) {
      setFailure(outcome.error);
      return;
    }
    setResult(outcome.data);
  };

  // ── Bad or unknown label ──────────────────────────────────────────────────
  if (error || !item) {
    return (
      <Shell orgSlug={orgSlug}>
        <div className="rounded-xl border border-destructive/40 bg-destructive/5 p-6 text-center space-y-3">
          <IconAlertTriangle className="h-8 w-8 text-destructive mx-auto" />
          <p className="text-sm text-destructive">{error ?? "That label was not recognised."}</p>
          <Button variant="outline" asChild className="w-full">
            <Link href={`/${orgSlug}/inventory/stockroom`}>Go to the stockroom</Link>
          </Button>
        </div>
      </Shell>
    );
  }

  // ── Done ──────────────────────────────────────────────────────────────────
  if (result) {
    return (
      <Shell orgSlug={orgSlug}>
        <div className="rounded-xl border p-6 text-center space-y-4">
          <div className="h-14 w-14 rounded-full bg-emerald-500/10 text-emerald-600 flex items-center justify-center mx-auto">
            <IconCheck className="h-7 w-7" />
          </div>

          <div className="space-y-1">
            <p className="text-lg font-semibold">
              {result.quantity} {result.unit} taken
            </p>
            <p className="text-sm text-muted-foreground">{result.itemName}</p>
            <p className="text-xs text-muted-foreground">
              Recorded against {result.takenByName}
            </p>
          </div>

          <div className="rounded-lg bg-muted/50 p-3">
            <p className="text-sm">
              <span className="font-semibold tabular-nums">{result.remaining}</span>{" "}
              {result.unit} left
            </p>
          </div>

          {result.lowStock && (
            <div className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-left space-y-1">
              <p className="text-xs font-medium text-amber-700 dark:text-amber-500">
                This is at or below its reorder point.
              </p>
              {result.reorder?.raised ? (
                <p className="text-[11px] text-muted-foreground flex items-start gap-1.5">
                  <IconTruckDelivery className="h-3.5 w-3.5 shrink-0 mt-0.5" />
                  {result.reorder.reference} raised — {result.reorder.reason}
                </p>
              ) : (
                <p className="text-[11px] text-muted-foreground">
                  {result.reorder?.reason ?? "Let the stockroom know."}
                </p>
              )}
            </div>
          )}

          <div className="space-y-2 pt-1">
            <Button
              variant="outline"
              className="w-full h-11"
              onClick={() => {
                setResult(null);
                setQuantity(1);
              }}
              disabled={result.remaining === 0}
            >
              Take more
            </Button>
            <Button asChild className="w-full h-11">
              <Link href={`/${orgSlug}/inventory/stockroom`}>Done</Link>
            </Button>
          </div>
        </div>
      </Shell>
    );
  }

  const max = item.quantity;
  const outOfStock = max === 0;

  // ── Take out ──────────────────────────────────────────────────────────────
  return (
    <Shell orgSlug={orgSlug}>
      <div className="rounded-xl border overflow-hidden">
        <div className="p-5 space-y-3 border-b">
          <div className="flex items-start gap-3">
            <div className="h-10 w-10 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
              <IconPackage className="h-5 w-5" />
            </div>
            <div className="min-w-0">
              <h1 className="text-lg font-semibold leading-tight">{item.name}</h1>
              {item.description && (
                <p className="text-xs text-muted-foreground mt-0.5">{item.description}</p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <Badge
              variant={outOfStock ? "destructive" : item.quantity <= item.minimumQuantity ? "secondary" : "outline"}
            >
              {item.quantity} {item.unit} in stock
            </Badge>
            {item.location && (
              <span className="inline-flex items-center gap-1 text-muted-foreground">
                <IconMapPin className="h-3 w-3" />
                {item.location}
              </span>
            )}
            {item.catalogNumber && (
              <span className="text-muted-foreground font-mono">{item.catalogNumber}</span>
            )}
          </div>
        </div>

        {outOfStock ? (
          <div className="p-5 text-center space-y-3">
            <p className="text-sm text-muted-foreground">
              There is none of this left to take.
            </p>
            <Button variant="outline" asChild className="w-full h-11">
              <Link href={`/${orgSlug}/inventory/stockroom`}>Back to the stockroom</Link>
            </Button>
          </div>
        ) : (
          <div className="p-5 space-y-5">
            <div className="space-y-3">
              <Label className="text-sm">How many are you taking?</Label>

              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-14 w-14 shrink-0 text-lg"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  disabled={quantity <= 1}
                >
                  <IconMinus className="h-5 w-5" />
                </Button>

                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={max}
                  value={quantity}
                  onChange={(e) =>
                    setQuantity(Math.min(max, Math.max(1, Number(e.target.value) || 1)))
                  }
                  className="h-14 text-center text-2xl font-semibold tabular-nums"
                />

                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="h-14 w-14 shrink-0"
                  onClick={() => setQuantity((q) => Math.min(max, q + 1))}
                  disabled={quantity >= max}
                >
                  <IconPlus className="h-5 w-5" />
                </Button>
              </div>

              <p className="text-xs text-muted-foreground text-center">
                {item.quantity - quantity} {item.unit} will be left
                {item.quantity - quantity <= item.minimumQuantity && (
                  <span className="text-amber-600 dark:text-amber-500">
                    {" "}
                    — at or below the reorder point
                  </span>
                )}
              </p>
            </div>

            {failure && (
              <div className="flex items-start gap-2 rounded-lg border border-destructive/40 bg-destructive/5 p-3">
                <IconAlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                <p className="text-xs text-destructive">{failure}</p>
              </div>
            )}

            <Button
              className="w-full h-12 text-base"
              onClick={() => void confirm()}
              disabled={busy}
            >
              {busy && <IconLoader2 className="h-5 w-5 mr-2 animate-spin" />}
              Take {quantity} {item.unit}
            </Button>

            <p className="text-[11px] text-muted-foreground text-center">
              This is recorded against your account, with the time.
            </p>
          </div>
        )}
      </div>
    </Shell>
  );
}

function Shell({ orgSlug, children }: { orgSlug: string; children: React.ReactNode }) {
  return (
    <div className="min-h-full bg-muted/20 p-4">
      <div className="mx-auto w-full max-w-md space-y-4 pt-2">
        <Button variant="ghost" size="sm" asChild className="-ml-2">
          <Link href={`/${orgSlug}/inventory/stockroom`}>
            <IconArrowLeft className="h-4 w-4 mr-1.5" />
            Stockroom
          </Link>
        </Button>
        {children}
      </div>
    </div>
  );
}
