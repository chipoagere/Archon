"use client";

import * as React from "react";
import Link from "next/link";
import {
  IconArrowRight,
  IconLock,
  IconShieldCheck,
  IconPlugConnected,
  IconEyeCheck,
  IconArrowNarrowDown,
} from "@tabler/icons-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";

/**
 * The concept page.
 *
 * Written for the person deciding whether to connect their LIMS, not for the
 * person who wrote the code. It has to answer three things in order: why this
 * exists, what it will do to my score, and what you are doing with my
 * credentials. A page that opens with an architecture diagram answers none of
 * them.
 */

function Step({
  n,
  title,
  children,
}: {
  n: number;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <div className="flex gap-4">
      <div className="shrink-0 h-7 w-7 rounded-full border border-border flex items-center justify-center text-xs font-semibold text-muted-foreground">
        {n}
      </div>
      <div className="space-y-1 pb-6">
        <h3 className="text-sm font-semibold">{title}</h3>
        <div className="text-sm text-muted-foreground leading-relaxed">{children}</div>
      </div>
    </div>
  );
}

export function ConnectedSystemsDocs({ orgSlug }: { orgSlug: string }) {
  return (
    <div className="p-6 h-full overflow-auto bg-muted/5 animate-fade-up">
      <div className="max-w-3xl mx-auto space-y-10 pb-16">
        {/* Header */}
        <div className="space-y-3">
          <Badge variant="outline" className="text-[10px]">
            Concept
          </Badge>
          <h1 className="text-3xl font-bold tracking-tight">
            Compliance across the whole laboratory
          </h1>
          <p className="text-base text-muted-foreground leading-relaxed">
            An assessor does not audit an application. They audit a laboratory — and your
            laboratory runs on more than one system. Connected systems let Archon check the
            others too.
          </p>
        </div>

        {/* The problem */}
        <section className="space-y-3">
          <h2 className="text-lg font-semibold">Why this exists</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            An electronic lab notebook that logs its own activity beautifully has answered a
            question nobody asked. When an inspector arrives, they want to know where the sample
            records live, who can change them, whether those changes are attributable, and what
            happens to the raw instrument files.
          </p>
          <p className="text-sm text-muted-foreground leading-relaxed">
            In almost every real laboratory the answer is: in several different systems, run by
            different people, bought at different times. The samples are in a LIMS. The clinical
            data is in REDCap. The raw output is on a network share. Identity is in an SSO
            server — if you are lucky.
          </p>
          <p className="text-sm leading-relaxed">
            A readiness score derived from one of those systems is describing a corner of the room
            and calling it the building. Worse, it is <em>reassuring</em> — it says 91% while the
            finding that will actually cost you your accreditation sits in a system nobody pointed
            a tool at.
          </p>
        </section>

        {/* How it works */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">How a connection works</h2>
          <div>
            <Step n={1} title="Pick the system from the catalogue">
              You know your laboratory runs REDCap. You should not also have to know REDCap&apos;s
              audit-log endpoint or its parameter names. That knowledge is built in.
            </Step>
            <Step n={2} title="Paste one credential">
              The dialog tells you where in that product to generate it. Prefer a read-only token —
              Archon never needs more.
            </Step>
            <Step n={3} title="It is verified before it is stored">
              A key that has never worked would produce a system that fails silently on every sweep,
              and leave you believing it was being watched when it was not.
            </Step>
            <Step n={4} title="It is checked on every sweep">
              From then on, each compliance sweep reaches out, reads that system&apos;s
              configuration, and records what it found.
            </Step>
          </div>
        </section>

        {/* The mechanism */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">How a finding reaches your frameworks</h2>
          <p className="text-sm text-muted-foreground leading-relaxed">
            A check reports against a <span className="text-foreground">capability</span> — a
            compliance property any system might have or lack, whoever made it. That is what lets a
            gap in somebody else&apos;s software touch a clause in yours.
          </p>

          <Card className="shadow-none border-border">
            <CardContent className="p-5">
              <div className="space-y-2 text-sm">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="outline" className="font-mono text-[10px]">
                    Keycloak
                  </Badge>
                  <span className="text-muted-foreground">multi-factor authentication is off</span>
                </div>
                <div className="pl-1">
                  <IconArrowNarrowDown className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge
                    variant="outline"
                    className="font-mono text-[10px] text-[var(--accent-red)] border-[var(--accent-red)]"
                  >
                    authentication_strength
                  </Badge>
                  <span className="text-muted-foreground">fails</span>
                </div>
                <div className="pl-1">
                  <IconArrowNarrowDown className="h-4 w-4 text-muted-foreground" />
                </div>
                <div className="space-y-1">
                  <p className="text-muted-foreground text-xs">
                    Both requirements that bear on it are reduced:
                  </p>
                  <p className="font-mono text-xs">
                    21 CFR 11.5 — System Access Controls
                  </p>
                  <p className="font-mono text-xs">
                    21 CFR 11.3 — Electronic Signature Uniqueness
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <p className="text-sm text-muted-foreground leading-relaxed">
            The mapping is deliberately conservative. A capability touches a requirement only where
            a failure would genuinely put that clause in doubt — not wherever the words overlap. An
            over-eager mapping produces a score that collapses the moment anything is connected,
            which teaches people to disconnect systems rather than fix them.
          </p>
        </section>

        {/* Downgrade only */}
        <section className="space-y-3">
          <div className="flex items-center gap-2">
            <IconArrowNarrowDown className="h-5 w-5 text-[var(--accent-amber)]" />
            <h2 className="text-lg font-semibold">Connecting a system can only cost you</h2>
          </div>
          <p className="text-sm leading-relaxed">
            A finding can lower a requirement. It can never raise one. Two reasons, and both
            matter.
          </p>
          <div className="space-y-3 pl-1">
            <div className="border-l-2 border-border pl-4">
              <p className="text-sm font-medium">A system describing itself is not evidence.</p>
              <p className="text-sm text-muted-foreground leading-relaxed mt-0.5">
                The API reporting &ldquo;auditing is enabled&rdquo; was written by the vendor whose
                compliance is in question. It is reasonable to believe a system that admits a gap.
                It is not reasonable to let one certify itself as sound.
              </p>
            </div>
            <div className="border-l-2 border-border pl-4">
              <p className="text-sm font-medium">
                Connecting more systems must never make you look better.
              </p>
              <p className="text-sm text-muted-foreground leading-relaxed mt-0.5">
                If it could, the incentive would be to connect whatever flatters the score — and the
                number would stop meaning anything.
              </p>
            </div>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Which is the correct incentive, and it makes a high score across a wide estate worth
            something.
          </p>
        </section>

        {/* What we do and don't claim */}
        <section className="space-y-4">
          <h2 className="text-lg font-semibold">What a check will and will not tell you</h2>
          <div className="grid sm:grid-cols-2 gap-3">
            <Card className="shadow-none border-border">
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <IconEyeCheck className="h-4 w-4 text-[var(--accent-green)]" />
                  <p className="text-sm font-medium">What it establishes</p>
                </div>
                <ul className="text-xs text-muted-foreground space-y-1.5">
                  <li>Whether a system keeps an audit log at all</li>
                  <li>Whether people have individual accounts</li>
                  <li>Whether a second factor is required</li>
                  <li>Whether traffic to it is encrypted</li>
                  <li>Whether it is reachable and the credential still works</li>
                </ul>
              </CardContent>
            </Card>
            <Card className="shadow-none border-border">
              <CardContent className="p-4 space-y-2">
                <div className="flex items-center gap-2">
                  <IconShieldCheck className="h-4 w-4 text-muted-foreground" />
                  <p className="text-sm font-medium">What it will not judge</p>
                </div>
                <ul className="text-xs text-muted-foreground space-y-1.5">
                  <li>Whether the log&apos;s contents are satisfactory</li>
                  <li>Whether each account is appropriate for its holder</li>
                  <li>Whether a server is patched or a firewall correct</li>
                  <li>Anything it cannot see — those return “not visible”</li>
                </ul>
              </CardContent>
            </Card>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            A machine can establish the first list honestly. The second is an assessor&apos;s job,
            and pretending otherwise is how compliance software starts lying to the people who
            depend on it. When Archon cannot see something it says so, rather than assuming in
            either direction.
          </p>
        </section>

        {/* Security */}
        <section className="space-y-4">
          <div className="flex items-center gap-2">
            <IconLock className="h-5 w-5 text-[var(--accent-blue)]" />
            <h2 className="text-lg font-semibold">What happens to your credentials</h2>
          </div>
          <p className="text-sm text-muted-foreground leading-relaxed">
            Archon holding keys to every system in your laboratory makes this the most valuable
            table in the deployment. It is treated that way.
          </p>
          <div className="space-y-2.5">
            {[
              {
                title: "Compliance checks are read-only, always",
                body: "Every check reads configuration. Nothing in the monitoring path can change another system.",
              },
              {
                title: "Writing is separate, and off by default",
                body: "A connection can be granted write access so it can move records both ways. That is a decision you make per connection, never globally, and every write is recorded in the tamper-evident audit chain naming the system, the endpoint and whether it succeeded.",
              },
              {
                title: "Encrypted before storage",
                body: "AES-256-GCM under your deployment's own key. A database dump without that key is inert. The credential is never sent back to a browser — the screen shows only its last four characters.",
              },
              {
                title: "One guarded way out",
                body: "Every outbound request passes a single checkpoint that resolves and validates the address before connecting, and re-checks on every redirect, so a permitted host cannot bounce Archon somewhere internal.",
              },
              {
                title: "Private networks, one system at a time",
                body: "Your LIMS is probably at a private address on the bench network — normal for a self-hosted laboratory. You grant that per system, not globally, and the grant is recorded where an assessor can see it.",
              },
            ].map((item) => (
              <div key={item.title} className="rounded-md border border-border p-3">
                <p className="text-sm font-medium">{item.title}</p>
                <p className="text-xs text-muted-foreground mt-1 leading-relaxed">{item.body}</p>
              </div>
            ))}
          </div>
        </section>

        {/* CTA */}
        <section className="border-t border-border pt-6 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <p className="text-sm font-medium">Ready to widen the picture?</p>
            <p className="text-xs text-muted-foreground mt-0.5">
              Connect the system that holds most of your data first — usually the LIMS.
            </p>
          </div>
          <Button asChild>
            <Link href={`/${orgSlug}/compliance/systems`}>
              <IconPlugConnected className="h-4 w-4 mr-1" />
              Connected systems
              <IconArrowRight className="h-4 w-4 ml-1" />
            </Link>
          </Button>
        </section>
      </div>
    </div>
  );
}
