import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db } from "@/src/lib/db";
import { paymentOrder } from "@/src/lib/db/schema";
import { failOrder, fulfilOrder, pollPaynow, readPaynowStatus } from "@/src/lib/payments";

/**
 * Paynow result callback.
 *
 * Paynow posts here server-to-server when a transaction changes state. Like the
 * Stripe webhook this is a public URL, unauthenticated at the transport level —
 * a payment provider cannot hold a session — so the SHA-512 hash over the
 * payload *is* the authentication, and everything below it treats the request
 * as hostile until it passes.
 *
 * The callback is then confirmed by polling Paynow directly. That is not
 * belt-and-braces for its own sake: the poll URL was handed to us over our own
 * outbound TLS connection when the checkout was opened, so it is a stronger
 * source than an inbound request claiming to be from Paynow. Where the two
 * disagree, the poll wins.
 */
export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function POST(request: Request) {
  const rawBody = await request.text();

  const callback = readPaynowStatus(rawBody);
  if (callback.status === "failed" && !callback.reference) {
    // Hash failure or unparseable body — nothing here identifies an order.
    console.warn("[Archon] Rejected Paynow callback:", callback.reason);
    return NextResponse.json({ error: "Invalid callback." }, { status: 400 });
  }

  const orderId = callback.reference;
  if (!orderId) return NextResponse.json({ received: true });

  const [order] = await db
    .select()
    .from(paymentOrder)
    .where(eq(paymentOrder.id, orderId))
    .limit(1);

  if (!order) return NextResponse.json({ received: true });
  if (order.status === "paid") return NextResponse.json({ received: true, fulfilled: true });

  // Confirm against Paynow itself before granting anything.
  const confirmed = order.pollUrl ? await pollPaynow(order.pollUrl) : callback;

  if (confirmed.status === "paid") {
    const result = await fulfilOrder(order.id, confirmed.providerReference);
    if (!result.ok) {
      console.error("[Archon] Paynow fulfilment failed:", result.error);
      return NextResponse.json({ error: result.error }, { status: 500 });
    }
    return NextResponse.json({ received: true, fulfilled: true });
  }

  if (confirmed.status === "failed") {
    await failOrder(order.id, confirmed.reason);
  }

  return NextResponse.json({ received: true, status: confirmed.status });
}

/**
 * Paynow occasionally issues the result callback as a GET with the fields in
 * the query string. Same handling, different envelope.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  return POST(
    new Request(request.url, {
      method: "POST",
      headers: request.headers,
      body: url.searchParams.toString(),
    }),
  );
}
