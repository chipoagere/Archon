/**
 * Generate the Ed25519 issuing keypair.
 *
 *     npx tsx scripts/licence-keygen.ts
 *
 * Run this ONCE, before your first sale, and treat the output as the crown
 * jewels of the business:
 *
 *   - The **private** key signs licences. It belongs on your issuing machine
 *     only, in `LICENCE_SIGNING_KEY`. It must never ship to a customer, never
 *     enter the repository, and never appear in a build artefact. Anyone
 *     holding it can mint themselves an unlimited licence.
 *
 *   - The **public** key verifies licences. It ships with every deployment in
 *     `LICENCE_PUBLIC_KEY`. It is not secret.
 *
 * Rotating the private key invalidates every licence already issued, so back it
 * up somewhere you will still have access to in five years.
 */

import { generateIssuerKeypair } from "../src/lib/licence/sign";

const { publicKey, privateKey } = generateIssuerKeypair();

const line = "─".repeat(74);

console.log(`
${line}
Archon licence issuing keypair
${line}

PUBLIC KEY — ships with every deployment. Put this in the .env of your app
and in .env.example, and in every customer's environment:

LICENCE_PUBLIC_KEY="${publicKey}"

${line}

PRIVATE KEY — keep on your issuing machine ONLY. Never commit it, never send
it to a customer, never put it in a Docker image or a build log:

LICENCE_SIGNING_KEY="${privateKey}"

${line}

Store the private key in a password manager now. If you lose it you cannot
issue or renew licences. If it leaks, anyone can mint their own.
${line}
`);
