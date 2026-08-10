/**
 * What the tiers cost, and how they are sold.
 *
 * Separated from `types.ts` because that file describes the *mechanics* of a
 * licence — what is inside the signature, which capability each tier carries —
 * and this one describes the commercial offer around it. The mechanics are
 * frozen by every key already issued; the prices are not.
 *
 * Two rules are encoded here rather than merely written on the pricing page,
 * because they are the two most likely to be eroded by a future change:
 *
 *   1. **Users are unlimited at every tier.** Seat caps push laboratories into
 *      shared logins, shared logins destroy attribution, and attribution is the
 *      product. There is no seat field anywhere in this file, deliberately.
 *   2. **Prices are per laboratory per year.** Not per user, not per month.
 *
 * ## Every paid plan is currently `selfServe: false`
 *
 * No card checkout is offered. A laboratory asks for a quotation, we invoice,
 * they pay by bank transfer, and we issue a signed licence key by hand. That is
 * how institutional laboratories buy at these prices anyway — a ministry
 * reference lab does not put $28,000 on a card, it raises a purchase order.
 *
 * The payment adapters in `src/lib/payments/` are untouched and still work.
 * Turning self-serve back on is setting these flags to true once there is an
 * entity a processor will accept; nothing else has to change, and the checkout
 * action refuses non-self-serve plans on the server so the flag is a real gate
 * rather than a hidden button.
 */

import {
  TIER_ACTIVE_RESEARCH_LIMIT,
  TIER_FEATURES,
  TIER_LABELS,
  type Feature,
  type Tier,
} from "./types";

/** Plans as sold. Network is a fourth plan but not a fourth signed tier. */
export type PlanId = Tier | "network";

export interface Plan {
  id: PlanId;
  name: string;
  /**
   * The signed tier a purchase of this plan produces.
   *
   * Network resolves to `max` because a network site gets the full capability
   * set — what is different about Network is the commercial shape (per site,
   * volume-declining, plus a central console) and not the software a given
   * site runs. Inventing a fourth tier whose capability list is identical to
   * `max` would be a tier that exists only to be kept in sync with another.
   */
  tier: Tier;
  /** Headline price, already formatted. */
  price: string;
  /** What the price is per. */
  cadence: string;
  /** Annual price in US cents, for checkout. Null when not self-serve. */
  annualUsdCents: number | null;
  /** One line on who this is for. */
  pitch: string;
  /** Bullets unique to this plan, above the inherited capability list. */
  highlights: readonly string[];
  /**
   * Notable things this plan does *not* include.
   *
   * Only used on Free. A laboratory that discovers the boundary after adopting
   * the product feels misled even when nothing was hidden, so the two
   * capabilities most likely to be assumed free are named on the card.
   */
  excluded?: readonly string[];
  /** The plan whose contents this one includes, for "Everything in X, plus". */
  inherits: PlanId | null;
  /** Whether a customer can buy this without talking to us. */
  selfServe: boolean;
  /** Drawn with emphasis on the pricing page. */
  featured: boolean;
  /** Extra commercial notes shown under the price. */
  notes: readonly string[];
}

/** How many concurrent researches each plan allows, phrased for a buyer. */
function researchLimitLine(tier: Tier): string {
  const limit = TIER_ACTIVE_RESEARCH_LIMIT[tier];
  if (limit === null) return "Unlimited concurrent research projects";
  return `Up to ${limit} concurrent research project${limit === 1 ? "" : "s"} (archived work is always unlimited)`;
}

export const PLANS: readonly Plan[] = [
  {
    id: "free",
    name: TIER_LABELS.free,
    tier: "free",
    price: "$0",
    cadence: "self-hosted, unlimited users",
    annualUsdCents: 0,
    pitch:
      "A complete electronic lab notebook that is yours permanently. Not a trial, and not crippled.",
    highlights: [
      "Full ELN, samples, protocols, SOPs and inventory",
      "Tamper-evident audit trail — permanently, not as a trial",
      "Electronic signatures with re-authentication — permanently",
      researchLimitLine("free"),
    ],
    /** Named so the boundary is visible before purchase, not discovered after. */
    excluded: [
      "Compliance frameworks and accreditation readiness",
      "Real-time environmental monitoring",
    ],
    inherits: null,
    selfServe: true,
    featured: false,
    notes: [
      "Unlimited users, forever. We do not sell seats.",
      "Your records stay on your infrastructure. Nothing phones home.",
    ],
  },
  {
    id: "pro",
    name: TIER_LABELS.pro,
    tier: "pro",
    price: "$9,000",
    cadence: "per laboratory / year",
    annualUsdCents: 9_000_00,
    pitch:
      "Everything needed to assess your own compliance continuously and prove it to an assessor.",
    highlights: [
      "Compliance frameworks — adopt ISO/IEC 17025, 21 CFR Part 11, GLP and ALCOA+ and work their requirements",
      "Continuous accreditation readiness, scored from your live data",
      "Real-time environmental monitoring with excursion alerts",
      "Audit trail verification and chain-head export",
      "One-click assessor evidence packs",
      "Quality management — nonconformity and CAPA, competency matrix, calibration scheduling",
      "REST API with scoped keys, and HMAC-signed outbound webhooks",
      researchLimitLine("pro"),
    ],
    inherits: "free",
    selfServe: false,
    featured: true,
    notes: [
      "Unlimited users. Priced per laboratory, not per person.",
      "Sold by quotation and invoice — see the note on self-serve below.",
    ],
  },
  {
    id: "max",
    name: TIER_LABELS.max,
    tier: "max",
    price: "$28,000",
    cadence: "per laboratory / year",
    annualUsdCents: 28_000_00,
    pitch:
      "For laboratories under formal qualification obligations, and the buyers who audit them.",
    highlights: [
      "Validation pack — IQ, OQ and PQ documentation for this deployment",
      "Named support contact and direct assistance preparing for assessment",
      researchLimitLine("max"),
    ],
    inherits: "pro",
    selfServe: false,
    featured: false,
    notes: [
      "Unlimited users. Priced per laboratory, not per person.",
      "Sold by quotation and invoice — see the note on self-serve below.",
    ],
  },
  {
    id: "network",
    name: "Network",
    tier: "max",
    price: "From $3,000",
    cadence: "per site / year",
    annualUsdCents: null,
    pitch:
      "For ministries, reference networks and multi-site groups running many laboratories under one quality system.",
    highlights: [
      "Every Accredited capability at every site",
      "Per-site pricing declining above 25 sites",
      "Central readiness console across the whole network — $25,000",
      "Consolidated invoicing and a single renewal date",
    ],
    inherits: "max",
    selfServe: false,
    featured: false,
    notes: [
      "Quotation only. Pricing is set in an order form, not on this page.",
      "Each site is licensed individually, so a site keeps working if the network agreement lapses.",
    ],
  },
] as const;

export function getPlan(id: PlanId): Plan {
  const plan = PLANS.find((p) => p.id === id);
  if (!plan) throw new Error(`Unknown plan: ${id}`);
  return plan;
}

/** The plans a customer can buy without a conversation, cheapest first. */
export const SELF_SERVE_PLANS = PLANS.filter((p) => p.selfServe && (p.annualUsdCents ?? 0) > 0);

/** Format US cents as a price string. */
export function formatUsd(cents: number): string {
  return `$${(cents / 100).toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
}

/**
 * Capabilities a plan adds over the one it inherits from.
 *
 * Derived from `TIER_FEATURES` rather than restated, so a capability moved
 * between tiers cannot end up advertised on the wrong one.
 */
export function addedFeatures(plan: Plan): readonly Feature[] {
  const inheritedTier = plan.inherits ? getPlan(plan.inherits).tier : null;
  const base: readonly Feature[] = inheritedTier ? TIER_FEATURES[inheritedTier] : [];
  return TIER_FEATURES[plan.tier].filter((f) => !base.includes(f));
}
