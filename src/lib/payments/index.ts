/**
 * Provider registry and order fulfilment.
 *
 * Fulfilment lives here rather than in each provider because it must be
 * identical whichever rail the money came down, and because it is the one step
 * that grants capabilities — a second copy of it is a second place to get the
 * tier wrong.
 */

import { randomUUID } from "crypto";
import { and, eq, isNull } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { licence, organization, paymentOrder, subscription } from "@/src/lib/db/schema";
import { issueLocalGrant } from "@/src/lib/licence/grant";
import { buildLicencePayload } from "@/src/lib/licence/sign";
import { normaliseTier } from "@/src/lib/licence/types";
import { stripeProvider } from "./stripe";
import { paynowProvider } from "./paynow";
import type { PaymentProvider, ProviderId } from "./types";

export * from "./types";
export { stripeProvider, verifyStripeSignature, stripeWebhookSecret } from "./stripe";
export { paynowProvider, readPaynowStatus, pollPaynow } from "./paynow";

const PROVIDERS: Record<ProviderId, PaymentProvider> = {
  stripe: stripeProvider,
  paynow: paynowProvider,
};

export function getProvider(id: ProviderId): PaymentProvider {
  return PROVIDERS[id];
}

/** Providers with credentials set. Empty is a valid state — invoice still works. */
export function configuredProviders(): PaymentProvider[] {
  return Object.values(PROVIDERS).filter((p) => p.isConfigured());
}

/** Serialisable summary for the billing page, which is a client component. */
export function providerSummaries() {
  return configuredProviders().map((p) => ({
    id: p.id,
    label: p.label,
    blurb: p.blurb,
  }));
}

export type FulfilResult =
  | { ok: true; alreadyFulfilled: boolean; licenceId: string | null }
  | { ok: false; error: string };

/**
 * Turn a paid order into an installed licence.
 *
 * Safe to call more than once for the same order, and it will be: Stripe
 * retries webhooks, Paynow posts a result callback *and* is polled on the
 * customer's return, and a customer refreshing that page is normal. The guard
 * is a conditional UPDATE on the order row — it moves pending to paid and
 * returns nothing if somebody else already did, so only one caller ever
 * proceeds to mint.
 */
export async function fulfilOrder(
  orderId: string,
  providerReference?: string,
): Promise<FulfilResult> {
  const [claimed] = await db
    .update(paymentOrder)
    .set({
      status: "paid",
      paidAt: new Date(),
      ...(providerReference ? { providerReference } : {}),
    })
    .where(and(eq(paymentOrder.id, orderId), eq(paymentOrder.status, "pending")))
    .returning();

  if (!claimed) {
    // Either the order does not exist, or it was already fulfilled.
    const [existing] = await db
      .select()
      .from(paymentOrder)
      .where(eq(paymentOrder.id, orderId))
      .limit(1);

    if (!existing) return { ok: false, error: "Unknown order." };
    if (existing.status === "paid") {
      return { ok: true, alreadyFulfilled: true, licenceId: existing.licenceId };
    }
    return { ok: false, error: `Order is ${existing.status} and cannot be fulfilled.` };
  }

  const tier = normaliseTier(claimed.tier);
  if (!tier) {
    return { ok: false, error: `Order names an unknown tier: ${claimed.tier}` };
  }

  // The laboratory name is carried inside the signed payload and shown on the
  // billing page, so a mis-issued licence is obvious at a glance.
  const [org] = await db
    .select({ name: organization.name })
    .from(organization)
    .where(eq(organization.id, claimed.organizationId))
    .limit(1);

  const payload = buildLicencePayload({
    organizationId: claimed.organizationId,
    organizationName: org?.name ?? claimed.organizationId,
    tier,
    months: claimed.months,
    reference: `Order ${claimed.id}`,
    note: `Paid via ${claimed.provider}`,
  });

  const token = issueLocalGrant(payload);
  const licenceId = randomUUID();

  // Supersede rather than delete, so billing history stays readable.
  await db
    .update(licence)
    .set({ revokedAt: new Date(), revokedReason: "Superseded by a newer licence." })
    .where(and(eq(licence.organizationId, claimed.organizationId), isNull(licence.revokedAt)));

  await db.insert(licence).values({
    id: licenceId,
    organizationId: claimed.organizationId,
    token,
    tier: payload.tier,
    features: payload.features,
    issuedAt: new Date(payload.iat * 1000),
    expiresAt: new Date(payload.exp * 1000),
    reference: payload.ref ?? null,
    note: payload.note ?? null,
    source: claimed.provider,
    installedBy: claimed.createdBy,
  });

  await db
    .update(paymentOrder)
    .set({ licenceId })
    .where(eq(paymentOrder.id, claimed.id));

  // A record of the commercial relationship, separate from the licence, because
  // a licence outlives the subscription that produced it.
  await db
    .insert(subscription)
    .values({
      id: randomUUID(),
      organizationId: claimed.organizationId,
      provider: claimed.provider,
      providerSubscriptionId: claimed.id,
      tier: payload.tier,
      status: "active",
      currency: claimed.currency,
      amountCents: claimed.amountCents,
      interval: "year",
      currentPeriodEnd: new Date(payload.exp * 1000),
    })
    .onConflictDoNothing();

  return { ok: true, alreadyFulfilled: false, licenceId };
}

/** Mark an order as failed, with a reason a human can act on. */
export async function failOrder(orderId: string, reason: string): Promise<void> {
  await db
    .update(paymentOrder)
    .set({ status: "failed", failureReason: reason.slice(0, 500) })
    .where(and(eq(paymentOrder.id, orderId), eq(paymentOrder.status, "pending")));
}
