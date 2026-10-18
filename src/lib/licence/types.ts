/**
 * Licensing model.
 *
 * Archon is sold to laboratories that self-host, often behind a firewall and
 * sometimes with no internet access at all. A licence therefore cannot be a
 * server call — it is an **offline-verifiable signed token**.
 *
 *   Sarah's issuer  →  signs with an Ed25519 private key
 *   Customer's app  →  verifies with the bundled public key
 *
 * Consequences that matter commercially:
 *
 *   - An air-gapped deployment works. No phone-home, which would contradict
 *     the data-sovereignty guarantee the product is sold on.
 *   - Invoice-paid customers work identically to card-paid ones. The licence is
 *     issued by hand from the admin page; no payment provider is involved.
 *   - Expiry is intrinsic. A lapsed licence degrades to Community rather than
 *     locking anyone out of their own records.
 */

export type Tier = "free" | "pro" | "max";

/**
 * Tier names as they were issued before the rename.
 *
 * Licences already in the field name the old tiers, and they are signed — the
 * name is inside the signature, so it cannot be rewritten without reissuing
 * every licence and asking customers to paste a new key. Accepting the old
 * spellings costs one lookup and avoids breaking a running deployment on a
 * renaming exercise.
 */
const LEGACY_TIER_NAMES: Record<string, Tier> = {
  community: "free",
  professional: "pro",
  accredited: "max",
};

/** Resolve any tier spelling, current or legacy, to the current one. */
export function normaliseTier(value: string | null | undefined): Tier | null {
  if (!value) return null;
  if (value === "free" || value === "pro" || value === "max") return value;
  return LEGACY_TIER_NAMES[value] ?? null;
}

/**
 * Capability flags. Gate on these, never on the tier name — it keeps
 * one-off arrangements (a pilot, a discounted grant-funded lab) possible
 * without inventing a new tier.
 */
export const FEATURES = {
  /**
   * Recording work at all: the notebook, samples, protocols, SOPs, inventory,
   * attendance, datasets, workflows — every write to the laboratory's record.
   *
   * **This is the capability that makes Archon a product rather than a
   * viewer.** It is one flag and not a dozen because it is one sellable thing:
   * nobody buys the sample register without the notebook, and a flag per module
   * would be a dozen flags always sold together and kept in sync by hand.
   *
   * Reading and exporting are deliberately *not* behind it. An unlicensed
   * laboratory keeps every entry, signature and audit record it has already
   * written, readable and exportable, indefinitely — see
   * `ARCHIVE_ENTITLEMENTS`. What a licence buys is the right to keep writing.
   */
  RECORDS: "records",
  /** Audit chain verification UI and chain-head export. */
  INTEGRITY: "integrity",
  /**
   * Accreditation readiness *and* the compliance framework workspace.
   *
   * One flag rather than two, because they are two views of a single sellable
   * thing: `/compliance` is where a laboratory adopts a standard and works its
   * requirements, `/accreditation` is the score derived from that same data.
   * Splitting them would mean two flags always sold together and kept in sync
   * by hand — and eventually one of them gated and the other not.
   */
  ACCREDITATION: "accreditation",
  /** Live environmental monitoring: sensor environments, readings and alerts. */
  MONITORING: "monitoring",
  /** Assessor evidence pack generation. */
  EVIDENCE_PACKS: "evidence_packs",
  /** Nonconformity/CAPA, competency matrix, calibration schedule. */
  QUALITY: "quality",
  /** REST API v1 and outbound webhooks. */
  API: "api",
  /** IQ/OQ/PQ validation documentation pack. */
  VALIDATION_PACK: "validation_pack",
  /** Named support contact and assessor preparation. */
  PRIORITY_SUPPORT: "priority_support",
} as const;

export type Feature = (typeof FEATURES)[keyof typeof FEATURES];

/**
 * Tier → capability mapping.
 *
 * Three deliberate decisions here:
 *
 * 1. **There is no free tier of the software.** `free` carries no capabilities
 *    at all, `RECORDS` included, so an organization with no licence may read
 *    and export what it has already recorded and may not record anything new.
 *    It is not a product and is not sold — it is the state a laboratory lapses
 *    into, and the state a trial ends in. Every laboratory that is *using*
 *    Archon holds a licence: a trial, a pilot grant, or a paid key.
 *
 * 2. **Audit-chain hashing and electronic signatures are still NOT gated.**
 *    They are absent from this map entirely, so they apply to every record in
 *    every deployment. We do not sell a weaker guarantee about a laboratory's
 *    own data, and an audit trail with gaps in it where the licence lapsed
 *    would be worth less than no audit trail at all. What is gated is writing
 *    new records, not the integrity of the ones already written.
 *
 * 3. **No seat limits at any tier.** Seat caps push laboratories into shared
 *    logins, shared logins destroy attribution, and attribution is the product.
 *    Pricing is per laboratory.
 */
export const TIER_FEATURES: Record<Tier, readonly Feature[]> = {
  free: [],
  pro: [
    FEATURES.RECORDS,
    FEATURES.INTEGRITY,
    FEATURES.ACCREDITATION,
    FEATURES.MONITORING,
    FEATURES.EVIDENCE_PACKS,
    FEATURES.QUALITY,
    FEATURES.API,
  ],
  max: [
    FEATURES.RECORDS,
    FEATURES.INTEGRITY,
    FEATURES.ACCREDITATION,
    FEATURES.MONITORING,
    FEATURES.EVIDENCE_PACKS,
    FEATURES.QUALITY,
    FEATURES.API,
    FEATURES.VALIDATION_PACK,
    FEATURES.PRIORITY_SUPPORT,
  ],
};

/**
 * Capabilities every paid tier carries, whatever its signed payload says.
 *
 * This exists for one reason: **licences already issued do not mention
 * `RECORDS`.** A `features` array is baked into the signature, so every key and
 * pilot grant in the field lists the capability set as it stood when it was
 * signed — and none of them list the capability that was ungated at the time.
 * Resolving entitlements straight from the payload would therefore turn every
 * existing paying customer read-only at the moment this shipped.
 *
 * Unioning these in for any non-`free` tier fixes that honestly: nobody was
 * ever sold a Professional licence that excluded recording work. The explicit
 * `features` array keeps its purpose — bespoke grants that add or withhold a
 * *sellable* capability — it simply cannot withhold the floor of the product.
 */
export const CORE_FEATURES: readonly Feature[] = [FEATURES.RECORDS];

/**
 * A licence's effective capabilities: what it was signed with, plus the core
 * capabilities implied by its tier.
 *
 * Applied where entitlements are *resolved*, never where the stored row is
 * compared against its token — `revalidateLicence` must keep comparing raw
 * payloads, or every visit to the billing page would see drift and rewrite.
 */
export function withCoreFeatures(tier: Tier, features: readonly Feature[]): Feature[] {
  if (tier === "free") return [...new Set(features)];
  return [...new Set([...CORE_FEATURES, ...features])];
}

/**
 * Customer-facing tier names.
 *
 * The internal identifiers stay `free`/`pro`/`max` because they are inside
 * signed licence payloads — renaming an identifier would invalidate every key
 * already issued. Only the labels change, and `normaliseTier` above absorbs the
 * older spellings that are still in the field.
 *
 * `free` is labelled **Archive** rather than "Community": it is no longer a
 * tier of the product anyone is invited to stay on, it is the read-only
 * custody of records that a lapsed or never-licensed laboratory keeps. Naming
 * it after a community implies an offer, and there is no longer an offer there.
 */
export const TIER_LABELS: Record<Tier, string> = {
  free: "Archive",
  pro: "Professional",
  max: "Accredited",
};

export const TIER_ORDER: Record<Tier, number> = {
  free: 0,
  pro: 1,
  max: 2,
};

/**
 * How many researches a laboratory may run *at the same time*.
 *
 * **Unmetered at every tier, deliberately.** The mechanism is kept — both
 * `entitlements.ts` and `platform.ts` still consult this table — so a limit can
 * be reintroduced by changing a number here and nothing else. What changed is a
 * commercial judgement, not the code.
 *
 * The cap used to be 1 on Community and 15 on Professional. Two problems with that:
 *
 *   1. It was the only crippled thing in a tier sold on being uncrippled. The
 *      whole strategy rests on the notebook being free and complete, and one
 *      concurrent study is not a complete notebook — it reads as a throttle
 *      designed to force an upgrade, which is the exact impression the free
 *      tier exists to avoid. It also had nothing to do with compliance, so it
 *      could not be explained by the sentence that explains every other
 *      boundary in this file.
 *   2. Once Community is uncapped, a cap on Professional inverts the ladder in the
 *      other direction — a paying laboratory metered where a free one is not.
 *      The meter cannot survive an uncrippled Community tier, so it goes with it.
 *
 * The boundary that remains is the honest one, and it is the same at every
 * tier: integrity is free, *demonstrating* integrity is paid.
 *
 * Archived researches were always unlimited and still are. A laboratory's
 * history is not a thing to be rationed, and a product that charged for keeping
 * old records reachable would be selling against the accreditation case it is
 * built on.
 */
export const TIER_ACTIVE_RESEARCH_LIMIT: Record<Tier, number | null> = {
  free: null, // unlimited
  pro: null, // unlimited
  max: null, // unlimited
};

/**
 * The trial every new laboratory starts on.
 *
 * Since nothing is free, a laboratory cannot evaluate Archon by using it unless
 * something grants it the ability to write — so creating a laboratory mints a
 * trial licence on the spot. See `src/lib/licence/trial.ts`.
 *
 * **Thirty days, at the top tier.** Thirty rather than fourteen because the
 * buyers are institutional: a laboratory manager who wants to evaluate against
 * a real assessment has to get a quality manager and a technician into it, and
 * two weeks disappears into one procurement cycle. Top tier rather than
 * Professional because a trial that hides half the product cannot answer the
 * question the trial exists to answer, and because the validation pack is the
 * thing an Accredited buyer most needs to see before raising a purchase order.
 *
 * It is distinct from the pilot programme: a trial is automatic, uncapped and
 * granted to everyone, a pilot is a limited cohort with a code and a longer
 * term. A laboratory can have both, in that order.
 */
export const TRIAL_DAYS = 30;
export const TRIAL_TIER: Tier = "max";
export const TRIAL_NOTE = `${TRIAL_DAYS}-day evaluation`;

/** Human-readable description of what each capability unlocks, used by the paywall. */
export const FEATURE_DESCRIPTIONS: Record<Feature, { title: string; blurb: string }> = {
  [FEATURES.RECORDS]: {
    title: "Recording work",
    blurb:
      "The notebook, the sample register, protocol execution, SOPs, the stock room and equipment, attendance and datasets — everything that writes to your laboratory's record. Records already written stay readable and exportable whether or not a licence is current.",
  },
  [FEATURES.INTEGRITY]: {
    title: "Audit trail verification",
    blurb:
      "Re-verify the full hash chain on demand and export the chain head, so you can demonstrate to an assessor that no record has been altered.",
  },
  [FEATURES.ACCREDITATION]: {
    title: "Compliance and accreditation readiness",
    blurb:
      "Adopt ISO/IEC 17025, 21 CFR Part 11, GLP, ALCOA+ and more, work their requirements in one place, and see a continuous clause-by-clause readiness score derived from your live data rather than from a questionnaire.",
  },
  [FEATURES.MONITORING]: {
    title: "Real-time environmental monitoring",
    blurb:
      "Live temperature, humidity and other sensor readings from your storage and instruments, with excursion alerts and the continuous record an assessor expects for sample integrity.",
  },
  [FEATURES.EVIDENCE_PACKS]: {
    title: "Assessor evidence packs",
    blurb:
      "Generate a complete, dated, hash-sealed evidence document covering integrity, competency, calibration, controlled documents and nonconformities in one click.",
  },
  [FEATURES.QUALITY]: {
    title: "Quality management",
    blurb:
      "Nonconformity and CAPA register with enforced effectiveness review, personnel competency matrix with automatic expiry, and equipment calibration scheduling.",
  },
  [FEATURES.API]: {
    title: "API and webhooks",
    blurb:
      "Versioned REST API with scoped keys and HMAC-signed outbound webhooks, for integrating instruments and downstream systems.",
  },
  [FEATURES.VALIDATION_PACK]: {
    title: "Validation pack (IQ/OQ/PQ)",
    blurb:
      "Installation, operational and performance qualification protocols for this deployment — the documentation a regulated buyer is required to hold.",
  },
  [FEATURES.PRIORITY_SUPPORT]: {
    title: "Named support",
    blurb: "A named support contact and direct assistance preparing for assessment.",
  },
};

/**
 * The signed payload. Field names are short because the token is pasted by hand
 * by some customers; keeping it compact keeps it manageable.
 */
export interface LicencePayload {
  /** Format version, so verification can reject anything it does not understand. */
  v: 1;
  /** Organization id this licence is bound to, or "*" for any org in the deployment. */
  org: string;
  /** Laboratory name, shown in the UI so a mis-issued licence is obvious. */
  name: string;
  tier: Tier;
  /** Explicit capability grants. Normally derived from the tier, but overridable. */
  features: Feature[];
  /** Unix seconds. */
  iat: number;
  /** Unix seconds. Licences always expire — perpetual licences are a support trap. */
  exp: number;
  /** Invoice number, purchase order, or payment-provider subscription id. */
  ref?: string;
  /** Free-text note carried into the billing page, e.g. "Grant-funded pilot". */
  note?: string;
}

/**
 * How long paid capabilities continue after a licence's stated expiry.
 *
 * Institutional renewals are slow for reasons that have nothing to do with
 * willingness to pay: a purchase order clears a finance office when it clears.
 * Without a grace period a laboratory can lose its accreditation tooling in the
 * week it is being assessed, because an invoice was still moving between desks
 * — which is a bad outcome for them and an unnecessary one for us.
 *
 * Fourteen days is deliberately modest. It is enough to absorb an
 * administrative overrun, not enough to be a free extension of the term.
 *
 * This is applied when a licence is *read*, not baked into the signature. The
 * signed expiry is the date that was sold and never moves; grace is a policy of
 * the deployment interpreting it. That means changing this number takes effect
 * immediately for every laboratory, with no keys reissued.
 */
export const GRACE_PERIOD_DAYS = 14;

export const GRACE_PERIOD_MS = GRACE_PERIOD_DAYS * 24 * 60 * 60 * 1000;

/**
 * The one sentence that describes what happens after the grace period, said
 * identically on the public site, in the app, and in the Terms of Service.
 *
 * Built from `GRACE_PERIOD_DAYS` and `TIER_LABELS.free` rather than typed out
 * three times, so a future change to either — the length of the grace period,
 * or the name of the tier a lapsed laboratory lands on — cannot leave one of
 * the three places saying something the other two no longer do.
 *
 * **The tier named here is `TIER_LABELS.free` ("Archive"), not "Community".**
 * "Community" was the tier's name before it was deliberately retired — see the
 * note on `TIER_LABELS` above and the `@deprecated` note on
 * `COMMUNITY_ENTITLEMENTS` — because it is no longer an offer a laboratory is
 * invited to stay on, only the read-only custody of records it keeps. Anyone
 * asked to standardise this sentence using the literal word "Community" is
 * holding stale wording; this constant is what the rest of the codebase
 * already settled on, including a commit that purged "Community" from the
 * verification scripts for exactly this reason.
 */
export const GRACE_PERIOD_NOTICE = `After a ${GRACE_PERIOD_DAYS}-day grace period, your laboratory moves to the ${TIER_LABELS.free} tier. Paid modules, including accreditation and compliance, become read-only. Your records stay intact, and you can view and export them at any time.`;

export interface Entitlements {
  tier: Tier;
  features: readonly Feature[];
  /** Null when running unlicensed on the Community tier. */
  expiresAt: Date | null;
  /**
   * True once capabilities have actually dropped back to Community.
   *
   * Note this is *not* simply "past `expiresAt`" — a licence inside its grace
   * period has passed its expiry date and is still granting its tier. Anything
   * deciding what a laboratory may do should read `features`, and anything
   * telling a human what is going on should read `inGrace` too.
   */
  expired: boolean;
  /** Set when the licence expires within 30 days, to drive a renewal prompt. */
  expiringSoon: boolean;
  /**
   * Past the stated expiry, still granting capabilities, counting down.
   *
   * Mutually exclusive with `expired`: a licence is in grace, or it has lapsed,
   * never both.
   */
  inGrace: boolean;
  /** When grace runs out and capabilities stop. Null unless `inGrace`. */
  graceEndsAt: Date | null;
  organizationName: string | null;
  reference: string | null;
  /**
   * How the licence arrived: `"trial"`, `"pilot"`, `"manual"`, `"stripe"`,
   * `"paynow"`, or `"none"` when there is no licence at all.
   *
   * Carried on the entitlements rather than read from the row separately so
   * that a banner can say "your trial ends on" instead of the uselessly vague
   * "your licence expires on" — the two need different words and the same date.
   */
  source: string;
  /**
   * True when this laboratory may read its records and not write them.
   *
   * Derived from `RECORDS`, not stored, so there is exactly one definition of
   * read-only and it is the same one the server guards enforce.
   */
  readOnly: boolean;
}

/**
 * What a laboratory with no current licence gets: its own records, read-only.
 *
 * Never an error state and never a lock-out. Every entry, signature, sample and
 * audit record stays readable and exportable indefinitely — a system of record
 * that withheld the record because an invoice was late would be indefensible,
 * and it is the opposite of the reason a laboratory self-hosts in the first
 * place. What stops is writing.
 */
export const ARCHIVE_ENTITLEMENTS: Entitlements = {
  tier: "free",
  features: TIER_FEATURES.free,
  expiresAt: null,
  expired: false,
  expiringSoon: false,
  inGrace: false,
  graceEndsAt: null,
  organizationName: null,
  reference: null,
  source: "none",
  readOnly: true,
};

/**
 * Previous name for `ARCHIVE_ENTITLEMENTS`, kept so nothing importing it breaks
 * mid-refactor. The tier it describes is no longer a community offer.
 *
 * @deprecated Use `ARCHIVE_ENTITLEMENTS`.
 */
export const COMMUNITY_ENTITLEMENTS: Entitlements = ARCHIVE_ENTITLEMENTS;

/**
 * Everything, to everyone, for nothing.
 *
 * Returned in place of a real licence lookup while `PAYWALL_ENFORCED` is false
 * — see src/lib/licence/entitlements.ts. Presented as the top tier rather than
 * as a special fourth state so that every consumer keeps working unchanged:
 * `hasFeature` finds every capability, `TIER_ACTIVE_RESEARCH_LIMIT.max` is
 * null so research capacity is unlimited, and nothing has to learn a new case.
 *
 * `expiresAt: null` matters — a non-null date would make the billing page
 * count down towards an expiry that will never arrive.
 */
export const UNLOCKED_ENTITLEMENTS: Entitlements = {
  tier: "max",
  features: TIER_FEATURES.max,
  expiresAt: null,
  expired: false,
  expiringSoon: false,
  inGrace: false,
  graceEndsAt: null,
  organizationName: null,
  reference: null,
  source: "unlocked",
  readOnly: false,
};

export function hasFeature(entitlements: Entitlements, feature: Feature): boolean {
  return entitlements.features.includes(feature);
}

/** Whether this laboratory may record new work, as opposed to reading old work. */
export function canRecordWork(entitlements: Entitlements): boolean {
  return entitlements.features.includes(FEATURES.RECORDS);
}

/**
 * The one sentence a laboratory sees when a write is refused for want of a
 * licence.
 *
 * Centralised because it is said by server actions, API routes and the UI, and
 * a boundary explained three different ways reads as three different faults.
 * It names what still works, because that is the part people do not believe.
 */
export function licenceRequiredMessage(entitlements: Entitlements): string {
  const lapsed = entitlements.expired || entitlements.source !== "none";
  return lapsed
    ? "This laboratory's licence has lapsed, so its records are read-only. Everything already recorded stays readable and exportable. Install a licence at Settings → Billing to record new work."
    : "This laboratory has no licence, so its records are read-only. Everything already recorded stays readable and exportable. Start a trial or install a licence at Settings → Billing to record new work.";
}
