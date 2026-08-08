/**
 * Signature meanings — the statement a signer affirms.
 *
 * These live outside `src/lib/actions/signatures.ts` because that file carries
 * the `"use server"` directive, and such a file may export nothing but async
 * functions. A client component importing a plain object from it crashes the
 * server at render time with "a 'use server' file can only export async
 * functions". The dialog needs the labels and statements to render, so they
 * belong in a plain shared module that both sides may import.
 *
 * 21 CFR Part 11 §11.50 requires a signature to state what it signifies —
 * never a bare "signed" — which is why the statement is stored verbatim
 * alongside the signature rather than derived at display time.
 */

export type SignatureMeaning =
  | "AUTHORSHIP"
  | "REVIEW"
  | "APPROVAL"
  | "VERIFICATION"
  | "RESPONSIBILITY"
  | "WITNESS";

/** The statement a signer affirms, shown verbatim and stored with the signature. */
export const MEANING_STATEMENTS: Record<SignatureMeaning, string> = {
  AUTHORSHIP:
    "I certify that I am the author of this record and that it is a complete and accurate account of the work performed.",
  REVIEW:
    "I certify that I have reviewed this record and that it is complete, accurate and consistent with the supporting data.",
  APPROVAL:
    "I approve this record and authorise its use for its intended purpose.",
  VERIFICATION:
    "I certify that I have independently verified the contents of this record against the source data.",
  RESPONSIBILITY:
    "I accept responsibility for the contents of this record.",
  WITNESS:
    "I witnessed the work described in this record being performed as recorded.",
};

export const MEANING_LABELS: Record<SignatureMeaning, string> = {
  AUTHORSHIP: "Authorship",
  REVIEW: "Review",
  APPROVAL: "Approval",
  VERIFICATION: "Verification",
  RESPONSIBILITY: "Responsibility",
  WITNESS: "Witness",
};
