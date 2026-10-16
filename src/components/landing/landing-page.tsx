import Link from "next/link";
import {
  IconAlertTriangle,
  IconArrowRight,
  IconCertificate,
  IconCheck,
  IconClipboardCheck,
  IconDatabase,
  IconFileText,
  IconFlask,
  IconHistory,
  IconLock,
  IconMicroscope,
  IconNotebook,
  IconPackages,
  IconPlug,
  IconServer2,
  IconShieldLock,
  IconTemperature,
  IconTestPipe,
  IconTicket,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { AuditChainDemo } from "./audit-chain-demo";
import { LandingHeader } from "./site-header";
import { LandingFooter } from "./site-footer";
import { COMPANY } from "@/src/lib/legal/company";
import { PLANS } from "@/src/lib/licence/plans";
import { GRACE_PERIOD_DAYS, TRIAL_DAYS } from "@/src/lib/licence/types";
import type { PilotAvailability } from "@/src/lib/licence/pilot-availability";

/**
 * The landing page.
 *
 * Everything asserted here is verifiable somewhere else in the repository —
 * prices come from `plans.ts`, the grace period from `types.ts`, legal links
 * from `company.ts`, and the hash chain in the hero computes itself. There are
 * no customer names, no logo wall, no testimonials and no adoption figures,
 * because Quorin has none yet and a laboratory buying a data-integrity product
 * is precisely the customer who will check.
 *
 * The whole app is forced to the light appearance (see `forcedTheme` on
 * `ThemeProvider` in `app/layout.tsx`), so this page needs no theme class of
 * its own.
 */
export function LandingPage({ pilot }: { pilot: PilotAvailability }) {
  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <LandingHeader />
      <main className="flex-1">
        <Hero pilot={pilot} />
        <Premise />
        <Cost />
        <Integrity />
        <Modules />
        <Accreditation />
        <Sovereignty />
        <Commercials pilot={pilot} />
        <Close />
      </main>
      <LandingFooter />
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Hero                                                                       */
/* -------------------------------------------------------------------------- */

function Hero({ pilot }: { pilot: PilotAvailability }) {
  return (
    <section className="border-b">
      {/* Columns align at the top rather than centring: the chain panel is much
          taller than the copy, and centring the copy against it opens a gap
          above the headline that reads as a mistake. */}
      <div className="mx-auto grid w-full max-w-6xl gap-14 px-6 py-16 lg:grid-cols-[1.05fr_1fr] lg:items-start lg:gap-16 lg:py-24">
        <div>
          <Eyebrow>
            {COMPANY.name} &middot; {COMPANY.product}
          </Eyebrow>

          <h1 className="mt-5 text-4xl font-semibold leading-[1.05] tracking-tight text-balance sm:text-5xl lg:text-6xl">
            Records an assessor can verify, with the chain to prove it.
          </h1>

          <p className="mt-6 max-w-xl text-lg leading-relaxed text-muted-foreground">
            Archon is a dedicated electronic lab notebook and accreditation system for
            laboratories that cannot put their data on a shared, public platform. Every entry,
            signature and change is sealed into a per-laboratory SHA-256 hash chain — so integrity
            is something you can demonstrate on demand, not something you ask to be believed.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button asChild size="lg">
              <Link href="/signup">
                Create a laboratory
                <IconArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
            <Button asChild size="lg" variant="outline">
              <Link href="/pricing">See pricing</Link>
            </Button>
          </div>

          <p className="mt-5 max-w-xl text-sm leading-relaxed text-muted-foreground">
            Every laboratory starts with {TRIAL_DAYS} days of the full product — unlimited users,
            on a dedicated instance, no card. After that it is licensed per laboratory, and your
            records stay readable and exportable whether or not you renew.
            {pilot.available
              ? ` ${pilot.remaining} of ${pilot.total} pilot places are also still open.`
              : ""}
          </p>
        </div>

        <div className="lg:pl-4">
          <AuditChainDemo />
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Why this exists                                                            */
/* -------------------------------------------------------------------------- */

function Premise() {
  const points = [
    {
      icon: IconServer2,
      title: "The data cannot leave the building",
      body: "Ministry policy, ethics approval and grant conditions routinely prohibit moving laboratory data offshore. That rules out the generic hosted notebooks before a single feature is compared. Archon runs on a dedicated, per-laboratory instance, and there is nothing to negotiate about where records live.",
    },
    {
      icon: IconCertificate,
      title: "Accreditation is not a notebook feature",
      body: "For a testing laboratory, ISO/IEC 17025 is a licence to operate. An assessor does not ask to see your notes — they ask who did the work, under which method, when, and for proof that the record has not changed since. That is a different job from storing text.",
    },
    {
      icon: IconFileText,
      title: "A notebook on its own stops at the notes",
      body: "Generic notebooks will hold your entries, and some do it well. What they will not do is score you against a standard from your live data, keep a competency matrix current, or produce a dated evidence pack on the morning of an assessment. That is the work Archon is paid for.",
    },
  ];

  return (
    <section className="border-b bg-muted/20">
      <div className="mx-auto w-full max-w-6xl px-6 py-16 lg:py-20">
        <Eyebrow>Why Archon exists</Eyebrow>
        <h2 className="mt-4 max-w-3xl text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          Written for the laboratories the cloud vendors are not allowed to serve
        </h2>

        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {points.map((point) => (
            <div key={point.title} className="rounded-xl border bg-card p-6">
              <point.icon className="size-5 text-primary" aria-hidden />
              <p className="mt-4 font-semibold">{point.title}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{point.body}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Cost of non-compliance                                                    */
/* -------------------------------------------------------------------------- */

function Cost() {
  return (
    <section className="border-b">
      <div className="mx-auto w-full max-w-6xl px-6 py-16 lg:py-20">
        <div className="max-w-3xl">
          <Eyebrow>What non-compliance costs</Eyebrow>
          <h2 className="mt-4 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            This is not a hypothetical. It is what laboratories are already losing.
          </h2>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">
            A failed audit rarely ends with a corrective action plan and an apology. It ends with a
            recall, a suspended accreditation, or a regulator who stops taking the laboratory&rsquo;s
            word for anything — and the record that would prove otherwise is exactly what was
            missing.
          </p>
        </div>

        <div className="mt-8 max-w-3xl rounded-lg border-l-2 border-l-primary bg-muted/40 py-4 pl-5 pr-4">
          <p className="text-sm leading-relaxed">
            The U.S. Department of Justice fined one generic drug manufacturer{" "}
            <strong className="font-semibold">$500 million</strong> after investigators found its
            laboratories had fabricated the stability and quality data behind FDA approval of its
            drugs — the same class of failure a tamper-evident audit chain exists to rule out.
          </p>
          <p className="mt-2 text-xs text-muted-foreground">
            U.S. Department of Justice, Office of Public Affairs, May 13, 2013 — Ranbaxy USA Inc.
            guilty plea and $500 million settlement for cGMP violations and false statements to the
            FDA.
          </p>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Integrity                                                                  */
/* -------------------------------------------------------------------------- */

function Integrity() {
  const guarantees = [
    {
      title: "Every mutation is logged, or it does not happen",
      body: "Creating, changing and deleting anything writes an audit entry through a single append path. There is no second route into the log, and no action that quietly skips it.",
    },
    {
      title: "Appends are serialized per laboratory",
      body: "A Postgres advisory lock orders concurrent writers, so two people saving at the same moment cannot fork the chain or leave a gap in the index.",
    },
    {
      title: "Signing a notebook entry closes it",
      body: "Finalization captures an electronic signature with password re-authentication, and records the signer, the meaning of the signature and a digest binding it to the exact content signed. A finalized entry has no edit path — correction is a new, linked record.",
    },
    {
      title: "Export the chain head, verify against it later",
      body: "Publishing the current head lets you prove at any future date that history has not been rewritten behind you — including by whoever administers the database.",
    },
  ];

  return (
    <section id="integrity" className="scroll-mt-20 border-b">
      <div className="mx-auto w-full max-w-6xl px-6 py-16 lg:py-20">
        <div className="grid gap-12 lg:grid-cols-[0.9fr_1.1fr]">
          <div>
            <Eyebrow>Integrity</Eyebrow>
            <h2 className="mt-4 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
              The audit trail is the product. Everything else is built on it.
            </h2>
            <p className="mt-5 text-base leading-relaxed text-muted-foreground">
              Most systems treat the audit log as a report. In Archon it is a data structure: each
              entry is hashed together with the hash of the one before it, so the log defends its
              own history rather than describing it.
            </p>
            <p className="mt-4 text-base leading-relaxed text-muted-foreground">
              This satisfies what 21 CFR Part 11 §11.10(e) asks of an audit trail — secure,
              computer-generated, time-stamped, and unable to obscure previously recorded
              information — and supports the records requirements in ISO/IEC 17025 §7.5 and §8.4.
            </p>

            <div className="mt-6 rounded-lg border-l-2 border-l-primary bg-muted/40 py-4 pl-5 pr-4">
              <p className="text-sm leading-relaxed">
                Hashing and electronic signatures are <strong className="font-semibold">not</strong>{" "}
                licensed capabilities. Every record is hashed into the chain and signed on the same
                terms at every tier, and an audit trail with gaps in it where a licence lapsed would
                be worth less than none. What a licence pays for is the ability to go on recording,
                and to demonstrate integrity to an assessor — not to have it.
              </p>
            </div>
          </div>

          <dl className="grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2">
            {guarantees.map((item) => (
              <div key={item.title} className="bg-card p-6">
                <dt className="font-semibold">{item.title}</dt>
                <dd className="mt-2 text-sm leading-relaxed text-muted-foreground">{item.body}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Modules                                                                    */
/* -------------------------------------------------------------------------- */

const INCLUDED_MODULES = [
  {
    icon: IconNotebook,
    name: "Electronic lab notebook",
    body: "Rich-text entries in folders, with versioned drafts and irreversible signed finalization.",
  },
  {
    icon: IconTestPipe,
    name: "Samples",
    body: "Registration, custody and status through the life of a specimen, linked to the work done on it.",
  },
  {
    icon: IconClipboardCheck,
    name: "Protocols",
    body: "Reusable method templates, and a record of each execution against the template it came from.",
  },
  {
    icon: IconFileText,
    name: "Controlled SOPs",
    body: "Standard operating procedures with review dates, so the version in use is the approved one.",
  },
  {
    icon: IconPackages,
    name: "Inventory",
    body: "Reagents and consumables with quantities and locations, referenced from the work that consumed them.",
  },
  {
    icon: IconMicroscope,
    name: "Projects and research",
    body: "Studies and datasets grouped so a body of work can be reviewed, archived and found again.",
  },
  {
    icon: IconHistory,
    name: "Audit trail",
    body: "The full hash-chained log, readable and exportable by anyone with the right to see it.",
  },
  {
    icon: IconShieldLock,
    name: "Roles and access control",
    body: "Owner, administrator and member per laboratory, enforced on every read of every record.",
  },
] as const;

const LICENSED_MODULES = [
  {
    icon: IconCertificate,
    name: "Compliance frameworks",
    body: "Adopt ISO/IEC 17025, 21 CFR Part 11, GLP, ALCOA+ and more, and work their requirements in one place.",
  },
  {
    icon: IconDatabase,
    name: "Accreditation readiness",
    body: "A continuous clause-by-clause score derived from live data rather than from a questionnaire.",
  },
  {
    icon: IconFlask,
    name: "Quality management",
    body: "Nonconformity and CAPA with enforced effectiveness review, competency matrix, calibration scheduling.",
  },
  {
    icon: IconTemperature,
    name: "Environmental monitoring",
    body: "Live temperature and humidity from storage and instruments, with excursion alerts and a continuous record.",
  },
  {
    icon: IconLock,
    name: "Verification and evidence packs",
    body: "Re-verify the whole chain on demand, export the head, and generate a dated assessor evidence document.",
  },
  {
    icon: IconPlug,
    name: "API and webhooks",
    body: "Versioned REST API with scoped keys and HMAC-signed outbound webhooks, for instruments and downstream systems.",
  },
] as const;

function Modules() {
  return (
    <section className="border-b bg-muted/20">
      <div className="mx-auto w-full max-w-6xl px-6 py-16 lg:py-20">
        <Eyebrow>What you run</Eyebrow>
        <h2 className="mt-4 max-w-3xl text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
          One system for the daily record and the evidence built on top of it
        </h2>

        <div className="mt-10">
          <ModuleGroup
            label="The daily record — every licence, and your evaluation"
            modules={INCLUDED_MODULES}
          />
          <ModuleGroup
            label="The evidence built on top of it — Professional and above"
            modules={LICENSED_MODULES}
            className="mt-12"
          />
        </div>
      </div>
    </section>
  );
}

function ModuleGroup({
  label,
  modules,
  className,
}: {
  label: string;
  modules: readonly { icon: React.ElementType; name: string; body: string }[];
  className?: string;
}) {
  return (
    <div className={className}>
      <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </p>
      <dl className="mt-5 grid gap-x-8 gap-y-6 sm:grid-cols-2 lg:grid-cols-4">
        {modules.map((module) => (
          <div key={module.name}>
            <module.icon className="size-5 text-muted-foreground" aria-hidden />
            <dt className="mt-3 text-sm font-semibold">{module.name}</dt>
            <dd className="mt-1.5 text-sm leading-relaxed text-muted-foreground">{module.body}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/* -------------------------------------------------------------------------- */
/* Accreditation                                                              */
/* -------------------------------------------------------------------------- */

const FRAMEWORKS = [
  "ISO/IEC 17025",
  "FDA 21 CFR Part 11",
  "WHO Good Laboratory Practice",
  "OECD Good Laboratory Practice",
  "ALCOA+ Data Integrity",
  "ICH Q10 Pharmaceutical Quality System",
  "GCP – ICH E6(R2)",
  "FAIR Data Principles",
] as const;

function Accreditation() {
  return (
    <section id="accreditation" className="scroll-mt-20 border-b">
      <div className="mx-auto w-full max-w-6xl px-6 py-16 lg:py-20">
        <div className="max-w-3xl">
          <Eyebrow>Accreditation</Eyebrow>
          <h2 className="mt-4 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            A readiness score that is measured, not self-reported
          </h2>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">
            Readiness is derived by probing your live data. A clause about equipment calibration is
            satisfied by calibration records that exist and are current, not by someone ticking a
            box to say they are.
          </p>
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          <Panel title="Requirements that can be measured, are">
            Probes read the same records the laboratory works in every day. When a competency
            certificate lapses or a calibration falls due, the score moves on its own — nobody has
            to remember to update a spreadsheet.
          </Panel>

          <Panel title="Requirements that cannot be, are excluded until attested">
            A clause needing human judgement stays out of the denominator until somebody attests to
            it. It is the difference between a percentage that means something and one that only
            measures how optimistic the last person to open the checklist was.
          </Panel>

          <Panel title="Evidence packs, generated on the day">
            One dated, hash-sealed document covering integrity, competency, calibration, controlled
            documents and nonconformities. It is self-contained HTML with no external assets, so it
            opens on an air-gapped machine and reads the same in five years.
          </Panel>
        </div>

        <div className="mt-10 rounded-xl border bg-muted/20 p-8">
          <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
            Frameworks included
          </p>
          <ul className="mt-5 grid gap-x-8 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-4">
            {FRAMEWORKS.map((framework) => (
              <li key={framework} className="flex items-start gap-2 text-sm">
                <IconCheck className="mt-0.5 size-4 shrink-0 text-emerald-600" aria-hidden />
                <span className="text-muted-foreground">{framework}</span>
              </li>
            ))}
          </ul>
          <p className="mt-6 max-w-3xl text-sm leading-relaxed text-muted-foreground">
            Archon helps you demonstrate compliance with these standards. It does not confer
            accreditation, and no software can — the decision belongs to your accreditation body.
          </p>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Sovereignty                                                                */
/* -------------------------------------------------------------------------- */

function Sovereignty() {
  const commitments = [
    {
      title: "No telemetry, and no phone-home licence check",
      body: "Licences are signed tokens verified offline against a public key bundled with the software. An air-gapped deployment works normally, and nothing about your usage is reported to us — there is no channel by which it could be.",
    },
    {
      title: "No remote kill switch. Not now, not later",
      body: "There is no mechanism by which Quorin can disable your deployment, and the terms of service commit us to that. Enforcement, where it exists, revokes paid capabilities. It never takes away the software.",
    },
    {
      title: `An expired licence goes read-only, after ${GRACE_PERIOD_DAYS} days of grace`,
      body: "Institutional renewals move at the speed of a finance office. Recording new work pauses; every entry, signature and audit record stays readable, searchable and exportable, indefinitely, with no deletion and no time limit. A laboratory is never locked out of its own records, and never has to pay us to read them.",
    },
    {
      title: "Unlimited users at every tier, and while reading",
      body: "Seat caps push laboratories into shared logins, shared logins destroy attribution, and attribution is the entire point of an audit trail. There is no seat field in the pricing model, deliberately.",
    },
    {
      title: "We are normally neither controller nor processor of your data",
      body: "On a standard dedicated deployment we hold no copy of your laboratory records. A data processing agreement exists anyway, because an assessor will want one on file.",
    },
    {
      title: "The AI assistant is off by default, and says so where it counts",
      body: "If you switch it to a cloud provider, that choice is surfaced as a failed control on your own accreditation dashboard. A sovereignty claim that can be quietly broken from a settings page is not a sovereignty claim.",
    },
  ];

  return (
    <section id="sovereignty" className="scroll-mt-20 border-b bg-muted/20">
      <div className="mx-auto w-full max-w-6xl px-6 py-16 lg:py-20">
        <div className="max-w-3xl">
          <Eyebrow>Data control</Eyebrow>
          <h2 className="mt-4 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            Commitments we have written into the product, not just the brochure
          </h2>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">
            Each of these is enforced in code or committed to in the terms of service, and each is
            checkable. That matters more than usual here: a laboratory buying a data-integrity
            system is exactly the customer who will check.
          </p>
        </div>

        <div className="mt-10 grid gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-2 lg:grid-cols-3">
          {commitments.map((commitment) => (
            <div key={commitment.title} className="bg-card p-6">
              <IconCheck className="size-4 text-emerald-600" aria-hidden />
              <p className="mt-3 font-semibold">{commitment.title}</p>
              <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
                {commitment.body}
              </p>
            </div>
          ))}
        </div>

        <p className="mt-6 text-sm text-muted-foreground">
          Read the{" "}
          <Link href="/legal/security" className="underline underline-offset-4 hover:text-foreground">
            security statement
          </Link>{" "}
          and the{" "}
          <Link href="/legal/dpa" className="underline underline-offset-4 hover:text-foreground">
            data processing agreement
          </Link>
          .
        </p>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Commercials                                                                */
/* -------------------------------------------------------------------------- */

function Commercials({ pilot }: { pilot: PilotAvailability }) {
  const sales = COMPANY.email.sales.value;

  return (
    <section className="border-b">
      <div className="mx-auto w-full max-w-6xl px-6 py-16 lg:py-20">
        <div className="max-w-3xl">
          <Eyebrow>Pricing</Eyebrow>
          <h2 className="mt-4 text-2xl font-semibold tracking-tight text-balance sm:text-3xl">
            Priced per laboratory, per year. Never per person.
          </h2>
          <p className="mt-5 text-base leading-relaxed text-muted-foreground">
            {TRIAL_DAYS} days of everything, then a licence. What it buys is the right to record
            work, to prove your records are intact, and to walk an assessor through it. Which tier
            you are in is not a question of size — it is a question of who is being assessed.
          </p>
        </div>

        <div className="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-4">
          {PLANS.map((plan) => (
            <div key={plan.id} className="flex flex-col rounded-xl border p-6">
              <p className="text-sm font-semibold">{plan.name}</p>
              <p className="mt-3">
                <span className="text-2xl font-semibold tracking-tight">{plan.price}</span>
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{plan.cadence}</p>
              <p className="mt-4 text-sm leading-relaxed text-muted-foreground">{plan.buyer}</p>
            </div>
          ))}
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-3">
          <Button asChild variant="outline">
            <Link href="/pricing">
              Full pricing and what each capability does
              <IconArrowRight className="size-4" aria-hidden />
            </Link>
          </Button>
        </div>

        {pilot.available && (
          <div className="mt-10 rounded-xl border-2 border-dashed p-8">
            <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
              <div className="max-w-2xl">
                <div className="flex items-center gap-2">
                  <IconTicket className="size-5 text-primary" aria-hidden />
                  <p className="font-semibold">Pilot programme</p>
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-xs font-medium text-emerald-700">
                    {pilot.remaining} of {pilot.total} places left
                  </span>
                </div>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  {pilot.total} laboratories, {pilot.durationDays} days of the full Accredited
                  tier — no card and nothing to cancel. It expires on its own and drops back to
                  read-only; nothing is lost, nothing is deleted and nothing auto-renews.
                </p>
                <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                  Places are given out directly rather than published. Ask us for one{" "}
                  {sales ? (
                    <>
                      at <span className="font-medium text-foreground">{sales}</span>
                    </>
                  ) : (
                    "and we will send you a code"
                  )}
                  , then redeem it under Settings &rarr; Billing.
                </p>
              </div>

              <Button asChild size="lg" className="shrink-0">
                <Link href="/signup">Create a laboratory</Link>
              </Button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Close                                                                      */
/* -------------------------------------------------------------------------- */

function Close() {
  const sales = COMPANY.email.sales.value;

  return (
    <section className="bg-muted/20">
      <div className="mx-auto w-full max-w-6xl px-6 py-16 lg:py-20">
        <div className="grid gap-5 md:grid-cols-2">
          <div className="rounded-xl border bg-card p-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              Try it now
            </p>
            <p className="mt-4 text-xl font-semibold tracking-tight">
              Start the {TRIAL_DAYS}-day evaluation
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              The complete product — ELN, samples, the audit chain, signatures, the compliance
              tooling and the validation pack — on a dedicated instance, with unlimited users.
              No card, nothing to cancel, and whatever you record during it stays yours to read and
              export afterwards.
            </p>
            <Button asChild className="mt-6">
              <Link href="/signup">
                Create a laboratory
                <IconArrowRight className="size-4" aria-hidden />
              </Link>
            </Button>
          </div>

          <div className="rounded-xl border bg-card p-8">
            <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-muted-foreground">
              Buy through procurement
            </p>
            <p className="mt-4 text-xl font-semibold tracking-tight">
              Ask for a written quotation
            </p>
            <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
              Tell us the laboratory, the country and how many sites. We reply with a quotation and
              the terms attached, invoice on acceptance, and issue your signed licence key when
              payment clears. No account needed to ask.
            </p>
            {sales ? (
              <Button asChild variant="outline" className="mt-6">
                <a href={`mailto:${sales}`}>{sales}</a>
              </Button>
            ) : (
              <Button asChild variant="outline" className="mt-6">
                <Link href="/pricing">See how buying works</Link>
              </Button>
            )}
          </div>
        </div>

        <div className="mt-8 flex items-start gap-3 rounded-lg border bg-card p-5">
          <IconAlertTriangle className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
          <p className="text-sm leading-relaxed text-muted-foreground">
            {COMPANY.name} is an early-stage company and Archon is a young product. We would rather
            you knew that from the landing page than discovered it after a purchase order — which is
            what the {TRIAL_DAYS}-day evaluation, the pilot programme and the never-lock-you-out
            policy are all for.
          </p>
        </div>
      </div>
    </section>
  );
}

/* -------------------------------------------------------------------------- */
/* Shared                                                                     */
/* -------------------------------------------------------------------------- */

function Eyebrow({ children }: { children: React.ReactNode }) {
  return (
    <p className="font-mono text-[11px] uppercase tracking-[0.18em] text-muted-foreground">
      {children}
    </p>
  );
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-6">
      <p className="font-semibold">{title}</p>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</p>
    </div>
  );
}
