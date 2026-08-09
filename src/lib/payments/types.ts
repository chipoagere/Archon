/**
 * The payment rail abstraction.
 *
 * Archon is sold from Zimbabwe to institutional laboratories, which produces an
 * awkward set of constraints: Stripe does not support Zimbabwean sellers, most
 * institutional buyers pay by purchase order and bank transfer anyway, and the
 * customers who *can* pay by card are mostly outside the region. So there is no
 * single rail, and the design has to assume there never will be.
 *
 * Hence: providers are configured independently, each is absent unless its
 * credentials are set, and the invoice path works with none of them configured
 * at all. A deployment with no payment provider is a normal deployment, not a
 * broken one.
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
  /** Required by Paynow; ignored by Stripe. */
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
