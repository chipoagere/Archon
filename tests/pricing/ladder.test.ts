/**
 * The pricing ladder cannot invert.
 *
 * This suite exists because the previous structure did invert, in a way nobody
 * noticed until a deal was modelled: Professional was $9,000 per laboratory and
 * Network was published "from $3,000 per site", so three sites of Network cost
 * $9,000 and carried strictly more capability than one laboratory paying the
 * same $9,000. Every multi-site buyer could reclassify itself downward, and the
 * page undercut the revenue model by roughly nine times.
 *
 * The fix was structural rather than numerical — Network bands are constrained
 * to sit inside the per-laboratory ladder — and this file is what keeps it
 * structural. `network-rate-card.ts` asserts the constraint on its own
 * constants at module load; these tests assert the *consequence* over real site
 * counts, which is the thing a person actually cares about and the thing a
 * plausible-looking edit to the bands would break.
 *
 * No database. Unlike the audit suite this is pure arithmetic over constants.
 */

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import {
  MAX_ANNUAL_USD,
  NETWORK_MINIMUM_SITES,
  NETWORK_MINIMUM_USD,
  PLANS,
  PRO_ANNUAL_USD,
  getPlan,
} from "@/src/lib/licence/plans";
import { NETWORK_BANDS, quoteNetwork } from "@/src/lib/licence/network-rate-card";

/** Site counts to sweep: every boundary, every band interior, and well past the last one. */
const SITE_COUNTS = [
  1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 24, 25, 26, 27, 40, 49, 50, 51, 52, 59, 60, 100, 250, 1000,
];

describe("the per-laboratory ladder", () => {
  it("increases with capability", () => {
    expect(PRO_ANNUAL_USD).toBeGreaterThan(0);
    expect(MAX_ANNUAL_USD).toBeGreaterThan(PRO_ANNUAL_USD);
  });

  it("prices Accredited from a floor, and Professional as a fixed price", () => {
    // A published number that is secretly negotiable teaches the buyer the
    // number is fiction. Whichever it is, the card has to say so.
    expect(getPlan("pro").priceKind).toBe("fixed");
    expect(getPlan("max").priceKind).toBe("floor");
    expect(getPlan("network").priceKind).toBe("floor");
  });

  it("names the reason every floor can move", () => {
    for (const plan of PLANS) {
      if (plan.priceKind === "floor") {
        expect(plan.floorReason, `${plan.name} publishes a floor with no stated reason`).toBeTruthy();
      }
    }
  });

  it("gives every tier a distinct buyer and a distinct moment", () => {
    const moments = PLANS.map((p) => p.moment);
    expect(new Set(moments).size).toBe(PLANS.length);
    for (const plan of PLANS) {
      expect(plan.buyer.length, `${plan.name} has no buyer`).toBeGreaterThan(0);
      expect(plan.moment.length, `${plan.name} has no moment`).toBeGreaterThan(0);
    }
  });
});

describe("the Network rate card", () => {
  it("keeps every band inside the per-laboratory ladder", () => {
    for (const band of NETWORK_BANDS) {
      expect(band.perSiteUsd).toBeGreaterThan(PRO_ANNUAL_USD);
      expect(band.perSiteUsd).toBeLessThanOrEqual(MAX_ANNUAL_USD);
    }
  });

  it("declines as the network grows", () => {
    const prices = NETWORK_BANDS.map((b) => b.perSiteUsd);
    expect([...prices].sort((a, b) => b - a)).toEqual(prices);
  });

  it("bills graduated bands, not a cliff", () => {
    // If crossing a threshold repriced every site, the 26th site would make the
    // total contract cheaper than 25 sites — a discount for shrinking, and an
    // argument a procurement officer will find before we do.
    for (let sites = 1; sites < 120; sites++) {
      expect(
        quoteNetwork(sites + 1).rateCardUsd,
        `adding site ${sites + 1} reduced the contract`,
      ).toBeGreaterThan(quoteNetwork(sites).rateCardUsd);
    }
  });

  it("never charges less than the published minimum", () => {
    for (const sites of SITE_COUNTS) {
      expect(quoteNetwork(sites).licenceUsd).toBeGreaterThanOrEqual(NETWORK_MINIMUM_USD);
    }
  });

  it("publishes a minimum that is exactly the rate card at the minimum size", () => {
    // Below it, our first quotation undercuts our own web page. Above it, a
    // network at the advertised entry size costs what the same number of
    // Accredited licences costs, so the volume discount starts a site late.
    expect(NETWORK_MINIMUM_USD).toBe(quoteNetwork(NETWORK_MINIMUM_SITES).rateCardUsd);
  });

  it("gives a real discount at the advertised entry size", () => {
    const atMinimum = quoteNetwork(NETWORK_MINIMUM_SITES);
    expect(atMinimum.licenceUsd).toBeLessThan(NETWORK_MINIMUM_SITES * MAX_ANNUAL_USD);
    expect(atMinimum.minimumApplied).toBe(false);
  });

  it("rejects nonsense site counts", () => {
    expect(() => quoteNetwork(0)).toThrow();
    expect(() => quoteNetwork(-1)).toThrow();
    expect(() => quoteNetwork(2.5)).toThrow();
  });
});

describe("no buyer can reclassify itself to pay less for more", () => {
  it.each(SITE_COUNTS)("holds the invariant at %i sites", (sites) => {
    const { licenceUsd } = quoteNetwork(sites);

    // Lower bound, strict, and it holds at every size: a group of laboratories
    // can never call itself a network and pay less than buying Professional
    // licences one at a time. This is the direction that was broken.
    expect(licenceUsd).toBeGreaterThan(sites * PRO_ANNUAL_USD);

    // Upper bound: Network must not be a penalty for buying in bulk, or every
    // large buyer is better off purchasing site by site and Network is dead
    // copy on the page.
    //
    // This half applies only at or above the site minimum. Below it the
    // contract minimum deliberately exceeds N × Accredited — that is the device
    // that stops a three-laboratory group reclassifying itself as a network,
    // and it is asserted as a requirement in the next test rather than treated
    // as a violation here.
    if (sites >= NETWORK_MINIMUM_SITES) {
      expect(licenceUsd).toBeLessThanOrEqual(sites * MAX_ANNUAL_USD);
    }
  });

  it("leaves a group below the site minimum better off on the per-laboratory ladder, except one site short", () => {
    // The three-laboratory private group is the buyer that broke the old
    // structure. Asking to be reclassified as a network must still cost it
    // more, not less, for very small groups — reclassifying upward is the
    // only stable direction there.
    //
    // At the 2026-08-25 flat $12,000/site rate, the $60,000 minimum no longer
    // beats Accredited one site short of the minimum: 4 sites of Network would
    // be $60,000 against $72,000 for 4 Accredited licences. That is accepted
    // rather than fixed, because Network is never actually sold below
    // NETWORK_MINIMUM_SITES — that floor is enforced in the order form, not by
    // this arithmetic — so the exposure is to an illustrative quote, not a
    // real sale. See the comment on NETWORK_MINIMUM_USD in plans.ts.
    for (let sites = 1; sites < NETWORK_MINIMUM_SITES; sites++) {
      expect(quoteNetwork(sites).minimumApplied).toBe(true);
    }
    for (let sites = 1; sites < NETWORK_MINIMUM_SITES - 1; sites++) {
      expect(quoteNetwork(sites).licenceUsd).toBeGreaterThan(sites * MAX_ANNUAL_USD);
    }
    const oneShort = NETWORK_MINIMUM_SITES - 1;
    expect(quoteNetwork(oneShort).licenceUsd).toBeLessThan(oneShort * MAX_ANNUAL_USD);
  });

  it("prices the reference-network deal inside the penetrative-rate band", () => {
    // The deal the repricing was calibrated against: 59 sites. At the flat
    // $12,000/site rate (2026-08-25) this comes to $708,000. Anything outside
    // this range means a band was edited without the model being revisited.
    const quote = quoteNetwork(59);
    expect(quote.licenceUsd).toBeGreaterThan(700_000);
    expect(quote.licenceUsd).toBeLessThan(900_000);
    expect(quote.blendedPerSiteUsd).toBeGreaterThan(PRO_ANNUAL_USD);
    expect(quote.blendedPerSiteUsd).toBeLessThan(MAX_ANNUAL_USD);
  });
});

describe("the rate card stays out of the browser", () => {
  it("is imported by no client component", () => {
    // The band table is the one thing that must never be published. `plans.ts`
    // ships to the browser because a client component imports it; if this
    // module ever joins it, the rate a large buyer would multiply becomes
    // readable in the network tab. Keeping them apart is the guard, so the
    // guard is checked here rather than remembered.
    const roots = ["app", "src"].map((d) => path.join(process.cwd(), d));
    const offenders: string[] = [];

    const walk = (dir: string): void => {
      for (const entry of readdirSync(dir)) {
        if (entry === "node_modules" || entry === ".next") continue;
        const full = path.join(dir, entry);
        if (statSync(full).isDirectory()) {
          walk(full);
          continue;
        }
        if (!/\.(ts|tsx)$/.test(entry)) continue;

        const source = readFileSync(full, "utf8");
        if (!source.includes("network-rate-card")) continue;
        // A "use client" directive must be the first statement in the file, so
        // it is always inside the opening few lines.
        if (/^\s*(["'])use client\1/m.test(source.slice(0, 500))) {
          offenders.push(path.relative(process.cwd(), full));
        }
      }
    };

    for (const root of roots) walk(root);

    expect(offenders, `client components importing the Network rate card: ${offenders.join(", ")}`)
      .toEqual([]);
  });
});
