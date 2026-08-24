/**
 * The Network per-site rate card. **Not published, and not client-reachable.**
 *
 * ## Why this is a separate file
 *
 * `plans.ts` is imported by `billing-view.tsx`, which is a client component —
 * everything in it ships to the browser and is readable by anyone who opens the
 * network tab. The band table below must not be readable, so it cannot live
 * there. Keeping it in its own module that no client component imports is the
 * structural guard; `tests/pricing/ladder.test.ts` greps for the import and
 * fails if one ever appears, so the guard is checked rather than remembered.
 *
 * The reason it must not be published is the failure it was written to fix. The
 * pricing page used to say `From $3,000 per site`. A ministry running forty
 * sites does not read that as a floor, it reads it as a rate and multiplies:
 * $120,000, decided before the first meeting, against a model valuing the same
 * network near $1M. Nobody negotiates upward from a number their counterparty
 * published. A minimum contract value can be published safely because a small
 * buyer bounces off it and a large buyer cannot multiply it.
 *
 * ## The invariant
 *
 * Every band sits inside `[PRO_ANNUAL_USD, MAX_ANNUAL_USD]`. That single
 * property is what makes the ladder impossible to invert, and it is worth
 * spelling out why, because the old structure failed exactly here:
 *
 *   A network total is a sum of per-site prices, each drawn from a band. If
 *   every band is `> PRO` then the total is `> N × PRO`; if every band is
 *   `≤ MAX` then the total is `≤ N × MAX`. So for every site count N:
 *
 *       N × Professional  <  Network(N)  ≤  N × Accredited
 *
 * Which means a group can never reclassify itself as a network to pay less than
 * the per-laboratory ladder would charge, and never pays more than buying
 * Accredited licences one at a time. Both directions matter: the first stops
 * the three-laboratory group calling itself a network, the second stops Network
 * being a worse deal than the thing it is supposed to be a volume discount on.
 *
 * Under the old numbers — Professional $9,000, Network from $3,000 — three
 * sites of Network cost $9,000 and carried more capability than one laboratory
 * paying $9,000 for Professional. The whole multi-site market could buy the top
 * capability set for a third of the entry price. That is the inversion, and the
 * assertion at the bottom of this file is what stops it recurring silently.
 *
 * The assertions run at module load. They are checks over frozen constants, so
 * they either pass forever or fail the first time someone edits a number — an
 * import-time throw is the loudest available place for that to surface, and it
 * cannot fire in front of a customer without also having fired in the build.
 */

import {
  MAX_ANNUAL_USD,
  NETWORK_MINIMUM_SITES,
  NETWORK_MINIMUM_USD,
  PRO_ANNUAL_USD,
} from "./plans";

/**
 * Per-site price by band, in whole US dollars per site per year.
 *
 * Graduated, not cliff-edged: a 26-site network pays the first ten at $28,000
 * and the next fifteen at $25,000, exactly as an income tax band works. The
 * alternative — one rate applied to every site once a threshold is crossed —
 * makes the 26th site cheaper than the 25th in total contract value, which is
 * a discount for shrinking and an argument the buyer will find.
 */
export const NETWORK_BANDS: readonly { readonly upTo: number; readonly perSiteUsd: number }[] = [
  { upTo: 10, perSiteUsd: 28_000 },
  { upTo: 25, perSiteUsd: 25_000 },
  { upTo: 50, perSiteUsd: 22_000 },
  { upTo: Number.POSITIVE_INFINITY, perSiteUsd: 19_000 },
] as const;

export interface NetworkQuoteLine {
  /** Human-readable band, e.g. "sites 11–25". */
  band: string;
  sites: number;
  perSiteUsd: number;
  subtotalUsd: number;
}

export interface NetworkQuote {
  sites: number;
  lines: readonly NetworkQuoteLine[];
  /** What the bands alone come to, before the minimum is applied. */
  rateCardUsd: number;
  /** What is actually charged: the rate card, or the contract minimum if higher. */
  licenceUsd: number;
  /** True when the minimum is doing the work rather than the bands. */
  minimumApplied: boolean;
  blendedPerSiteUsd: number;
}

/**
 * Price a network of `sites` laboratories.
 *
 * Below `NETWORK_MINIMUM_SITES` this still computes a number, deliberately —
 * the quoting script needs to be able to show a small group what Network would
 * cost them and why the per-laboratory ladder is cheaper. Whether to *offer*
 * Network at that size is a commercial decision, not an arithmetic one, and it
 * is enforced in the order form rather than here.
 */
export function quoteNetwork(sites: number): NetworkQuote {
  if (!Number.isInteger(sites) || sites < 1) {
    throw new Error(`Site count must be a positive integer, got ${sites}`);
  }

  const lines: NetworkQuoteLine[] = [];
  let counted = 0;

  for (const band of NETWORK_BANDS) {
    if (counted >= sites) break;

    const bandCapacity = band.upTo - counted;
    const sitesInBand = Math.min(bandCapacity, sites - counted);
    const from = counted + 1;
    const to = counted + sitesInBand;

    lines.push({
      band: from === to ? `site ${from}` : `sites ${from}–${to}`,
      sites: sitesInBand,
      perSiteUsd: band.perSiteUsd,
      subtotalUsd: sitesInBand * band.perSiteUsd,
    });

    counted = to;
  }

  const rateCardUsd = lines.reduce((sum, line) => sum + line.subtotalUsd, 0);
  const licenceUsd = Math.max(rateCardUsd, NETWORK_MINIMUM_USD);

  return {
    sites,
    lines,
    rateCardUsd,
    licenceUsd,
    minimumApplied: licenceUsd > rateCardUsd,
    blendedPerSiteUsd: Math.round(licenceUsd / sites),
  };
}

/* ──────────────────────────────────────────────────────────────────────────
   Load-time assertions. See the invariant described in the file header.
   ────────────────────────────────────────────────────────────────────────── */

function assertRateCard(): void {
  const fail = (why: string): never => {
    throw new Error(
      `Network rate card violates the pricing ladder invariant: ${why}. ` +
        `Every band must sit inside ($${PRO_ANNUAL_USD.toLocaleString("en-US")}, ` +
        `$${MAX_ANNUAL_USD.toLocaleString("en-US")}] so that ` +
        `N × Professional < Network(N) ≤ N × Accredited holds at every site count.`,
    );
  };

  if (NETWORK_BANDS.length === 0) fail("the table is empty");

  let previousPrice = Number.POSITIVE_INFINITY;
  let previousUpTo = 0;

  for (const band of NETWORK_BANDS) {
    // Strictly above Professional: this is the half of the invariant that stops
    // a multi-site group buying the top capability set for less than the
    // per-laboratory ladder would charge them.
    if (band.perSiteUsd <= PRO_ANNUAL_USD) {
      fail(`band at $${band.perSiteUsd.toLocaleString("en-US")}/site is not above Professional`);
    }
    // At or below Accredited: without this, Network is a penalty for buying in
    // bulk and every large buyer is better off purchasing site by site.
    if (band.perSiteUsd > MAX_ANNUAL_USD) {
      fail(`band at $${band.perSiteUsd.toLocaleString("en-US")}/site exceeds Accredited`);
    }
    if (band.perSiteUsd >= previousPrice) {
      fail("bands must decline as the network grows");
    }
    if (band.upTo <= previousUpTo) {
      fail("band thresholds must increase");
    }
    previousPrice = band.perSiteUsd;
    previousUpTo = band.upTo;
  }

  if (previousUpTo !== Number.POSITIVE_INFINITY) {
    fail("the last band must be open-ended, or large networks price to nothing");
  }

  // The published floor must be exactly what the card charges at the minimum
  // site count — not below it and not above it.
  //
  // Below, and the first quotation we send undercuts our own published floor,
  // which is a small version of the page-disagrees-with-the-model failure this
  // repricing exists to fix. Above, and the minimum overrides the card at the
  // bottom of the range: a network at exactly the minimum size then pays what
  // the same number of Accredited licences would cost, so the volume discount
  // does not start until one site later and Network is pointless at its own
  // advertised entry point.
  const atMinimum = quoteNetwork(NETWORK_MINIMUM_SITES);
  if (NETWORK_MINIMUM_USD !== atMinimum.rateCardUsd) {
    fail(
      `the published minimum $${NETWORK_MINIMUM_USD.toLocaleString("en-US")} does not equal the ` +
        `rate card at ${NETWORK_MINIMUM_SITES} sites ($${atMinimum.rateCardUsd.toLocaleString("en-US")})`,
    );
  }
}

assertRateCard();
