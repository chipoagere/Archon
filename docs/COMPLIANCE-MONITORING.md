# Compliance Monitoring

*How Archon decides what to measure, how it measures it, and how often.*

---

## 1. You choose what applies

Nothing is assessed until it is adopted.

Earlier every built-in framework was inserted into every organisation, so a
water-testing laboratory seeking ISO/IEC 17025 was also scored against Good
Clinical Practice and FAIR data principles — standards it has no obligation to
and no intention of meeting. That made the overall score meaningless: it
averaged real obligations together with irrelevant ones, and the fastest way to
raise it was to satisfy a standard nobody had asked for.

So adoption is an explicit act, made in **Compliance → Library**, and a recorded
one. Each adoption carries who decided, when, and optionally why:

> *Adopted by Naledi Chirwa on 8 August 2026 — "Required for our ISO/IEC 17025
> accreditation with SANAS."*

Which standards a laboratory holds itself to is exactly the scope question an
assessor opens with. Now it has an answer with a name and a date on it.

Dropping a standard removes its recorded assessments with it — an evidence pack
must not assert a position on a standard the laboratory has stepped away from.
Each sweep also reconciles, so state that predates adoption heals itself.

Available: FDA 21 CFR Part 11 · WHO GLP · OECD GLP · ISO/IEC 17025 · ALCOA+ ·
ICH Q10 · GCP (ICH E6) · FAIR data · ISO 9001 · ISO 15189 · ISO 13485 · GMP
(EU / 21 CFR 211) · ISO 14971 · CLIA (42 CFR 493) · Laboratory Biosafety ·
COSHH / OSHA chemical hygiene · GDPR · HIPAA Security Rule — plus any custom
framework you define.

---

## 2. Everything is measured, nothing is guessed

Every requirement state comes from exactly one of three sources, and each can be
pointed at when someone asks where a number came from.

| Source | Example |
|---|---|
| **Measured in Archon** | The audit chain verifies across 51 entries from 4 users. This instrument is 12 days overdue for calibration. |
| **Measured in the estate** | The connected LIMS exposes no audit log. Keycloak has MFA switched off. |
| **Attested by a human** | Impartiality policy documented and reviewed — recorded under a named person. |

### What was removed, and why

An earlier version sent the requirements it could not compute to a language
model for a verdict. That is gone.

A model asked whether a laboratory's impartiality policy is adequate produces a
confident, plausible, unfounded answer. An unfounded answer that *looks* like
evidence is worse than an honest gap, because a gap gets fixed and a plausible
answer gets believed — right up until an assessor pulls on it.

A requirement Archon cannot measure now stays `MANUAL` and waits for a person.
`MANUAL` requirements are excluded from the score denominator, so waiting costs
the laboratory nothing except an honest number.

### The four states

| State | Meaning |
|---|---|
| `SATISFIED` | Evidence found. No action needed. |
| `PARTIAL` | Evidence exists but is incomplete, or a connected system falls short. |
| `NOT_SATISFIED` | No evidence found. A finding waiting to happen. |
| `MANUAL` | Cannot be determined from data. Excluded from the score until attested. |

---

## 3. How often it runs

**The application sweeps itself. There is nothing to configure.**

An in-process scheduler starts with the server and sweeps every 30 minutes. The
first sweep is 60 seconds after boot — not immediately, because a container in a
restart loop would otherwise sweep on every boot, and the first minute after
start is the busiest.

### Why in-process rather than a cron line in a deployment guide

The honest reason: a control that depends on an operator reading the
documentation is a control that is missing in most installations. Archon is sold
to laboratories without a platform team. Asking them to add a scheduled task
with a bearer token — one that silently stops working when the token rotates —
is asking for a monitoring system that is quietly dead within a year.

It should work because the application is running.

### Configuration

| Variable | Default | Effect |
|---|---|---|
| `ARCHON_SCHEDULER` | `on` | `off` disables the in-process sweep entirely |
| `ARCHON_SWEEP_INTERVAL_MINUTES` | `30` | Minutes between sweeps, floored at 5 |

The HTTP endpoint remains for anyone who wants external control:

```
POST /api/compliance/monitor
Authorization: Bearer $WATCHDOG_SECRET
```

Set `ARCHON_SCHEDULER=off` and drive it yourself if you prefer the job outside
the web process, or need sweeps on a schedule of your own.

### Running more than one instance

Every instance would otherwise sweep on its own timer — duplicate scans and
wasted probes against somebody else's LIMS. A Postgres advisory lock
(`pg_try_advisory_lock`) makes it safe: whichever instance takes the lock
sweeps, the others skip that tick. `try` rather than a blocking acquire, because
a tick that cannot get the lock should be skipped, not performed late behind
whoever is already running. The lock is released when the sweep finishes, so a
container dying mid-sweep cannot wedge the schedule.

---

## 4. What one sweep does

1. **Interrogates connected systems.** Each declared check makes one read-only
   call. Results land in `connector_probe_result`. See
   [CONNECTED-SYSTEMS.md](./CONNECTED-SYSTEMS.md).
2. **Measures Archon.** Every adopted framework's requirements, derived from
   live data in one pass over the database.
3. **Applies estate findings.** A failure in a connected system downgrades the
   requirements that capability bears on — never upgrades.
4. **Reconciles.** Assessments for un-adopted frameworks are removed.
5. **Records drift.** What changed since the previous sweep, written to
   `compliance_scan`.

Drift is the part worth reading. A score that has not moved needs no attention;
a requirement that fell from `SATISFIED` to `PARTIAL` at 03:00 is the thing you
want to know about. The compliance screen leads with it, and a stable posture
shows an empty list rather than noise.

Logging is quiet by design — the scheduler writes a line only when something
actually changed. A log line every half hour saying "no change" trains an
operator to ignore the log, which is where the one that mattered was going to
be.

---

## 5. Where things live

| Path | What it does |
|---|---|
| `src/lib/compliance/readiness.ts` | Derives requirement states from live data |
| `src/lib/compliance/monitor.ts` | One sweep: measure, reconcile, record drift |
| `src/lib/compliance/scheduler.ts` | The in-process schedule and its lock |
| `src/lib/compliance/estate.ts` | Capability → requirement mapping |
| `src/lib/compliance/built-in-frameworks.ts` | The library's contents |
| `src/lib/actions/framework-adoption.ts` | Adopt and drop |
| `app/(dashboard)/[orgSlug]/compliance/library/` | The library screen |

| Table | Holds |
|---|---|
| `organization_framework` | Which standards this laboratory has adopted |
| `compliance_check` | One row per adopted framework, its overall status |
| `compliance_item_status` | Per-requirement state and evidence |
| `compliance_scan` | One row per sweep — scores, counts, drift |
| `connector_probe_result` | Latest result per connected system per check |
