import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { and, desc, eq, isNull } from "drizzle-orm";
import { guardLabWide } from "@/src/lib/auth/page-guard";
import { revalidateLicence } from "@/src/lib/licence/entitlements";
import { db } from "@/src/lib/db";
import { licence, paymentOrder, pilotRedemption } from "@/src/lib/db/schema";
import { providerSummaries } from "@/src/lib/payments";
import { getPilotAvailability } from "@/src/lib/licence/pilot-availability";
import { isTrialAvailable } from "@/src/lib/licence/trial";
import { TRIAL_DAYS } from "@/src/lib/licence/types";
import { BillingView } from "@/src/components/billing/billing-view";

export const metadata: Metadata = { title: "Licence & billing" };

export const dynamic = "force-dynamic";

export default async function BillingPage({
  params,
  searchParams,
}: {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ order?: string; status?: string }>;
}) {
  const { orgSlug } = await params;
  const { order: returnedOrderId, status: returnedStatus } = await searchParams;
  const ctx = await guardLabWide(orgSlug);

  // Billing state is administrative — members do not need to see it.
  if (ctx.role !== "owner" && ctx.role !== "admin") notFound();

  // Re-verify the stored token against the signing key on every visit, so a row
  // edited directly in the database is corrected rather than trusted.
  const revalidated = await revalidateLicence(ctx.organizationId);

  const [[current], [latestOrder], [priorPilot], pilot, trialAvailable] = await Promise.all([
    db
      .select()
      .from(licence)
      .where(and(eq(licence.organizationId, ctx.organizationId), isNull(licence.revokedAt)))
      .orderBy(desc(licence.expiresAt))
      .limit(1),
    db
      .select()
      .from(paymentOrder)
      .where(eq(paymentOrder.organizationId, ctx.organizationId))
      .orderBy(desc(paymentOrder.createdAt))
      .limit(1),
    db
      .select()
      .from(pilotRedemption)
      .where(eq(pilotRedemption.organizationId, ctx.organizationId))
      .limit(1),
    getPilotAvailability(),
    isTrialAvailable(ctx.organizationId),
  ]);

  return (
    <BillingView
      orgSlug={orgSlug}
      organizationId={ctx.organizationId}
      organizationName={ctx.organizationName}
      entitlements={revalidated.ok ? revalidated.entitlements : ctx.entitlements}
      verificationError={revalidated.ok ? null : revalidated.reason}
      licence={
        current
          ? {
              tier: current.tier,
              issuedAt: current.issuedAt,
              expiresAt: current.expiresAt,
              reference: current.reference,
              note: current.note,
              source: current.source,
            }
          : null
      }
      providers={providerSummaries()}
      pilot={{
        remaining: pilot.remaining,
        total: pilot.total,
        durationDays: pilot.durationDays,
        available: pilot.available,
        alreadyRedeemed: !!priorPilot,
      }}
      latestOrder={
        latestOrder
          ? {
              id: latestOrder.id,
              status: latestOrder.status,
              provider: latestOrder.provider,
              failureReason: latestOrder.failureReason,
            }
          : null
      }
      returnedOrderId={returnedOrderId ?? null}
      returnedStatus={returnedStatus ?? null}
      isOwner={ctx.role === "owner"}
      isAdmin
      trialAvailable={trialAvailable}
      trialDays={TRIAL_DAYS}
    />
  );
}
