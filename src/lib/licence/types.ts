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
   * Recording new work — as opposed to reading, exporting or demonstrating
   * what has already been written. See `canRecordWork` below and the
   * "Recording" section of `src/lib/auth/access.ts`, which is what this flag
   * actually gates.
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
 * Two deliberate decisions here:
 *
 * 1. **Audit-chain hashing and electronic signatures are NOT gated.** They are
 *    absent from this map entirely, so every deployment gets them. Notebook
 *    finalization requires a signature, so paywalling signatures would break
 *    the free tier's central workflow — and more importantly, we do not sell
 *    a weaker guarantee about a laboratory's own data. What is paid for is the
 *    ability to *demonstrate* integrity to an assessor, not to have it.
 *
 * 2. **No seat limits at any tier.** Seat caps push laboratories into shared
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
 * Customer-facing tier names.
 *
 * The internal identifiers stay `free`/`pro`/`max` because they are inside
 * signed licence payloads — renaming an identifier would invalidate every key
 * already issued. Only the labels change, and `normaliseTier` above absorbs the
 * older spellings that are still in the field.
 */
export const TIER_LABELS: Record<Tier, string> = {
  free: "Community",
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

/** Human-readable description of what each capability unlocks, used by the paywall. */
export const FEATURE_DESCRIPTIONS: Record<Feature, { title: string; blurb: string }> = {
  [FEATURES.RECORDS]: {
    title: "Recording new work",
    blurb:
      "Write new notebook entries, samples and other records. Everything already recorded stays readable and exportable without a licence.",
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
}

/** What an unlicensed deployment gets. Never an error state — it is a real product. */
export const COMMUNITY_ENTITLEMENTS: Entitlements = {
  tier: "free",
  features: TIER_FEATURES.free,
  expiresAt: null,
  expired: false,
  expiringSoon: false,
  inGrace: false,
  graceEndsAt: null,
  organizationName: null,
  reference: null,
};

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
 * `expired` distinguishes a lapsed licence from one that was never installed —
 * `source`-specific phrasing (trial vs. pilot vs. paid) is intentionally not
 * attempted here; it needs a richer entitlements shape than this tier carries.
 */
export function licenceRequiredMessage(entitlements: Entitlements): string {
  return entitlements.expired
    ? "This laboratory's licence has lapsed, so its records are read-only. Everything already recorded stays readable and exportable. Install a licence at Settings → Billing to record new work."
    : "This laboratory has no licence, so its records are read-only. Everything already recorded stays readable and exportable. Install a licence at Settings → Billing to record new work.";
}
