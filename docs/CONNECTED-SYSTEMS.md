# Connected Systems

*Archon as the compliance layer over the laboratory, not over one application.*

---

## The problem this solves

An electronic lab notebook that logs its own activity beautifully has answered a
question nobody asked.

When an assessor arrives for an ISO/IEC 17025 or GLP inspection, they do not
audit an application. They audit a laboratory. They ask where the sample records
live, who can change them, whether those changes are attributable, and what
happens to the raw instrument files. The honest answer in almost every real
laboratory is: *in several different systems, run by different people, bought at
different times.*

The samples are in a LIMS. The clinical data is in REDCap. The raw instrument
output is on a network share or an object store. Identity is in an SSO server,
if you are lucky, and in a spreadsheet of shared passwords if you are not.

A compliance score derived from one of those systems is describing a corner of
the room and calling it the building. Worse, it is *reassuring* — it tells a
quality manager they are at 91% while the finding that will actually cost them
their accreditation is sitting in a system nobody pointed a tool at.

Archon's answer: hold read-only credentials to the other systems, interrogate
them on every compliance sweep, and let what they report move the same framework
requirements as everything measured internally.

---

## The inversion

Archon originally issued API keys so that other systems could call *in*. That is
the normal shape for an application that wants to be integrated.

It is the wrong shape for a compliance system. A compliance system needs to go
and look. So the primary direction is now outbound: **Archon stores credentials
for other systems and calls out to them.**

| | Old model | This model |
|---|---|---|
| Who holds the key | The other system holds Archon's key | Archon holds the other system's key |
| Who initiates | The other system | Archon, on every sweep |
| What it is for | Moving data in | Establishing how that system is run |
| Failure mode | Integration stops working | A finding appears |

Inbound API keys still exist — instruments and scripts need them, and the sensor
firmware depends on device tokens. But they are no longer the centre of the
story.

---

## How a connection works

### 1. Pick the system

Connecting is chosen from a catalogue rather than configured from scratch. A
quality manager knows their laboratory runs REDCap. They do not know REDCap's
audit-log endpoint, its parameter names, or which HTTP status means "your token
lacks export rights" — and they should not have to.

That knowledge lives in `src/lib/connectors/catalogue.ts`. A catalogue entry
declares what a system is, where its credential is found, and what can usefully
be asked of it.

### 2. Paste the credential

One field. The dialog tells you where in that product's interface to generate
it, and links to the vendor's own API documentation.

The credential is **encrypted with AES-256-GCM before it reaches Postgres**,
using the deployment's `ENCRYPTION_KEY`. A database dump without that key is
inert. It is never returned to a browser — the interface receives only a
description (`bearer`, `…a4f2`, encrypted) sufficient to tell two keys apart.

### 3. Verified before it is stored

The credential is tested against the system before the row is written. Storing a
key that has never worked produces a connector that fails silently on every
sweep and a quality manager who believes a system is being watched when it is
not — which is worse than not connecting it at all.

### 4. Interrogated on every sweep

From then on the compliance sweep reaches out to each connected system, runs its
declared checks, and records what it found.

---

## What gets checked

A check makes **one read-only request** and turns the answer into a verdict.

Checks are deliberately modest. They establish whether a system *has* an audit
log, not whether its contents are satisfactory. Whether accounts *can* be
enumerated and how many are privileged, not whether each one is appropriate. A
machine can establish the former honestly; the latter is an assessor's job, and
pretending otherwise is how compliance software starts lying to the people who
depend on it.

Five verdicts:

| Verdict | Meaning |
|---|---|
| `PASS` | The property was found. |
| `PARTIAL` | Present but incomplete — the capability exists but is unused or not enforced. |
| `FAIL` | Definitely absent. **The only verdict that moves a requirement.** |
| `UNKNOWN` | Archon could not see. Not a failure — the credential may lack rights, or the system may not expose it. |
| `ERROR` | The request did not complete. |

`UNKNOWN` being a first-class outcome matters. A system that does not expose its
password policy has not failed; Archon simply cannot see, and must say so rather
than assume in either direction.

---

## Capabilities: how a finding reaches a framework

A check reports against a **capability** — a compliance property any system
might have or lack, independent of vendor:

`audit_trail` · `access_control` · `authentication_strength` ·
`electronic_signature` · `data_retention` · `encryption` · `backup` ·
`reachability`

That indirection is the whole trick. It is what lets a finding in somebody
else's software touch a framework clause. Clause 21 CFR 11.10(e) does not care
whether the gap is in Archon or in the LIMS:

```
Keycloak: MFA disabled          →  authentication_strength FAIL
                                        ↓
                        11_5  System Access Controls        → downgraded
                        11_3  Electronic Signature Uniqueness → downgraded
```

The mapping lives in `CAPABILITY_REQUIREMENTS` in
`src/lib/compliance/estate.ts`. It is deliberately conservative — a capability
is mapped to a requirement only where a failure would genuinely put that clause
in doubt, not wherever the words happen to overlap. An over-eager mapping
produces a score that collapses the moment anything is connected, which teaches
people to disconnect systems rather than fix them.

`reachability` maps to nothing. A system being down says something about the
network, not about the laboratory's compliance.

---

## Downgrade only

**A finding can lower a requirement's state. It can never raise one.**

Two reasons, and both matter.

**A system describing itself is not evidence.** The API reporting "auditing is
enabled" was written by the vendor whose compliance is in question. It is
reasonable to believe a system that admits a gap. It is not reasonable to let a
system certify itself as sound.

**Connecting more systems must never make a laboratory look better.** If it
could, the incentive would be to connect whatever flatters the score, and the
number stops meaning anything.

So the transitions are:

| Before | After a `FAIL` bearing on it |
|---|---|
| `SATISFIED` | `PARTIAL` |
| `MANUAL` | `PARTIAL` — no longer undetermined; there is now evidence of a gap |
| `PARTIAL` | `PARTIAL` |
| `NOT_SATISFIED` | `NOT_SATISFIED` |

A connection can only ever cost you. Which is the correct incentive — and it
makes a high score across a wide estate worth something.

The evidence line names the system, so the requirement reads:

> This requirement is satisfied within Archon, but a connected system does not
> meet it:
>   • Bench LIMS: This project exposes no log. Data changes are not attributable.
>
> An assessment covers the laboratory, not one application, so this requirement
> is reported as partially satisfied.

That is what a quality manager needs. "Partially satisfied" on its own tells
them nothing; naming the system tells them exactly what to go and fix.

---

## Security

Archon holding the keys to every system in the laboratory is the most valuable
target in the deployment. It is treated accordingly.

**Compliance probing is read-only, always.** Every catalogue check is a `GET` or
a scoped `POST` that reads configuration. Nothing in the monitoring path can
change another system.

**Writing is separate, and off by default.** A connection can be granted write
access (`writeEnabled`) so it can move records — pull samples in from the LIMS,
push results back. That is a per-connection decision, never a global one, and
it is enforced at the single point where an endpoint executes, so revoking it
immediately disables endpoints that already exist. Every write is recorded in
the tamper-evident audit chain as `CONNECTOR_WRITE`, naming the system, the
endpoint, the method and whether it succeeded. Reads are not chained — they
change nothing, and one row per poll would bury the events that matter.

**Credentials encrypted at rest.** AES-256-GCM via `ENCRYPTION_KEY`. Never
returned to a browser; see `src/lib/connectors/credentials.ts`.

**One outbound chokepoint.** Every request goes through `connectorFetch` in
`src/lib/connectors/http.ts`. A guard that can be bypassed by writing `fetch`
somewhere else is not a guard, it is a convention. It enforces:

- SSRF checks **before the socket opens, and again on every redirect hop** — a
  permitted host can redirect to `169.254.169.254`, and a check that only
  inspects the first URL will follow it there
- Timeouts, so an instrument server that accepts a connection and never answers
  cannot hold a sweep open
- A 512 KB response cap
- Credential redaction in logs

**Private networks, per connector.** The SSRF guard rejects private address
space by default. That is right for webhooks and wrong here: the LIMS a
laboratory wants to connect is usually at `192.168.x.x` on the bench network —
for a self-hosted, air-gapped product the private address *is* the normal case.

So it is a per-connector flag, not a global one. An administrator enables it for
the one system that needs it, having said where that system lives, and every
other connector keeps the strict default. The cloud metadata endpoints stay
blocked even then: no laboratory instrument lives at `169.254.169.254`, and an
administrator ticking "this system is on our network" is not asking to hand out
the deployment's own cloud role.

---

## Where things live

| Path | What it does |
|---|---|
| `src/lib/connectors/catalogue.ts` | System definitions and their checks |
| `src/lib/connectors/credentials.ts` | Encrypt / decrypt / summarise stored credentials |
| `src/lib/connectors/http.ts` | The guarded outbound chokepoint |
| `src/lib/connectors/probe-runner.ts` | Executes a system's checks, persists results |
| `src/lib/compliance/estate.ts` | Capability → requirement mapping, downgrade logic |
| `src/lib/actions/connected-systems.ts` | Connect, verify, re-probe, rotate, disconnect |
| `app/(dashboard)/[orgSlug]/compliance/systems/` | The interface |

Results are stored in `connector_probe_result`, one row per system per check,
overwritten each sweep. The history of what *changed* lives in `compliance_scan`
alongside internal drift — so a system going quiet, or a LIMS admin turning off
auditing, shows up in the same feed as everything else.

---

## Adding a system to the catalogue

Add an entry to `CONNECTOR_CATALOGUE`. Nothing else changes — no schema
migration, no UI work, no new action.

```ts
{
  id: "your-system",
  name: "Your System",
  vendor: "Vendor",
  category: "lims",
  summary: "One line explaining what this is, for somebody who does not know.",
  baseUrlExample: "https://system.your-institution.edu",
  authKind: "bearer",
  credentialHint: "Where in that product's UI to generate the token.",
  typicallyOnPremise: true,
  verify: { path: "/api/whoami" },
  checks: [
    {
      key: "your_system_audit",
      title: "Audit log populated",
      capability: "audit_trail",
      description: "What this establishes, in the language of an audit.",
      path: "/api/audit",
      evaluate: (res) => presenceCheck(res, {
        present: (n) => `The audit log holds ${n} entries.`,
        empty: "Auditing is available but nothing has been recorded.",
        absent: "No audit log is exposed. Changes are not attributable.",
      }),
    },
  ],
}
```

Two rules when writing a check:

1. **Read-only.** No check may change the far system.
2. **Say what you found, not what you assume.** If the evidence does not support
   a conclusion, return `UNKNOWN`. A confident guess about compliance is worse
   than an admission of ignorance — it is the thing that gets a laboratory
   blindsided at inspection.

---

## Limitations, stated plainly

**Coverage is only as good as the API.** Some systems expose almost nothing
useful. Those will return `UNKNOWN` for most checks, and Archon will say so
rather than infer.

**A hand-configured connector has no checks.** Archon does not know what to ask
a system it was never taught about. It will confirm reachability and TLS,
nothing more.

**This is not a penetration test.** It reads configuration through a legitimate
credential. It will not find an unpatched server or a misconfigured firewall.

**Checks run sequentially per system.** Several of these run on hardware under a
bench, and firing a whole check suite at one simultaneously is a way to find
that out the hard way.
