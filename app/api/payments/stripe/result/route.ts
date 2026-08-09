import { NextResponse } from "next/server";
import { fulfilOrder, failOrder, stripeWebhookSecret, verifyStripeSignature } from "@/src/lib/payments";

/**
 * Stripe webhook.
 *
 * Unauthenticated by necessity — Stripe cannot hold a session — so the
 * signature check *is* the authentication, and everything below it assumes the
 * request is hostile until it passes.
 *
 * Note what is not read from the event body: the tier, the organization and the
 * amount. Only the order id is taken from Stripe, and everything that decides
 * what to grant is looked up from our own order row. An endpoint that believed
 * the tier in the payload would hand out Accredited licences to anyone who
 * could forge one event.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const secret = stripeWebhookSecret();
  if (!secret) {
    // Returning 200 would tell Stripe the event was handled and stop the
    // retries that would otherwise deliver it once configuration is fixed.
    return NextResponse.json({ error: "Stripe webhooks are not configured." }, { status: 503 });
  }

  // The raw bytes, before any parsing. Re-serialised JSON produces a different
  // string and the signature will never match.
  const rawBody = await request.text();

  const verified = verifyStripeSignature(
    rawBody,
    request.headers.get("stripe-signature"),
    secret,
  );

  if (!verified.ok) {
    console.warn("[Archon] Rejected Stripe webhook:", verified.error);
    return NextResponse.json({ error: "Invalid signature." }, { status: 400 });
  }

  const event = verified.event;
  const object = event.data?.object ?? {};

  const orderId =
    (object.client_reference_id as string | undefined) ??
    ((object.metadata as Record<string, string> | undefined)?.order_id ?? undefined);

  if (!orderId) {
    // Not an event about one of our checkouts. Acknowledge so Stripe stops
    // retrying it.
    return NextResponse.json({ received: true });
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        // `completed` fires for delayed payment methods before the money has
        // settled, so confirm the payment status rather than the session's.
        const paymentStatus = object.payment_status as string | undefined;
        if (paymentStatus && paymentStatus !== "paid" && paymentStatus !== "no_payment_required") {
          return NextResponse.json({ received: true, pending: true });
        }

        const result = await fulfilOrder(orderId, object.id as string | undefined);
        if (!result.ok) {
          console.error("[Archon] Stripe fulfilment failed:", result.error);
          // 500 so Stripe retries — a transient database fault must not cost a
          // customer the licence they paid for.
          return NextResponse.json({ error: result.error }, { status: 500 });
        }
        return NextResponse.json({ received: true, fulfilled: true });
      }

      case "checkout.session.expired":
      case "checkout.session.async_payment_failed": {
        await failOrder(orderId, `Stripe reported ${event.type}.`);
        return NextResponse.json({ received: true });
      }

      default:
        return NextResponse.json({ received: true });
    }
  } catch (error) {
    console.error("[Archon] Stripe webhook handler threw:", error);
    return NextResponse.json({ error: "Handler error." }, { status: 500 });
  }
}
