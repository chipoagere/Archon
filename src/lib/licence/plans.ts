/**
 * What the tiers cost, and how they are sold.
 *
 * Separated from `types.ts` because that file describes the *mechanics* of a
 * licence — what is inside the signature, which capability each tier carries —
 * and this one describes the commercial offer around it. The mechanics are
 * frozen by every key already issued; the prices are not.
 *
 * ## Three rules are encoded here rather than merely written on the pricing page
 *
 *   1. **Users are unlimited at every tier.** Seat caps push laboratories into
 *      shared logins, shared logins destroy attribution, and attribution is the
 *      product. There is no seat field anywhere in this file, deliberately.
 *   2. **Prices are per laboratory per year.** Not per user, not per month.
 *   3. **The ladder cannot invert.** Network is priced from a rate card whose
 *      every band sits inside `[PRO_ANNUAL_USD, MAX_ANNUAL_USD]`, which forces
 *      `N × Professional < Network(N) ≤ N × Accredited` at every site count.
 *      See `network-rate-card.ts`, where that is asserted at module load.
 *
 * ## What is published, and what is quoted
 *
 * The previous version of this file published `From $3,000 per site` for
 * Network. A rate is the one thing you must never publish to a buyer who will
 * multiply it: a forty-site ministry read that line, multiplied, and arrived at
 * the negotiation believing the deal was worth $120,000 — against a model that
 * valued it near $1M. You cannot argue upward from your own published floor.
 *
 * So `priceKind` below distinguishes three things a number on a page can be:
 *
 *   - `fixed`  — this is the price. It does not move. Professional.
 *   - `floor`  — you will not pay less than this, and the reason it can move up
 *                is named on the card. Accredited and Network.
 *   - `free`   — nothing to pay.
 *
 * A published number that is secretly negotiable is the worst of both, because
 * it teaches the buyer the number is fiction. A published number labelled as a
 * floor, with the variable named, is not.
 *
 * The per-site band table itself is never published and never reaches the
 * browser — it lives in `network-rate-card.ts`, which this file does not import
 * and no client component may.
 *
 * ## Every paid plan is currently `selfServe: false`
 *
 * No card checkout is offered yet. A laboratory asks for a quotation, we
 * invoice, they pay by bank transfer, and we issue a signed licence key by
 * hand. That is how institutional laboratories buy at these prices anyway — a
 * ministry reference lab does not put $30,000 on a card, it raises a purchase
 * order.
 *
 * Professional is the plan that should stop being sold that way. Its price is
 * `fixed` and published precisely so it can be bought without a conversation;
 * at $3,000 a founder-led quotation cycle costs more than the deal is worth.
 * It stays `selfServe: false` only until there is a legal entity a processor
 * will accept. The payment adapters in `src/lib/payments/` are untouched and
 * still work; turning self-serve on is flipping this flag, and the checkout
 * action refuses non-self-serve plans on the server so the flag is a real gate
 * rather than a hidden button.
 */

import { TIER_FEATURES, TIER_LABELS, type Feature, type Tier } from "./types";

/** Plans as sold. Network is a fourth plan but not a fourth signed tier. */
export type PlanId = Tier | "network";

/**
 * What kind of claim the headline number makes.
 *
 * This drives the page copy, so a plan cannot advertise a firm price and then
 * be quoted at something else — the card says which it is.
 */
export type PriceKind = "free" | "fixed" | "floor";

/** Professional, per laboratory per year. The lower bound of every Network band. */
export const PRO_ANNUAL_USD = 3_000;

/** Accredited, per laboratory per year. The upper bound of every Network band. */
export const MAX_ANNUAL_USD = 12_000;

/** Network sells only above this many sites. Below it, the tiers apply per laboratory. */
export const NETWORK_MINIMUM_SITES = 8;

/**
 * The smallest Network contract, whatever the rate card computes.
 *
 * Published, unlike the card itself. It is a floor a small buyer bounces off
 * rather than a rate a large buyer multiplies, which is the whole asymmetry:
 * a three-laboratory group asking to be reclassified as a network is quoted
 * $75,000 against $9,000 for three Professional licences, so reclassifying
 * upward still costs more for very small groups. (At exactly one site short
 * of the minimum — 7 sites — this no longer holds against Accredited: $75,000
 * is less than 7 × $12,000 ($84,000). Accepted rather than fixed, because
 * Network is never actually sold below `NETWORK_MINIMUM_SITES`; that floor is
 * enforced in the order form, not by this arithmetic. See the ladder test file.)
 *
 * It is set to exactly what the rate card charges at `NETWORK_MINIMUM_SITES`,
 * which is the point of the number. Setting it *above* the card meant the
 * published floor and the first real quotation disagreed, which is a smaller
 * version of the page-contradicts-the-model failure this repricing exists to
 * fix. Unlike the previous rate card, the per-site rate here sits below
 * Accredited rather than exactly at it, so the volume discount is already real
 * at the advertised minimum instead of only starting the site after it.
 * `network-rate-card.ts` asserts the floor equals the card at the minimum.
 */
export const NETWORK_MINIMUM_USD = 75_000;

/**
 * A multi-year term, priced in the unit the buyers are funded in.
 *
 * Donor grants run in three-year cycles. Selling only an annual term asks a
 * grant-funded laboratory to re-justify the line item twice inside one award,
 * and it is also what turns the single lab six months from assessment into a
 * one-year customer: they buy, they pass, they drop to Community. A term priced to
 * match the grant closes that better than any feature gate could.
 */
export const TERM_YEARS = 3;
export const TERM_MULTIPLIER = 2.7;

export interface Plan {
  id: PlanId;
  name: string;
  /**
   * The signed tier a purchase of this plan produces.
   *
   * Network resolves to `max` because a network site gets the full capability
   * set — what is different about Network is the commercial shape (per site,
   * volume-declining, minimum contract) and not the software a given site runs.
   * Inventing a fourth tier whose capability list is identical to `max` would
   * be a tier that exists only to be kept in sync with another.
   */
  tier: Tier;
  /** Headline price, already formatted. */
  price: string;
  /** What the price is per. */
  cadence: string;
  /** Whether that headline is a fixed price or a floor. Drives the page copy. */
  priceKind: PriceKind;
  /** When `priceKind` is `floor`, what makes it move. Shown next to the price. */
  floorReason?: string;
  /** Annual price in US cents, for checkout. Null when there is no fixed figure. */
  annualUsdCents: number | null;
  /** Who this is for — a buyer, not a segment. */
  buyer: string;
  /** The moment they buy. One tier, one moment, no overlap with its neighbours. */
  moment: string;
  /** Bullets unique to this plan, above the inherited capability list. */
  highlights: readonly string[];
  /**
   * Notable things this plan does *not* include.
   *
   * Only used on Community. A laboratory that discovers the boundary after adopting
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

/**
 * The four plans.
 *
 * Each `moment` is the sentence that decides which tier a laboratory is in, and
 * they are deliberately disjoint. The old cards described Accredited as being
 * for "laboratories under formal qualification obligations, and the buyers who
 * audit them" while Professional was for proving compliance to an assessor —
 * two descriptions of the same lab, which meant an accreditation-driven buyer
 * could not tell which tier was theirs and defaulted to the cheaper one. The
 * cut now is: **Professional is when your laboratory is assessed. Accredited is
 * when your software is assessed. Network is when you are assessed on
 * laboratories you do not operate.**
 */
export const PLANS: readonly Plan[] = [
  {
    id: "free",
    name: TIER_LABELS.free,
    tier: "free",
    price: "$0",
    cadence: "self-hosted, unlimited users",
    priceKind: "free",
    annualUsdCents: 0,
    buyer: "The laboratory that has decided to keep its own records.",
    moment: "The day you rule out a cloud notebook on data-residency grounds.",
    highlights: [
      "Full ELN, samples, protocols, SOPs and inventory",
      "Tamper-evident audit trail — permanently, not as a trial",
      "Electronic signatures with re-authentication — permanently",
      "Unlimited users, unlimited research, unlimited history",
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
    price: "$3,000",
    cadence: "per laboratory / year",
    priceKind: "fixed",
    annualUsdCents: PRO_ANNUAL_USD * 100,
    buyer: "The accredited laboratory that has to stay accredited.",
    moment:
      "Between assessments — the surveillance visit, the nonconformity that has to be closed on record, the competency that lapses next month.",
    highlights: [
      "Compliance frameworks — adopt ISO 15189, ISO/IEC 17025 and ALCOA+ and work their requirements",
      "Continuous accreditation readiness, scored from your live data",
      "Real-time environmental monitoring with excursion alerts",
      "Audit trail verification and chain-head export",
      "One-click assessor evidence packs",
      "Quality management — nonconformity and CAPA, competency matrix, calibration scheduling",
      "REST API with scoped keys, and HMAC-signed outbound webhooks",
    ],
    inherits: "free",
    selfServe: false,
    featured: true,
    notes: [
      "A fixed price, not a starting point. Priced per laboratory, not per person.",
      `Three-year term available at ${TERM_MULTIPLIER}× the annual price, to fit a grant cycle.`,
    ],
  },
  {
    id: "max",
    name: TIER_LABELS.max,
    tier: "max",
    price: `From $${MAX_ANNUAL_USD.toLocaleString("en-US")}`,
    cadence: "per laboratory / year",
    priceKind: "floor",
    floorReason:
      "The validation pack is written against your actual deployment, so the quotation reflects your instruments and interfaces.",
    annualUsdCents: MAX_ANNUAL_USD * 100,
    buyer: "The laboratory whose software is itself subject to qualification.",
    moment:
      "The first time someone asks not whether your records are complete, but whether the system holding them has been validated — a sponsor audit, a GLP or 21 CFR Part 11 obligation, a regulatory submission.",
    highlights: [
      "21 CFR Part 11 and GLP frameworks — the obligations that fall on the system, not only the laboratory",
      "Validation pack — IQ, OQ and PQ documentation written against this deployment",
      "Named support contact who knows your deployment when an assessor is in the building",
    ],
    inherits: "pro",
    selfServe: false,
    featured: false,
    notes: [
      "Four times Professional, for a different obligation: your records versus your system.",
      `Three-year term available at ${TERM_MULTIPLIER}× the annual price, to fit a grant cycle.`,
    ],
  },
  {
    id: "network",
    name: "Network",
    tier: "max",
    price: `From $${NETWORK_MINIMUM_USD.toLocaleString("en-US")}`,
    cadence: `per year · minimum ${NETWORK_MINIMUM_SITES} sites`,
    priceKind: "floor",
    floorReason:
      "Priced per site against your site register. We quote from the register, not from a rate on a web page.",
    annualUsdCents: null,
    buyer: "The body accountable for laboratories it does not operate.",
    moment:
      "The day you have to report on forty laboratories you cannot visit this quarter.",
    highlights: [
      "Every Accredited capability at every site",
      "Central readiness console across the whole network — included, not an add-on",
      "One flat per-site rate, however many sites you add",
      "Consolidated invoicing and a single renewal date",
    ],
    inherits: "max",
    selfServe: false,
    featured: false,
    notes: [
      "Each site is licensed individually, so a site keeps working if the network agreement lapses.",
      "One renewal date, one invoice, one line item on the grant.",
      "Sites added mid-term are billed pro rata; the enrolled count does not fall during a term.",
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
