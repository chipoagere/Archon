# Product

## Register

product

## Users

Staff at regulated R&D labs (pharma, biotech, diagnostics, academic research under ISO/IEC 17025 or 21 CFR Part 11) — bench researchers and lab technicians recording notebook entries and running samples through workflows day to day, plus quality/compliance officers and lab owners/admins who configure protocols, review audit trails, and prepare for accreditation assessments. They need the lab's data to stay on infrastructure the lab controls (self-hosted), with every change attributable and auditable.

## Product Purpose

Archon is a self-hosted Electronic Lab Notebook (ELN) and research data management platform. It exists so a regulated lab can run its actual day-to-day science (notebook entries, sample tracking, protocol execution, inventory, equipment) and separately demonstrate compliance readiness (audit trail, evidence packs, accreditation tracking) from records the system already captured — without shipping any of that data to a third party. Success looks like: a lab's daily work happens inside Archon without friction, and when an assessor asks for evidence, it already exists.

## Brand Personality

Precise, understated, trustworthy. The existing marketing copy already commits to this — no invented customer names, no testimonials, no adoption-figure claims, because "a laboratory buying a data-integrity product is precisely the customer who will check." The visual language should hold the same standard: nothing overstated, nothing that reads as trying to look impressive rather than being correct. Confidence comes from restraint and precision, not flourish.

Direction for this redesign: monochrome-first — mostly neutral surfaces, with the blue accent reserved for primary actions, active/focus states, and signal (not decoration). Linear is the named reference, specifically for this quality: color used sparingly and meaningfully rather than as branding wash.

## Anti-references

- **The current default shadcn/SaaS template look** — generic indigo-gray boilerplate with no identity. This redesign replaces it, it isn't a target.
- **Dated enterprise/LIMS software** — dense gray forms, heavy borders, cramped tables, the "lab software from 2010" read.
- **Playful consumer app** — bright colors, big rounded shapes, illustration-heavy. Too informal for a compliance/audit tool used by people who sign records.

## Design Principles

1. **Evidence over hype.** Every surface should read as something a skeptical lab-compliance buyer trusts on sight — no manufactured urgency, no social-proof theater.
2. **Monochrome-first, accent as signal.** Most of the UI stays neutral so the blue accent keeps meaning: it marks the primary action, the active state, the thing that needs attention. If everything is blue, nothing is.
3. **Density with clarity.** Lab work is structured data — tables, forms, audit logs, sample stages. Favor compact, well-organized layouts over whitespace generous enough to force excessive scrolling, without tipping into cramped or dated.
4. **One theme system, site-wide.** Dark/light driven by system preference plus a manual override applies consistently across marketing pages and the dashboard app. A prior pass deliberately forced light everywhere specifically to stop a jarring flip between sections with inconsistent theming — this redesign fixes that properly (both sides theme-aware and consistent) rather than reintroducing the original bug.
5. **Trustworthy under scrutiny.** This is software regulated-lab assessors and auditors look at directly. Visual polish never undercuts legibility, accessibility, or the sense that records are handled carefully.

## Accessibility & Inclusion

WCAG AA baseline: ≥4.5:1 contrast for body text (≥3:1 for large text) in both themes, visible keyboard focus states throughout, full keyboard navigability, no state conveyed by color alone (pair with icon/label/pattern), and a reduced-motion alternative for every animation introduced.
