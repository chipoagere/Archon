/**
 * Stripe, over the REST API rather than the SDK.
 *
 * Two reasons for not adding the `stripe` package. It pulls a large dependency
 * tree into a product whose entire pitch is that it can be installed and
 * audited by a laboratory's own IT department; and Checkout is three form-
 * encoded fields and a signature check, which is not enough surface to justify
 * it. The signature verification below is the part that matters and it is
 * better to have it visible here than delegated.
 *
 * The flow is redirect-based on purpose: the customer's browser navigates to
 * checkout.stripe.com, so no Stripe script is ever loaded into an Archon page.
 * That keeps `connect-src 'self'` intact, and with it the guarantee that a
 * script running in an Archon tab cannot reach a third-party origin.
 */

import { createHmac, timingSafeEqual } from "crypto";
import type { CheckoutRequest, CheckoutResult, PaymentProvider } from "./types";

const STRIPE_API = "https://api.stripe.com/v1";

function secretKey(): string | undefined {
  const key = process.env.STRIPE_SECRET_KEY?.trim();
  return key || undefined;
}

export function stripeWebhookSecret(): string | undefined {
  const key = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  return key || undefined;
}

/** Stripe takes nested params as `a[b][0][c]`; flatten our object into that. */
function formEncode(params: Record<string, string | number | undefined>): string {
  const body = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined) continue;
    body.append(key, String(value));
  }
  return body.toString();
}

export const stripeProvider: PaymentProvider = {
  id: "stripe",
  label: "Pay by card",
  blurb: "Visa, Mastercard and American Express. Handled by Stripe — we never see the card.",
  currencies: ["USD"],

  isConfigured() {
    return !!secretKey();
  },

  async createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    const key = secretKey();
    if (!key) return { ok: false, error: "Card payments are not configured on this deployment." };

    try {
      const response = await fetch(`${STRIPE_API}/checkout/sessions`, {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/x-www-form-urlencoded",
          // Replaying a checkout creation after a network timeout must not
          // charge twice or strand a second order.
          "Idempotency-Key": `checkout_${request.orderId}`,
        },
        body: formEncode({
          mode: "payment",
          "line_items[0][quantity]": 1,
          "line_items[0][price_data][currency]": request.currency.toLowerCase(),
          "line_items[0][price_data][unit_amount]": request.amountCents,
          "line_items[0][price_data][product_data][name]": request.description,
          "line_items[0][price_data][product_data][description]": `Laboratory: ${request.organizationName}`,
          success_url: `${request.returnUrl}?order=${request.orderId}&status=success`,
          cancel_url: `${request.returnUrl}?order=${request.orderId}&status=cancelled`,
          // Both are echoed back on the webhook event. We key off the order id
          // and read the tier from our own row, never from these.
          client_reference_id: request.orderId,
          "metadata[order_id]": request.orderId,
          "metadata[organization_id]": request.organizationId,
          customer_email: request.customerEmail,
        }),
      });

      const payload = (await response.json()) as {
        id?: string;
        url?: string;
        error?: { message?: string };
      };

      if (!response.ok || !payload.url) {
        return {
          ok: false,
          error: payload.error?.message ?? "Stripe declined to open a checkout session.",
        };
      }

      return { ok: true, redirectUrl: payload.url, providerReference: payload.id };
    } catch (error) {
      console.error("[Archon] Stripe checkout failed:", error);
      return { ok: false, error: "Could not reach Stripe. Try again, or pay by invoice." };
    }
  },
};

export interface StripeEvent {
  id: string;
  type: string;
  data: { object: Record<string, unknown> };
}

/**
 * Verify a Stripe webhook signature.
 *
 * Implements the `Stripe-Signature` scheme: HMAC-SHA256 over
 * `${timestamp}.${rawBody}` keyed on the endpoint secret, compared in constant
 * time, with a tolerance window so a captured request cannot be replayed
 * indefinitely.
 *
 * The raw body is required, byte for byte. Parsing and re-serialising the JSON
 * first changes the bytes and the signature will never match — which is the
 * single most common way this check ends up silently disabled.
 */
export function verifyStripeSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
  toleranceSeconds = 300,
): { ok: true; event: StripeEvent } | { ok: false; error: string } {
  if (!signatureHeader) return { ok: false, error: "Missing Stripe-Signature header." };

  const parts = signatureHeader.split(",").reduce<Record<string, string[]>>((acc, part) => {
    const [key, value] = part.split("=", 2);
    if (!key || !value) return acc;
    (acc[key.trim()] ??= []).push(value.trim());
    return acc;
  }, {});

  const timestamp = parts.t?.[0];
  const signatures = parts.v1 ?? [];

  if (!timestamp || signatures.length === 0) {
    return { ok: false, error: "Malformed Stripe-Signature header." };
  }

  const age = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (!Number.isFinite(age) || age > toleranceSeconds) {
    return { ok: false, error: "Stripe signature timestamp is outside the tolerance window." };
  }

  const expected = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest();

  // Stripe sends several v1 signatures during a secret rotation; any one match
  // is a valid request.
  const matched = signatures.some((candidate) => {
    const given = Buffer.from(candidate, "hex");
    return given.length === expected.length && timingSafeEqual(given, expected);
  });

  if (!matched) return { ok: false, error: "Stripe signature does not match." };

  try {
    return { ok: true, event: JSON.parse(rawBody) as StripeEvent };
  } catch {
    return { ok: false, error: "Stripe event body is not valid JSON." };
  }
}
