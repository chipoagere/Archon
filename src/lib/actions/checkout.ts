"use server";

import { randomUUID } from "crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { paymentOrder } from "@/src/lib/db/schema";
import { env } from "@/src/lib/env";
import { tryOrgAccess } from "@/src/lib/auth/access";
import { checkRateLimit } from "@/src/lib/security/rate-limit";
import { getPlan, type PlanId } from "@/src/lib/licence/plans";
import { getProvider, type ProviderId } from "@/src/lib/payments";
import { logAuditEvent } from "./audit";

/**
 * Starting a card or mobile money payment.
 *
 * The security-relevant decision here is that the **price and tier come from
 * the server's plan table, never from the caller**. The client sends a plan id;
 * everything else — how much to charge, what capability set it grants, how long
 * for — is looked up. A client that could send an amount could send a smaller
 * one, and a client that could send a tier could send a better one.
 */
export async function startCheckoutAction(
  orgSlug: string,
  planId: PlanId,
  providerId: ProviderId,
) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Only an owner or administrator may purchase a licence." };
  }

  // Each attempt creates an order row and an outbound call to the provider.
  const limit = await checkRateLimit(`checkout:${ctx.organizationId}`, {
    limit: 10,
    windowMs: 15 * 60_000,
  });
  if (!limit.allowed) {
    return { error: `Too many checkout attempts. Try again in ${limit.retryAfterSeconds} seconds.` };
  }

  let plan;
  try {
    plan = getPlan(planId);
  } catch {
    return { error: "Unknown plan." };
  }

  if (!plan.selfServe || plan.annualUsdCents === null || plan.annualUsdCents <= 0) {
    return {
      error:
        "This plan is sold by quotation rather than online. Request a quote and we will invoice you.",
    };
  }

  const provider = getProvider(providerId);
  if (!provider?.isConfigured()) {
    return { error: "That payment method is not available on this deployment." };
  }

  const orderId = randomUUID();

  await db.insert(paymentOrder).values({
    id: orderId,
    organizationId: ctx.organizationId,
    provider: providerId,
    tier: plan.tier,
    months: 12,
    amountCents: plan.annualUsdCents,
    currency: "USD",
    status: "pending",
    createdBy: ctx.userId,
  });

  const result = await provider.createCheckout({
    orderId,
    organizationId: ctx.organizationId,
    organizationName: ctx.organizationName,
    tier: plan.tier,
    amountCents: plan.annualUsdCents,
    currency: "USD",
    description: `Archon ${plan.name} — 12 months`,
    returnUrl: `${env.APP_URL}/${orgSlug}/settings/billing`,
    resultUrl: `${env.APP_URL}/api/payments/${providerId}/result`,
    customerEmail: ctx.userEmail,
  });

  if (!result.ok) {
    await db
      .update(paymentOrder)
      .set({ status: "failed", failureReason: result.error.slice(0, 500) })
      .where(eq(paymentOrder.id, orderId));
    return { error: result.error };
  }

  await db
    .update(paymentOrder)
    .set({
      providerReference: result.providerReference ?? null,
      pollUrl: result.pollUrl ?? null,
    })
    .where(eq(paymentOrder.id, orderId));

  await logAuditEvent({
    action: "UPDATE_ORGANIZATION",
    resourceType: "ORGANIZATION",
    resourceId: ctx.organizationId,
    organizationId: ctx.organizationId,
    metadata: {
      event: "CHECKOUT_STARTED",
      orderId,
      provider: providerId,
      plan: plan.id,
      amountCents: plan.annualUsdCents,
    },
  });

  return { success: true as const, redirectUrl: result.redirectUrl, orderId };
}

/**
 * The status of the most recent order, for the banner shown when a customer
 * lands back on the billing page.
 *
 * Read-only and org-scoped. It reports on the caller's own laboratory's orders
 * and nothing else.
 */
export async function getLatestOrderStatusAction(orgSlug: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") {
    return { error: "Not permitted." };
  }

  const [order] = await db
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.organizationId, ctx.organizationId))
    .orderBy(desc(paymentOrder.createdAt))
    .limit(1);

  if (!order) return { success: true as const, order: null };

  return {
    success: true as const,
    order: {
      id: order.id,
      status: order.status,
      provider: order.provider,
      tier: order.tier,
      amountCents: order.amountCents,
      createdAt: order.createdAt,
      paidAt: order.paidAt,
      failureReason: order.failureReason,
    },
  };
}

/**
 * Confirm a Paynow order from the browser after the customer returns.
 *
 * Paynow's server-to-server result callback is authoritative, but it can be
 * delayed or blocked by a firewall in front of the deployment — in which case
 * the customer is looking at a billing page that still says read-only after they
 * have paid. Polling Paynow directly on their return closes that gap.
 *
 * It cannot be used to grant anything falsely: the poll URL was handed to us by
 * Paynow over our own outbound connection, and `fulfilOrder` is idempotent.
 */
export async function confirmPendingOrderAction(orgSlug: string, orderId: string) {
  const access = await tryOrgAccess(orgSlug);
  if (!access.ok) return { error: access.error };
  const { ctx } = access;

  if (ctx.role !== "owner" && ctx.role !== "admin") return { error: "Not permitted." };

  const [order] = await db
    .select()
    .from(paymentOrder)
    .where(
      and(eq(paymentOrder.id, orderId), eq(paymentOrder.organizationId, ctx.organizationId)),
    )
    .limit(1);

  if (!order) return { error: "Unknown order." };
  if (order.status === "paid") return { success: true as const, status: "paid" as const };
  if (order.provider !== "paynow" || !order.pollUrl) {
    return { success: true as const, status: order.status };
  }

  const { pollPaynow, fulfilOrder } = await import("@/src/lib/payments");
  const outcome = await pollPaynow(order.pollUrl);

  if (outcome.status === "paid") {
    const fulfilled = await fulfilOrder(order.id, outcome.providerReference);
    if (!fulfilled.ok) return { error: fulfilled.error };

    await logAuditEvent({
      action: "UPDATE_ORGANIZATION",
      resourceType: "ORGANIZATION",
      resourceId: ctx.organizationId,
      organizationId: ctx.organizationId,
      metadata: { event: "PAYMENT_CONFIRMED", orderId: order.id, provider: "paynow" },
    });

    return { success: true as const, status: "paid" as const };
  }

  return { success: true as const, status: outcome.status };
}
