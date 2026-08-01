import type { Metadata } from "next";
import Link from "next/link";
import { TIER_FEATURES, FEATURE_DESCRIPTIONS, type Tier } from "@/src/lib/licence/types";

export const metadata: Metadata = {
  title: "Pricing — Archon",
  description:
    "Free for the notebook, samples, inventory and tamper-evident audit trail. Paid tiers add accreditation readiness, assessor evidence packs and quality management. Priced per laboratory, never per seat.",
};

const TIERS: {
  tier: Tier;
  name: string;
  price: string;
  cadence: string;
  pitch: string;
  base: string[];
  cta: { label: string; href: string };
  featured?: boolean;
}[] = [
  {
    tier: "community",
    name: "Community",
    price: "Free",
    cadence: "self-hosted · unlimited users · permanent",
    pitch:
      "The whole laboratory notebook, and a tamper-evident record you can rely on. Yours to keep, with no expiry.",
    base: [
      "Electronic lab notebook with version history",
      "Sample pipeline and configurable workflows",
      "Protocols, SOPs and execution tracking",
      "Inventory, equipment and specimen archive",
      "Cold-chain monitoring and alerts",
      "Tamper-evident audit trail (SHA-256 chained)",
      "Electronic signatures on finalization",
      "AES-256-GCM encryption at rest",
    ],
    cta: { label: "Start free", href: "/signup" },
  },
  {
    tier: "professional",
    name: "Professional",
    price: "$600",
    cadence: "per laboratory / month · billed annually",
    pitch:
      "Everything you need to walk into an assessment knowing where you stand and what you can prove.",
    base: ["Everything in Community"],
    cta: { label: "Request a quotation", href: "/signup?intent=professional" },
    featured: true,
  },
  {
    tier: "accredited",
    name: "Accredited",
    price: "$2,200",
    cadence: "per laboratory / month · billed annually",
    pitch:
      "For laboratories under formal accreditation, where the software itself has to be qualified.",
    base: ["Everything in Professional"],
    cta: { label: "Talk to us", href: "/signup?intent=accredited" },
  },
];

export default function PricingPage() {
  return (
    <>
      <section className="mk-section mk-section-hero">
        <div className="mk-container">
          <span className="mk-clause">Priced per laboratory</span>
          <h1 className="mk-h1">No seat limits. Ever.</h1>
          <p className="mk-lede">
            Charging per user pushes laboratories into shared logins, and a shared login destroys
            the attribution that makes an audit trail worth anything. So Archon is priced per
            laboratory, and you can add every technician, student and visiting researcher you have.
          </p>

          <div className="mk-tiers">
            {TIERS.map((t) => {
              // Show only what this tier adds over the one below it.
              const inherited =
                t.tier === "accredited"
                  ? TIER_FEATURES.professional
                  : t.tier === "professional"
                    ? TIER_FEATURES.community
                    : [];
              const added = TIER_FEATURES[t.tier].filter((f) => !inherited.includes(f));

              return (
                <div key={t.tier} className={`mk-tier ${t.featured ? "is-featured" : ""}`}>
                  <span className="mk-tier-name">{t.name}</span>
                  <div className="mk-tier-price">{t.price}</div>
                  <p className="mk-tier-cadence">{t.cadence}</p>
                  <p className="mk-tier-pitch">{t.pitch}</p>

                  <ul className="mk-tier-list">
                    {t.base.map((item) => (
                      <li key={item}>{item}</li>
                    ))}
                    {added.map((f) => (
                      <li key={f}>{FEATURE_DESCRIPTIONS[f].title}</li>
                    ))}
                  </ul>

                  <Link
                    href={t.cta.href}
                    className={`mk-btn ${t.featured ? "mk-btn-primary" : "mk-btn-ghost"} mk-btn-lg`}
                  >
                    {t.cta.label}
                  </Link>
                </div>
              );
            })}
          </div>

          <p className="mk-note">
            Prices shown in US dollars, excluding any tax due in your jurisdiction. Grant-funded and
            public-sector laboratories in low and middle income countries: ask us about reduced
            pricing &mdash; it exists and it is not a secret.
          </p>
        </div>
      </section>

      <section className="mk-section">
        <div className="mk-container">
          <span className="mk-clause">Common questions</span>
          <h2 className="mk-h2">How this actually works.</h2>

          <div className="mk-faq">
            <div className="mk-faq-item">
              <h3 className="mk-h3">Can we pay by invoice?</h3>
              <p>
                Yes, and most institutional customers do. Raise a purchase order, we invoice, you
                pay by bank transfer, and we email a licence key you paste into your deployment. No
                card is needed at any point.
              </p>
            </div>
            <div className="mk-faq-item">
              <h3 className="mk-h3">What happens if we stop paying?</h3>
              <p>
                Your licence runs to its expiry date and then the laboratory returns to the free
                Community tier. Nothing is deleted, locked or held hostage: every record, every
                audit entry and every signature stays exactly where it is and stays readable. You
                lose the compliance reporting, not your data.
              </p>
            </div>
            <div className="mk-faq-item">
              <h3 className="mk-h3">Does Archon phone home to check our licence?</h3>
              <p>
                No. Licences are cryptographically signed and verified on your own server, so an
                air-gapped deployment works normally. We cannot see your usage, because there is no
                mechanism by which we could.
              </p>
            </div>
            <div className="mk-faq-item">
              <h3 className="mk-h3">Who hosts it?</h3>
              <p>
                You do. Archon installs on your own server or your institution&rsquo;s
                infrastructure, which is the point &mdash; it is built for laboratories whose data
                is not permitted to leave the country.
              </p>
            </div>
            <div className="mk-faq-item">
              <h3 className="mk-h3">What is in the validation pack?</h3>
              <p>
                Installation, operational and performance qualification protocols (IQ/OQ/PQ) written
                against your deployment, plus the traceability matrix and a summary report. This is
                the documentation a regulated buyer is expected to hold, and it is what the
                Accredited tier is really for.
              </p>
            </div>
            <div className="mk-faq-item">
              <h3 className="mk-h3">Can we try the compliance features first?</h3>
              <p>
                Yes. Ask for an evaluation licence and we will issue a time-limited key for your
                deployment. Nothing needs to be migrated afterwards &mdash; it is the same
                installation either way.
              </p>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
