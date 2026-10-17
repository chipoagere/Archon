# What Archon covers

What follows is a plain list of what is actually built and wired into the
evidence pack's scoring, not a feature roadmap. "Built" means: a real data
model, a server action that writes it through the audit trail, and a
readiness probe that scores it from live data — not a manual checkbox, and
not a documentation claim with no code behind it.

See `docs/KNOWN_GAPS.md` for what is honestly not built yet.

## Per-result instrument attribution (ALCOA+ "Attributable")

A `labTest` can be marked `requiresInstrument`. A result entered against
such a test can carry the instrument that produced it (`src/lib/actions/
lab-results.ts`), snapshotted immutably at the moment of use: instrument
name, serial number, and whether its calibration or daily check was
overdue right then (`src/lib/lab/instrument-attribution.ts`).

**Scores as:**
- No test configured to require an instrument → qualified ("Supported by
  system controls") — unchanged from before this was built; the instrument
  half simply isn't in use.
- Some but not all instrument-required results carry one → "Supported by
  system controls", stating the real coverage fraction.
- 100% of instrument-required results carry one → plain "Satisfied".

## Internal quality control (ISO 15189 §7.3.7.2)

Control materials, versioned analyte limits (mean/SD per instrument,
level and lot — changing a limit creates a new version, never edits the
old one), and runs evaluated by Westgard multirule (`src/lib/lab/
westgard.ts`: 1-2s, 1-3s, 2-2s, R-4s, 4-1s, 10x, all exact decimal
comparisons via `src/lib/lab/decimal.ts`, never floats). A reject
auto-creates one nonconformity for the whole run. A value can be excluded
only with a recorded reason (`src/lib/actions/iqc.ts`).

**Scores as** (`iso15189_12`):
- No control material configured → "Not satisfied".
- Configured, nothing scheduled/due yet → "N/A — nothing to evaluate".
- Below-100% adherence, or any rejection without a recorded corrective
  action → "Partial".
- 100% adherence, every rejection actioned, but no IQC procedure SOP
  linked → "Supported by system controls".
- All of the above plus a linked IQC SOP → "Satisfied".

An optional release gate (none/warn/block, default warn,
`organization.iqcReleaseGate`) checks the latest IQC run for an analyte +
instrument at result entry — only when the result names both.

## External quality assessment / proficiency testing (ISO 15189 §7.3.7.3)

Scheme enrolment, rounds, and one result per analyte per round, with the
provider's own acceptable/unacceptable verdict recorded exactly as given
— never recomputed by Archon. An unacceptable result auto-creates one
nonconformity. The provider's report is attached via the existing storage
module (`src/lib/actions/eqa.ts`).

**Scores as** (`iso15189_13`):
- Not enrolled → "Not satisfied".
- Enrolled, nothing due yet → "N/A — nothing to evaluate".
- An overdue round, or an unacceptable result without a recorded action →
  "Partial".
- All due rounds submitted and evaluated, every unacceptable result
  actioned, but the provider's report missing for any round or no EQA SOP
  linked → "Supported by system controls".
- All of the above plus every report attached and an SOP linked →
  "Satisfied".

## Management review (ISO 15189 §8.9)

A review record with a snapshot of Archon's own data taken immutably at
creation (nonconformity/IQC/EQA/competency/equipment/audit-chain/score —
never recomputed later), an agenda checklist seeded from
`DEFAULT_AGENDA_INPUTS` (`src/lib/actions/management-review.ts`), and
action items with an owner, due date and status. Minutes are finalised
with the chair's electronic signature — the same content-bound signature
every other signed record in Archon uses — and cannot be edited once
signed; an amendment invalidates the signature and needs a fresh one.

This scores the *existing* `iso9001_8` and `ichq10_6` requirement keys
(ISO 9001 and ICH Q10's own management-review clauses), and — as of
`iso15189_14` — ISO 15189's own §8.9 management-review clause too, now
tracked in Archon's 14-requirement built-in framework (see the TODO in
`built-in-frameworks.ts`/`evidence-pack.ts` about verifying the exact
§6.4.x/§8.9 clause split against a licensed copy of the standard). Pack
section 15 shows the real review/action figures regardless of which
frameworks are adopted.

**Scores as:**
- No review ever recorded → "Not satisfied".
- A review exists but is unsigned, overdue for the next one, or carries
  an overdue action → "Partial".
- Current, signed, no overdue action → "Supported by system controls",
  until the *previous* review's own actions are also closed or tracked.
- All of the above plus the previous review's actions closed/tracked →
  "Satisfied".
