import type { Metadata } from "next";
import Link from "next/link";
import { IconCheck, IconSparkles, IconTicket, IconX } from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/src/lib/utils";
import { PLANS } from "@/src/lib/licence/plans";
import {
  FEATURE_DESCRIPTIONS,
  GRACE_PERIOD_NOTICE,
  TIER_LABELS,
  TRIAL_DAYS,
} from "@/src/lib/licence/types";
import {
  getPilotAvailability,
  type PilotAvailability,
} from "@/src/lib/licence/pilot-availability";
import { getSession } from "@/src/lib/auth/get-session";
import { COMPANY } from "@/src/lib/legal/company";
import { LegalEmail } from "@/src/components/legal/legal-shell";
import { QuoteContactDialog } from "@/src/components/billing/quote-contact-dialog";

export const metadata: Metadata = {
  title: "Pricing",
  description:
    "Archon pricing. Every laboratory starts with a 30-day evaluation at the top tier. Unlimited users at every tier, and a lapsed licence leaves your records readable and exportable rather than locking you out.",
};

/** Pilot availability is a live count — this page must not be cached. */
export const dynamic = "force-dynamic";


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
          Archon is self-hosted and licensed per laboratory. Every laboratory starts with{" "}
          <strong className="font-semibold text-foreground">
            {TRIAL_DAYS} days of {TIER_LABELS.max}
          </strong>
          , free, with no card and nothing to cancel — then it is a paid product, because a
          laboratory&rsquo;s system of record is not a side project and we do not intend to run it
          like one.
        </p>
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          What a licence buys is the right to <em>record</em> work and to demonstrate it to an
          assessor. What it does not buy is access to your own records: those are on your server,
          and they stay readable, searchable and exportable whether or not you are paying us.
        </p>
        {/* The sentence that decides the tier. Stated before the cards, because
            a buyer who cannot tell which tier is theirs picks the cheapest. */}
        <p className="mt-4 text-lg leading-relaxed text-muted-foreground">
          Which tier is yours is not a question of size.{" "}
          <strong className="font-semibold text-foreground">Professional</strong> is for when your
          laboratory is assessed. <strong className="font-semibold text-foreground">Accredited</strong>{" "}
          is for when your software is assessed.{" "}
          <strong className="font-semibold text-foreground">Network</strong> is for when you are
          assessed on laboratories you do not operate.
        </p>
      </header>

      {/* The three commitments. Stated before the prices, because they are the
          part a procurement officer is actually deciding on. */}
      <div className="mt-10 grid gap-4 sm:grid-cols-3">
        <Principle title="Unlimited users at every tier">
          Seat caps drive shared logins, and shared logins destroy attribution — which is the whole
          point of an audit trail. We do not sell seats and we will not start.
        </Principle>
        <Principle title="A lapsed licence is read-only, never locked">
          It never locks a laboratory out of its own records. Recording new work pauses; every
          entry, signature and audit record stays readable, searchable and exportable,
          indefinitely, with no deletion and no time limit.
        </Principle>
        <Principle title="A published price is a real one">
          Where a number below is fixed, it is the price. Where it is a floor, it says so and names
          what makes it move. We do not publish a figure and then quote something else.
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
                {plan.priceKind === "floor" && (
                  <Badge variant="outline" className="text-[10px]">
                    Quotation
                  </Badge>
                )}
                {plan.priceKind === "fixed" && (
                  <Badge variant="outline" className="text-[10px]">
                    Fixed price
                  </Badge>
                )}
              </div>

              <div className="mt-4">
                <span className="text-3xl font-bold tracking-tight">{plan.price}</span>
                <span className="ml-2 text-xs text-muted-foreground">{plan.cadence}</span>
              </div>

              {/* A floor that does not say what moves it reads as a placeholder
                  for a number we are not admitting to. */}
              {plan.floorReason && (
                <p className="mt-2 text-xs leading-relaxed text-muted-foreground/80">
                  {plan.floorReason}
                </p>
              )}

              <p className="mt-3 text-sm font-medium leading-relaxed">{plan.buyer}</p>
              <p className="mt-2 min-h-[5rem] text-sm leading-relaxed text-muted-foreground">
                {plan.moment}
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

              {plan.priceKind === "free" ? (
                /* Not a plan and therefore not a button. An "upgrade" control
                   here would turn a guarantee into an upsell. */
                <p className="rounded-lg border border-dashed px-4 py-3 text-center text-xs leading-relaxed text-muted-foreground">
                  Nothing to buy and nothing to do. This is the state a laboratory is left in, not
                  a plan it chooses.
                </p>
              ) : plan.selfServe ? (
                <Button asChild variant={plan.featured ? "default" : "outline"} className="w-full">
                  <Link href={session ? "/" : "/signup"}>Get started</Link>
                </Button>
              ) : (
                <QuoteContactDialog
                  planName={plan.name}
                  salesEmail={COMPANY.email.sales.value ?? ""}
                >
                  <Button variant={plan.featured ? "default" : "outline"} className="w-full">
                    {/* A fixed price does not need quoting — asking for one
                        would imply the published number is negotiable. */}
                    {plan.priceKind === "fixed" ? "Request an invoice" : "Request a quotation"}
                  </Button>
                </QuoteContactDialog>
              )}

              {!plan.selfServe && plan.priceKind !== "free" && (
                <p className="mt-2.5 text-center text-xs text-muted-foreground">
                  {plan.priceKind === "fixed"
                    ? "We invoice at the price above, then send your licence key"
                    : "We reply with a quotation and an invoice, then your licence key"}
                </p>
              )}
            </div>
          );
        })}
      </div>

      {/* How a laboratory starts, stated before the pilot programme because it
          applies to everyone rather than to five laboratories. */}
      <section className="mt-8 overflow-hidden rounded-xl border-2 bg-muted/20">
        <div className="flex flex-col gap-6 p-8 md:flex-row md:items-center md:justify-between">
          <div className="max-w-2xl">
            <div className="flex items-center gap-2">
              <IconSparkles className="size-5 text-primary" />
              <h2 className="text-lg font-semibold tracking-tight">
                Every laboratory starts with {TRIAL_DAYS} days of {TIER_LABELS.max}
              </h2>
            </div>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Create a laboratory and the evaluation licence is already installed — no card, no
              code to enter, nothing to cancel, and the whole product including the validation
              pack. {TRIAL_DAYS} days rather than a fortnight because evaluating a system of
              record means getting a quality manager and a technician into it, and two weeks
              disappears into one procurement cycle.
            </p>
            <p className="mt-2.5 text-xs leading-relaxed text-muted-foreground">
              When it ends the laboratory becomes read-only: everything recorded during the
              evaluation stays yours, readable and exportable, and a licence picks up exactly where
              you left off. One evaluation per laboratory.
            </p>
          </div>

          <Button asChild size="lg" className="shrink-0">
            <Link href={session ? "/" : "/signup"}>
              {session ? "Open your laboratory" : "Start the evaluation"}
            </Link>
          </Button>
        </div>
      </section>

      {/* Pilot programme — deliberately directly beneath the tiers. */}
      <PilotPanel pilot={pilot} signedIn={!!session} />

      {/* What every tier includes, said once rather than four times. */}
      <section className="mt-16 rounded-xl border bg-muted/20 p-8">
        <h2 className="text-xl font-semibold tracking-tight">
          True on every licence, and after it lapses
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          We do not sell a weaker guarantee about a laboratory&rsquo;s own data, and we do not hold
          it to make you renew. Every record you write is hashed into the trail and signed on the
          same terms at every tier; if you stop paying, you stop writing, and you keep reading.
        </p>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          {GRACE_PERIOD_NOTICE}
        </p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[
            "Tamper-evident SHA-256 audit hash chain on every record",
            "Electronic signatures with re-authentication",
            "Unlimited users, and unlimited research active or archived",
            "Read, search and export your records with no licence, indefinitely",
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

      {/* What counts as one. Written to be quoted back at us, because it will
          be — an undefined "laboratory" is argued in every negotiation, and
          ambiguity always resolves in favour of whoever is paying. Both
          definitions key on a document the buyer cannot restate without
          contradicting their own accreditation body. */}
      <section className="mt-16">
        <h2 className="text-xl font-semibold tracking-tight">What counts as one laboratory</h2>
        <p className="mt-3 max-w-3xl text-sm leading-relaxed text-muted-foreground">
          These are the definitions in the order form, reproduced here rather than kept for the
          negotiation. If they do not fit how your organisation is arranged, tell us before you ask
          for a quotation and we will price what you actually have.
        </p>

        <dl className="mt-6 space-y-5">
          <div className="rounded-lg border bg-muted/20 p-6">
            <dt className="text-sm font-semibold">A laboratory</dt>
            <dd className="mt-2 max-w-4xl text-sm leading-relaxed text-muted-foreground">
              Each physical premises at which testing, calibration or examination activities are
              performed under your quality management system — counted one per address, and counted
              separately even where several share a single accreditation certificate, quality
              manual, legal entity or Archon installation. Where a body is not yet accredited, the
              same count applies as it would on accreditation.
            </dd>
          </div>

          <div className="rounded-lg border bg-muted/20 p-6">
            <dt className="text-sm font-semibold">A site, under a Network licence</dt>
            <dd className="mt-2 max-w-4xl text-sm leading-relaxed text-muted-foreground">
              One laboratory, as defined above, enrolled in the network licence. The enrolled count
              is fixed at each anniversary; sites added mid-term are billed pro rata from the month
              they are enrolled, and the enrolled count does not fall during a term.
            </dd>
          </div>
        </dl>
      </section>

      {/* Why some numbers above are firm and others are floors. Saying this
          plainly is cheaper than being asked it forty times. */}
      <section className="mt-16">
        <h2 className="text-xl font-semibold tracking-tight">
          What we publish, and what we quote
        </h2>
        <div className="mt-4 max-w-3xl space-y-4 text-sm leading-relaxed text-muted-foreground">
          <p>
            Professional is a fixed published price. It is what you will be invoiced, it is the same
            for every laboratory, and there is nothing to negotiate — which is the point of
            publishing it.
          </p>
          <p>
            Accredited and Network publish a floor instead. Both include work scoped to your
            deployment — validation documentation written against your instruments, or a network
            priced against your site register — so a single figure would be a guess. The floor is
            real: it is the least you would pay, and the reason it can move is printed on the card
            rather than discovered in the meeting.
          </p>
          <p>
            What we deliberately do not publish is a per-site rate. A rate on a web page is a
            number a large buyer multiplies before the first conversation, and it prices a
            forty-site ministry the same way it prices a five-site group — which is how a network
            quotation ends up bearing no relation to the network. Networks are quoted from the site
            register, and the schedule the quotation was computed from is attached to it.
          </p>
        </div>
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
          Paid plans are invoiced. There is no card checkout, and that is deliberate rather than a
          gap — institutional laboratories buy by purchase order and bank transfer, and a licence
          you can only obtain through a card form is a licence a ministry laboratory cannot buy at
          all. A three-year term is available on Professional and Accredited at 2.7&times; the
          annual price, which is there because grants are awarded in three-year cycles and a line
          item is easier to defend once than three times.
        </p>

        <ol className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {[
            {
              t: "You ask",
              d: "Write to us, or use the button on any plan above. Tell us the laboratory, the country and how many sites.",
            },
            {
              t: "We price it",
              d: "Professional is invoiced at the published price. Accredited and Network come back as a written quotation with the schedule it was computed from attached.",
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
            {pilot.total} laboratories, {pilot.durationDays} days of everything — the full
            Accredited tier, free. Twice the standard evaluation, for laboratories working towards
            a dated assessment. It is limited on purpose: {pilot.total} pilots is a cohort we can
            actually support and learn from.
          </p>

          {pilot.available ? (
            <div className="mt-5">
              <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                By invitation
              </p>
              <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
                Places are given out directly rather than published. Write to{" "}
                <LegalEmail fact={COMPANY.email.sales} /> with your laboratory, what you want to
                evaluate and roughly when, and we will send you a pilot code.
              </p>
              <p className="mt-2.5 text-xs text-muted-foreground">
                You redeem it at Settings &rarr; Billing, one pilot per laboratory. It expires on
                its own after {pilot.durationDays} days and leaves the laboratory read-only &mdash;
                nothing is lost, nothing is deleted, and nothing auto-renews.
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
