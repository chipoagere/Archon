/**
 * Paynow (Zimbabwe).
 *
 * The local rail. Stripe reaches the international customers once the company
 * is an Estonian entity, but it does not reach a Zimbabwean laboratory paying
 * by EcoCash from a phone, which is how a great deal of money actually moves
 * here. That is what this is for.
 *
 * It needs Zimbabwean business registration to enable, so it may sit
 * unconfigured for a while. That is fine — providers are independent and this
 * one simply does not appear until its credentials are set.
 *
 * Paynow's protocol is form-encoded requests and SHA-512 hashes rather than
 * JSON and HMAC. The hash is computed over the concatenation of the field
 * *values* in order, with the integration key appended, and it authenticates
 * both directions. Getting the field order wrong produces a hash mismatch and
 * nothing else, so the order below is deliberate and must match the order the
 * fields are sent in.
 *
 * The flow is redirect-based: the customer's browser navigates to Paynow's own
 * page, so no script from Paynow is ever loaded into an Archon page and the
 * Content Security Policy stays closed. `connect-src 'self'` is load-bearing
 * for the data-sovereignty guarantee and no payment rail is worth widening it.
 */

import { createHash } from "crypto";
import type { CallbackOutcome, CheckoutRequest, CheckoutResult, PaymentProvider } from "./types";

const INITIATE_URL = "https://www.paynow.co.zw/interface/initiatetransaction";

function integrationId(): string | undefined {
  return process.env.PAYNOW_INTEGRATION_ID?.trim() || undefined;
}

function integrationKey(): string | undefined {
  return process.env.PAYNOW_INTEGRATION_KEY?.trim() || undefined;
}

/**
 * Paynow's hash: SHA-512 of every value concatenated in order, plus the
 * integration key, upper-cased hex.
 */
function paynowHash(values: string[], key: string): string {
  return createHash("sha512").update(values.join("") + key, "utf8").digest("hex").toUpperCase();
}

/** Parse Paynow's `a=1&b=2` response into decoded key/value pairs, in order. */
function parsePaynowResponse(body: string): Array<[string, string]> {
  return body
    .split("&")
    .map((pair) => {
      const index = pair.indexOf("=");
      if (index === -1) return null;
      const key = decodeURIComponent(pair.slice(0, index).replace(/\+/g, " ")).trim();
      const value = decodeURIComponent(pair.slice(index + 1).replace(/\+/g, " "));
      return [key, value] as [string, string];
    })
    .filter((entry): entry is [string, string] => entry !== null);
}

/**
 * Check the hash on something Paynow sent us.
 *
 * Everything except the `hash` field itself, concatenated in the order received.
 * A response that fails this has not come from Paynow, and — more importantly —
 * a *result callback* that fails this is somebody telling us an order was paid
 * when it was not.
 */
function verifyPaynowHash(entries: Array<[string, string]>, key: string): boolean {
  const provided = entries.find(([k]) => k.toLowerCase() === "hash")?.[1];
  if (!provided) return false;

  const values = entries.filter(([k]) => k.toLowerCase() !== "hash").map(([, v]) => v);
  return paynowHash(values, key) === provided.toUpperCase();
}

export const paynowProvider: PaymentProvider = {
  id: "paynow",
  label: "Pay with Paynow",
  blurb: "EcoCash, OneMoney, ZIPIT and Zimbabwean cards, in USD.",
  currencies: ["USD"],

  isConfigured() {
    return !!integrationId() && !!integrationKey();
  },

  async createCheckout(request: CheckoutRequest): Promise<CheckoutResult> {
    const id = integrationId();
    const key = integrationKey();
    if (!id || !key) {
      return { ok: false, error: "Paynow is not configured on this deployment." };
    }

    // Order matters — the hash is computed over these values in exactly this
    // sequence, and the body must be sent in the same one.
    const fields: Array<[string, string]> = [
      ["id", id],
      ["reference", request.orderId],
      ["amount", (request.amountCents / 100).toFixed(2)],
      ["additionalinfo", request.description],
      ["returnurl", `${request.returnUrl}?order=${request.orderId}&status=returned`],
      ["resulturl", request.resultUrl],
      ["authemail", request.customerEmail ?? ""],
      ["status", "Message"],
    ];

    const body = new URLSearchParams();
    for (const [k, v] of fields) body.append(k, v);
    body.append("hash", paynowHash(fields.map(([, v]) => v), key));

    try {
      const response = await fetch(INITIATE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: body.toString(),
      });

      const entries = parsePaynowResponse(await response.text());
      const get = (name: string) =>
        entries.find(([k]) => k.toLowerCase() === name)?.[1];

      if ((get("status") ?? "").toLowerCase() !== "ok") {
        return { ok: false, error: get("error") ?? "Paynow declined to open a transaction." };
      }

      if (!verifyPaynowHash(entries, key)) {
        return { ok: false, error: "The response from Paynow could not be authenticated." };
      }

      const browserUrl = get("browserurl");
      const pollUrl = get("pollurl");
      if (!browserUrl || !pollUrl) {
        return { ok: false, error: "Paynow did not return a payment link." };
      }

      return { ok: true, redirectUrl: browserUrl, pollUrl, providerReference: pollUrl };
    } catch (error) {
      console.error("[Archon] Paynow initiate failed:", error);
      return { ok: false, error: "Could not reach Paynow. Try again, or pay by invoice." };
    }
  },
};

/** Paynow statuses that mean the money has actually arrived. */
const PAID_STATUSES = new Set(["paid", "awaiting delivery", "delivered"]);
const FAILED_STATUSES = new Set(["cancelled", "failed", "disputed", "refunded"]);

/**
 * Interpret a Paynow result callback or poll response.
 *
 * The hash is checked before the status is read. A callback is an unauthenticated
 * HTTP request to a public endpoint until it has been.
 */
export function readPaynowStatus(body: string): CallbackOutcome & { reference?: string } {
  const key = integrationKey();
  if (!key) return { status: "failed", reason: "Paynow is not configured." };

  const entries = parsePaynowResponse(body);
  if (entries.length === 0) return { status: "failed", reason: "Empty Paynow response." };

  if (!verifyPaynowHash(entries, key)) {
    return { status: "failed", reason: "Paynow hash verification failed." };
  }

  const get = (name: string) => entries.find(([k]) => k.toLowerCase() === name)?.[1];
  const status = (get("status") ?? "").toLowerCase().trim();
  const reference = get("reference");

  if (PAID_STATUSES.has(status)) {
    return { status: "paid", providerReference: get("paynowreference"), reference };
  }
  if (FAILED_STATUSES.has(status)) {
    return { status: "failed", reason: `Paynow reported the payment as ${status}.`, reference };
  }
  return { status: "pending", reference };
}

/**
 * Ask Paynow directly what happened.
 *
 * Used to confirm a result callback rather than trusting it. The callback is
 * hash-authenticated, so this is belt and braces — but the poll URL was
 * returned to us over our own outbound connection at checkout time, which makes
 * it the stronger of the two sources.
 */
export async function pollPaynow(pollUrl: string): Promise<CallbackOutcome> {
  try {
    const response = await fetch(pollUrl, { method: "POST" });
    return readPaynowStatus(await response.text());
  } catch (error) {
    console.error("[Archon] Paynow poll failed:", error);
    return { status: "pending" };
  }
}
