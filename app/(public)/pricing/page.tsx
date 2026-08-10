import type { Metadata } from "next";
import Link from "next/link";
import { IconCheck, IconTicket, IconX } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/src/lib/utils";
import { PLANS } from "@/src/lib/licence/plans";
import { FEATURE_DESCRIPTIONS } from "@/src/lib/licence/types";
import {
  getPilotAvailability,
  type PilotAvailability,
} from "@/src/lib/licence/pilot-availability";
import { getSession } from "@/src/lib/auth/get-session";
import { COMPANY } from "@/src/lib/legal/company";
import { LegalEmail } from "@/src/components/legal/legal-shell";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Archon pricing. Unlimited users at every tier. An expired licence degrades to Free rather than locking a laboratory out of its own records.",
};

/** Pilot availability is a live count — this page must not be cached. */
export const dynamic = "force-dynamic";

/**
 * A quotation request with the plan already filled in.
 *
 * Every paid plan is sold by quotation, so this button is the top of the sales
 * funnel rather than a fallback. Prefilling the subject and the questions we
 * would otherwise have to ask means the first reply can contain an actual
 * quotation instead of a request for more information.
 */
function quotationMailto(planName: string): string {
  const to = COMPANY.email.sales.value ?? "";
  const subject = `Archon ${planName} — quotation request`;
  const body = [
    `Please send a quotation for Archon ${planName}.`,
    ``,
    `Laboratory / institution:`,
    `Country:`,
    `Approximate number of staff who would use it:`,
    `Number of sites:`,
    `Accreditation you are working to (ISO/IEC 17025, GLP, other):`,
    `Preferred payment method (bank transfer / purchase order):`,
    ``,
    `Anything else we should know:`,
  ].join("\n");

  return `mailto:${to}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export default async function PricingPage() {
  const [pilot, session] = await Promise.all([getPilotAvailability(), getSession()]);

  return (
    <div className="mx-auto w-full max-w-6xl px-6 py-16">
      <header className="max-w-3xl">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted-foreground">
          Pricing
        </p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">
          Priced per laboratory. Never per person.
        </h1>
        <p className="mt-5 text-lg leading-relaxed text-muted-foreground">
          Archon is self-hosted, so what you are buying is not access to your own records — you
          already have those, permanently, on your own server. What a licence buys is the ability to{" "}
          <em>prove</em> those records are intact, and to walk an assessor through it.
        </p>
      </header>

      {/* The two commitments. Stated before the prices, because they are the
          part a procurement officer is actually deciding on. */}
      <div className="mt-10 grid gap-4 sm:grid-cols-2">
        <Principle title="Unlimited users at every tier">
          Seat caps drive shared logins, and shared logins destroy attribution — which is the whole
          point of an audit trail. We do not sell seats and we will not start.
        </Principle>
        <Principle title="An expired licence degrades to Free">
          It never locks a laboratory out of its own records. Paid capabilities pause; every entry,
          signature and audit record stays readable and exportable, indefinitely.
        </Principle>
      </div>

      {/* Plans */}
      <div className="mt-14 grid gap-5 lg:grid-cols-4">
        {PLANS.map((plan) => {
          return (
            <div
              key={plan.id}
              className={cn(
                "flex flex-col rounded-xl border p-6",
                plan.featured && "border-primary/50 shadow-lg ring-1 ring-primary/20",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-lg font-semibold tracking-tight">{plan.name}</h2>
                {plan.featured && (
                  <Badge variant="outline" className="text-[10px]">
                    Most laboratories
                  </Badge>
                )}
                {!plan.selfServe && (
                  <Badge variant="outline" className="text-[10px]">
                    Quotation
                  </Badge>
                )}
              </div>

              <div className="mt-4">
                <span className="text-3xl font-bold tracking-tight">{plan.price}</span>
                <span className="ml-2 text-xs text-muted-foreground">{plan.cadence}</span>
              </div>

              <p className="mt-3 min-h-[3.5rem] text-sm leading-relaxed text-muted-foreground">
                {plan.pitch}
              </p>

              <div className="mt-5 border-t pt-5">
                {plan.inherits && (
                  <p className="mb-3 text-sm font-medium">
                    Everything in {PLANS.find((p) => p.id === plan.inherits)?.name}, plus
                  </p>
                )}
                <ul className="space-y-2.5">
                  {plan.highlights.map((line) => (
                    <li key={line} className="flex items-start gap-2 text-sm">
                      <IconCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" />
                      <span className="text-muted-foreground">{line}</span>
                    </li>
                  ))}
                  {plan.excluded?.map((line) => (
                    <li key={line} className="flex items-start gap-2 text-sm">
                      <IconX className="mt-0.5 size-4 shrink-0 text-muted-foreground/50" />
                      <span className="text-muted-foreground/60">{line}</span>
                    </li>
                  ))}
                </ul>
              </div>

              {plan.notes.length > 0 && (
                <ul className="mt-5 space-y-1.5 border-t pt-4">
                  {plan.notes.map((note) => (
                    <li key={note} className="text-xs leading-relaxed text-muted-foreground">
                      {note}
                    </li>
                  ))}
                </ul>
              )}

              <div className="mt-6 flex-1" />

              <Button
                asChild
                variant={plan.featured ? "default" : "outline"}
                className="w-full"
              >
                {plan.selfServe ? (
                  <Link href={session ? "/" : "/signup"}>Get started</Link>
                ) : (
                  <a href={quotationMailto(plan.name)}>Request a quotation</a>
                )}
              </Button>

              {!plan.selfServe && (
                <p className="mt-2.5 text-center text-xs text-muted-foreground">
                  We reply with an invoice, then your licence key
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* Pilot programme — deliberately directly beneath the tiers. */}
      <PilotPanel pilot={pilot} signedIn={!!session} />

      {/* What every tier includes, said once rather than four times. */}
      <section className="mt-16 rounded-xl border bg-muted/20 p-8">
        <h2 className="text-xl font-semibold tracking-tight">
          Included at every tier, permanently — including Free
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          We do not sell a weaker guarantee about a laboratory&rsquo;s own data. Integrity
          protection is not the upsell; <em>demonstrating</em> it to an assessor is.
        </p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            "Tamper-evident SHA-256 audit hash chain",
            "Electronic signatures with re-authentication",
            "Full ELN, samples, protocols, SOPs, inventory",
            "Unlimited users and unlimited archived research",
            "Self-hosted — no data leaves your building",
            "No telemetry, and no phone-home licence check",
          ].map((item) => (
            <li key={item} className="flex items-start gap-2 text-sm">
              <IconCheck className="mt-0.5 size-4 shrink-0 text-emerald-500" />
              <span className="text-muted-foreground">{item}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* Capability reference */}
      <section className="mt-16">
        <h2 className="text-xl font-semibold tracking-tight">What the paid capabilities are</h2>
        <dl className="mt-6 grid gap-6 sm:grid-cols-2">
          {Object.entries(FEATURE_DESCRIPTIONS).map(([key, description]) => (
            <div key={key}>
              <dt className="text-sm font-semibold">{description.title}</dt>
              <dd className="mt-1 text-sm leading-relaxed text-muted-foreground">
                {description.blurb}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <section className="mt-16 border-t pt-10">
        <h2 className="text-xl font-semibold tracking-tight">How buying works</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          Every paid plan is sold by quotation and invoice. There is no card checkout, and that is
          deliberate rather than a gap — institutional laboratories buy by purchase order and bank
          transfer, and a licence you can only obtain through a card form is a licence a ministry
          laboratory cannot buy at all.
        </p>

        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              t: "You ask",
              d: "Write to us, or use the quotation button on any plan above. Tell us the laboratory, the country and how many sites.",
            },
            {
              t: "We quote",
              d: "A written quotation, priced per laboratory per year, with the terms attached. No obligation and no account needed.",
            },
            {
              t: "You pay",
              d: "We invoice; you pay by bank transfer or against a purchase order. Payment terms are 30 days unless we agree otherwise.",
            },
            {
              t: "We issue the key",
              d: "A signed licence key, emailed to you. Paste it at Settings → Billing and the capabilities unlock immediately.",
            },
          ].map((step, i) => (
            <li key={step.t} className="rounded-lg border bg-muted/20 p-5">
              <p className="font-mono text-xs text-muted-foreground">
                {String(i + 1).padStart(2, "0")}
              </p>
              <p className="mt-2 text-sm font-semibold">{step.t}</p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{step.d}</p>
            </li>
          ))}
        </ol>

        <div className="mt-8 rounded-lg border bg-muted/20 p-6">
          <p className="text-sm font-semibold">Talk to us</p>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Quotations, purchase orders, procurement paperwork and technical questions all go to the
            same place. If you already have an Archon deployment, include your organization
            identifier from Settings &rarr; Billing — licences are bound to it, and quoting it means
            your key can be issued the moment payment clears.
          </p>
          <p className="mt-4 text-sm">
            <LegalEmail fact={COMPANY.email.sales} />
            <span className="text-muted-foreground"> &middot; {COMPANY.name}</span>
          </p>
        </div>
      </section>
    </div>
  );
}

function Principle({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-muted/20 p-5">
      <p className="text-sm font-semibold">{title}</p>
      <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}

function PilotPanel({
  pilot,
  signedIn,
}: {
  pilot: PilotAvailability;
  signedIn: boolean;
}) {
  return (
    <section className="mt-8 overflow-hidden rounded-xl border-2 border-dashed">
      <div className="flex flex-col gap-6 p-8 md:flex-row md:items-center md:justify-between">
        <div className="max-w-2xl">
          <div className="flex items-center gap-2">
            <IconTicket className="size-5 text-primary" />
            <h2 className="text-lg font-semibold tracking-tight">Pilot programme</h2>
            <Badge
              variant="outline"
              className={cn(
                "text-[10px]",
                pilot.available
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"
                  : "border-muted-foreground/30 text-muted-foreground",
              )}
            >
              {pilot.available
                ? `${pilot.remaining} of ${pilot.total} places left`
                : "Full"}
            </Badge>
          </div>

          <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
            One code, {pilot.total} laboratories, {pilot.durationDays} days of everything —
            the full Accredited tier, free, with no card and no conversation. It is limited on
            purpose: {pilot.total} pilots is a cohort we can actually support and learn from.
            When the places are gone the code stops working.
          </p>

          {pilot.available ? (
            <div className="mt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Pilot code
              </p>
              <code className="mt-1.5 block select-all font-mono text-xl font-semibold tracking-wider">
                {pilot.code}
              </code>
              <p className="mt-2.5 text-xs text-muted-foreground">
                Create your laboratory, then redeem it at Settings &rarr; Billing. One pilot per
                laboratory. It expires on its own after {pilot.durationDays} days and drops back to
                Free — nothing is lost and nothing auto-renews.
              </p>
            </div>
          ) : (
            <p className="mt-5 text-sm text-muted-foreground">
              All {pilot.total} pilot places have been taken. Write to{" "}
              <LegalEmail fact={COMPANY.email.sales} /> — we can usually arrange an evaluation.
            </p>
          )}
        </div>

        {pilot.available && (
          <Button asChild size="lg" className="shrink-0">
            <Link href={signedIn ? "/" : "/signup"}>
              {signedIn ? "Redeem in your laboratory" : "Create a laboratory"}
            </Link>
          </Button>
        )}
      </div>
    </section>
  );
}
