/**
 * The payment rail abstraction.
 *
 * Archon is sold to institutional laboratories, mostly outside the seller's own
 * country, which produces an awkward set of constraints: card processors accept
 * sellers by jurisdiction rather than by merit, mobile money is the practical
 * rail in the home market, and most institutional buyers pay by purchase order
 * and bank transfer regardless of what a checkout page offers.
 *
 * So there is no single rail and the design assumes there never will be:
 *
 *   - **Stripe** — reachable once the company is an Estonian OÜ. Cards, the
 *     international customers, and the ones who want to pay without a
 *     procurement cycle.
 *   - **Paynow** — Zimbabwean mobile money and local cards. Needs Zimbabwean
 *     business registration, so it may sit unconfigured for a while.
 *
 * Providers are configured independently and each is absent unless its own
 * credentials are set, so either can go live without the other. The invoice
 * path works with none configured at all — a deployment with no payment
 * provider is a normal deployment, not a broken one, and at these prices most
 * laboratories buy that way.
 */

import type { Tier } from "@/src/lib/licence/types";

export type ProviderId = "stripe" | "paynow";

export interface CheckoutRequest {
  /** Our order id. Round-trips through the provider and back on the callback. */
  orderId: string;
  organizationId: string;
  organizationName: string;
  tier: Tier;
  amountCents: number;
  currency: string;
  /** Description shown on the provider's checkout page. */
  description: string;
  /** Where the provider sends the customer afterwards. */
  returnUrl: string;
  /** Where the provider notifies us server-to-server. */
  resultUrl: string;
  /** Prefilled on the checkout page where the provider supports it. */
  customerEmail?: string;
  /** Used by Paynow; ignored by Stripe. */
  customerPhone?: string;
}

export type CheckoutResult =
  | {
      ok: true;
      /** Where to send the customer's browser. */
      redirectUrl: string;
      /** Provider-side handle, stored on the order. */
      providerReference?: string;
      /** Paynow only: the URL to poll for status. */
      pollUrl?: string;
    }
  | { ok: false; error: string };

export interface PaymentProvider {
  id: ProviderId;
  /** Shown on the checkout button. */
  label: string;
  /** One line under the button explaining who this rail suits. */
  blurb: string;
  /** Currencies this provider will accept, upper case. */
  currencies: readonly string[];
  /** False when credentials are missing — the button is not rendered. */
  isConfigured(): boolean;
  createCheckout(request: CheckoutRequest): Promise<CheckoutResult>;
}

/**
 * What a provider callback resolved to.
 *
 * Deliberately narrow: a callback tells us *whether* an order was paid, and
 * nothing else. The tier, amount and organization all come from our own order
 * row. A provider that could name the tier could be told to name a better one.
 */
export type CallbackOutcome =
  | { status: "paid"; providerReference?: string }
  | { status: "pending" }
  | { status: "failed"; reason: string };
