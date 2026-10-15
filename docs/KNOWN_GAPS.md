# Known gaps

Honest, current. If something here is wrong, the readiness probe or test
it refers to is the thing to fix — this file should always agree with
what the code actually does, never with what it was meant to do.

## No UI page yet — data model, actions and scoring are complete

The four capabilities below (`docs/WHAT_ARCHON_COVERS.md`) have a full
schema, server actions, Westgard/scoring logic and tests, but **no page
to use them from**:

- Recording an internal QC run, setting limits, or viewing a
  Levey-Jennings chart.
- Enrolling an EQA scheme, creating a round, or viewing a z-score trend.
- Convening or signing a management review.
- Picking an instrument at result entry (the server action
  (`saveResultsAction`) accepts `instrumentId` per entry; no form field
  calls it yet).

This was a deliberate scope decision, not an oversight: a UI page cannot
be verified without actually running it in a browser, which this build
did not do. Building an unverified page would have been a worse outcome
than stating plainly that the action layer is ready and the page is not
built. `scripts/seed-four-capabilities-demo.ts` seeds real data for all
four directly against the database so the scoring can be exercised and
seen in the evidence pack without the page existing.

## §6.4.x / §8.9 clause citations are reconstructed, not verified

Several ISO 15189:2022 clause citations in `built-in-frameworks.ts` and
`evidence-pack.ts`'s `TOPIC_CLAUSES` table (the equipment-general
§6.4/§6.5 split in particular, and whether §8.9 is the right citation for
management review) are reconstructed from the standard's known structure,
not read off a licensed copy. Each carries its own TODO at the point it's
used. Verify against the licensed text before relying on a pack that
cites it in an actual assessment.

## The IQC release gate only applies where an instrument is named

`checkIqcGateForResult` is wired into `saveResultsAction` and is
consulted only when a result entry names both an analyte (`testId`) and
an instrument (`instrumentId`). A result entered with no instrument
skips the gate silently — there is nothing for it to look up. This is the
same scoping the per-result instrument attribution feature itself has
(it only applies to tests marked `requiresInstrument`), not a separate
limitation.

## Internal QC and EQA give no credit for having only manufacturer
## insert limits vs. established-in-lab limits

`iqcAnalyteLimit.source` (`MANUFACTURER_INSERT` | `IN_LAB`) is recorded
and shown, but does not itself affect scoring — ISO 15189 asks that a
limit have a documented source, not that one source outranks another.

## Westgard evaluation compares exactly, but 2-2s/4-1s/10x read history
## from this organisation's data as currently stored, not point-in-time

If a limit is retuned (a new version is created), a Westgard history walk
run *after* the retune still compares historical points against the
*current* limit for display/adherence purposes — this matches how a real
lab reads a trend chart (against today's limits) but means a historical
run's own `severity`/`violations` columns (set once, at the time it was
evaluated) can differ from what re-running the evaluation against today's
limit would produce. The stored `severity`/`violations` are authoritative
for scoring; nothing recomputes them retroactively.

## Coefficient of variation is the one place this round uses `number`

`coefficientOfVariation` in `src/lib/lab/westgard.ts` drops to a float
for its final percentage — a display-only summary statistic, never a
boundary comparison that decides a Westgard outcome. Every actual
comparison in that module stays in exact decimal arithmetic
(`src/lib/lab/decimal.ts`).

## Phase 6 — the licence-pause incident

See the session's final report for the root-cause finding and proposed
fix. No licensing code was changed in this round, per the task's own
instruction to investigate only.
