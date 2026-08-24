/**
 * Price a multi-site network off the rate card.
 *
 *   npx tsx scripts/quote-network.ts 59
 *   npx tsx scripts/quote-network.ts 59 --name "ACRN" --term 3
 *
 * The point of this script is that the number you take into a meeting comes
 * from the same constants the invariant is asserted against, rather than from a
 * spreadsheet that has quietly diverged from the product. It prints the band
 * breakdown too, because a buyer spending donor money has to justify the line
 * item to a funder, and "here is the schedule it was computed from" is a much
 * better answer than a single total.
 *
 * Nothing here touches the database or issues anything. It is arithmetic and a
 * printout — see `scripts/licence-issue.ts` for actually minting a key.
 */

import {
  MAX_ANNUAL_USD,
  NETWORK_MINIMUM_SITES,
  NETWORK_MINIMUM_USD,
  PRO_ANNUAL_USD,
  TERM_MULTIPLIER,
  TERM_YEARS,
} from "@/src/lib/licence/plans";
import { quoteNetwork } from "@/src/lib/licence/network-rate-card";

function usd(amount: number): string {
  return `$${Math.round(amount).toLocaleString("en-US")}`;
}

function main(): void {
  const args = process.argv.slice(2);
  const sites = Number(args[0]);

  if (!Number.isInteger(sites) || sites < 1) {
    console.error("Usage: npx tsx scripts/quote-network.ts <sites> [--name X] [--term <years>]");
    process.exit(1);
  }

  const nameIndex = args.indexOf("--name");
  const name = nameIndex >= 0 ? args[nameIndex + 1] : null;
  const termIndex = args.indexOf("--term");
  const termYears = termIndex >= 0 ? Number(args[termIndex + 1]) : 1;

  const quote = quoteNetwork(sites);

  console.log("");
  console.log(`  Network quotation${name ? ` — ${name}` : ""}`);
  console.log(`  ${sites} site${sites === 1 ? "" : "s"}, annual licence, USD`);
  console.log("  " + "─".repeat(58));

  for (const line of quote.lines) {
    const label = `${line.band} @ ${usd(line.perSiteUsd)}`;
    console.log(`  ${label.padEnd(34)}${usd(line.subtotalUsd).padStart(24)}`);
  }

  console.log("  " + "─".repeat(58));
  console.log(`  ${"Annual licence".padEnd(34)}${usd(quote.licenceUsd).padStart(24)}`);
  console.log(`  ${"Blended per site".padEnd(34)}${usd(quote.blendedPerSiteUsd).padStart(24)}`);

  if (quote.minimumApplied) {
    console.log("");
    console.log(
      `  The ${NETWORK_MINIMUM_SITES}-site contract minimum of ${usd(NETWORK_MINIMUM_USD)} applies here —`,
    );
    console.log(`  the bands alone would come to ${usd(quote.rateCardUsd)}.`);
  }

  if (termYears > 1) {
    // Only the three-year term is priced; anything else is quoted flat, because
    // inventing a multiplier per term length is how a discount schedule starts.
    const multiplier = termYears === TERM_YEARS ? TERM_MULTIPLIER : termYears;
    console.log("");
    console.log(`  ${termYears}-year term`);
    console.log(`  ${`${multiplier}× annual`.padEnd(34)}${usd(quote.licenceUsd * multiplier).padStart(24)}`);
    if (termYears === TERM_YEARS) {
      console.log(`  ${"Effective per year".padEnd(34)}${usd((quote.licenceUsd * multiplier) / termYears).padStart(24)}`);
    }
  }

  // The ladder check, printed rather than merely asserted, because it is the
  // thing to say out loud when a procurement officer asks why a network of this
  // size is not simply buying licences one at a time.
  console.log("");
  console.log("  Against the per-laboratory ladder");
  console.log(`  ${`${sites} × Professional`.padEnd(34)}${usd(sites * PRO_ANNUAL_USD).padStart(24)}`);
  console.log(`  ${`${sites} × Accredited`.padEnd(34)}${usd(sites * MAX_ANNUAL_USD).padStart(24)}`);
  console.log(
    `  ${"Network saving vs. Accredited".padEnd(34)}${usd(sites * MAX_ANNUAL_USD - quote.licenceUsd).padStart(24)}`,
  );
  console.log("");
  console.log("  Licence only. Deployment, validation and training are quoted separately —");
  console.log("  a donor budget funds implementation far more readily than software.");
  console.log("");
}

main();
