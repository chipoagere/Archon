# Design

Visual system for Archon. Register: product (see PRODUCT.md). Source of truth for tokens is `app/globals.css`; this file explains the *why* behind them.

## Theme

System-driven by default (`ThemeProvider` in `app/layout.tsx`: `attribute="class"`, `defaultTheme="system"`, `enableSystem`), with a manual override via `<ThemeToggle />` (`components/theme-toggle.tsx`) — light / dark / system, persisted by `next-themes`. Applies site-wide: marketing pages, legal/docs, auth screens, and the dashboard all read the same tokens. There is no forced theme anywhere.

## Color

OKLCH throughout. Strategy: **Restrained** — tinted neutrals, one accent used for primary actions, active state, and signal only. Primary hue is fixed at **260°** in both themes (matches the blue already used in outbound email, `src/lib/email/mailer.ts` / Tailwind blue-500) — nothing else carries a named brand hue. Neutrals carry a hair of that hue (chroma 0.003–0.014) so grays read as this product's own rather than generic Tailwind slate.

| Token | Light | Dark | Use |
|---|---|---|---|
| `background` | `oklch(1 0 0)` — pure white | `oklch(0.09 0 0)` — near-black | Page canvas. Never tinted; the color lives in primary, not the surface. |
| `foreground` | `oklch(0.16 0.008 260)` | `oklch(0.96 0.002 260)` | Body text. ≥7:1 against background. |
| `card` / `popover` | `oklch(1 0 0)` | `oklch(0.145 0.004 260)` | Elevated surfaces. Dark mode surfaces sit *lighter* than bg (elevation), light mode surfaces match bg (flat, bordered instead). |
| `primary` | `oklch(0.62 0.19 260)` | `oklch(0.65 0.18 260)` | Buttons, links, focus rings, active nav, the one signal color. Always white text on fill. |
| `secondary` / `muted` / `accent` | `oklch(0.955–0.965 0.004–0.006 260)` | `oklch(0.205–0.225 0.006–0.008 260)` | Subtle backgrounds — hover states, secondary buttons, tonal fills. Distinct roles, same neutral family. |
| `muted-foreground` | `oklch(0.48 0.014 260)` | `oklch(0.64 0.014 260)` | Secondary text. ≥3.5:1 against background. |
| `destructive` | `oklch(0.577 0.245 27.325)` | `oklch(0.704 0.191 22.216)` | Errors, danger actions. Used tonally (`bg-destructive/10 text-destructive`), not as solid fills — see `components/ui/button.tsx`. |
| `sidebar` | `oklch(0.975 0.005 258)` | `oklch(0.115 0.004 260)` | Second neutral layer, a shade cooler than content surface — sidebars/toolbars only. |
| `border` / `input` | `oklch(0.912 0.005 260)` | `oklch(1 0 0 / 10%)` | Light mode: a real neutral. Dark mode: alpha-over-bg so it works over any dark surface. |

Chart series: `chart-1` is always primary blue (the featured series); `chart-2..5` are a neutral gray ramp for secondary series.

## Typography

Single family: **Inter** (`app/layout.tsx`, `--font-sans`) for everything — headings, body, labels, data. Product UI doesn't need a display/body pairing (see `reference/product.md`'s permissions). Monospace: **Geist Mono** (`--font-geist-mono`) for hashes, IDs, audit-log entries — anywhere content reads as a literal value rather than prose.

Fixed rem scale, not fluid/clamp — this is a product surface viewed at consistent DPI, not a marketing page.

## Shape

`--radius: 0.5rem` (8px) base, scaled via `--radius-sm/md/lg/xl/2xl` in `app/globals.css`. Slightly tighter than the shadcn default (was 0.625rem) — crisp rather than soft, without going sharp-cornered.

## Components

shadcn/ui on Radix primitives (already the foundation — `@radix-ui/react-*` + the `radix-ui` umbrella package were present before this pass; the rebrand is a token/typography/theme change, not a primitives migration). Conventions already established and worth keeping:

- **Destructive actions are tonal**, not solid-filled (`bg-destructive/10 text-destructive`) — see `button.tsx`, `badge.tsx`, `alert.tsx`. Don't introduce a solid-red button variant without a reason.
- **Modals are a last resort** — the codebase already favors inline panels and dedicated pages over dialogs for anything beyond a short confirmation.
- Every interactive component needs default/hover/focus/active/disabled states; focus rings use `ring-ring` (= primary) consistently.

## Auth screens

`components/auth/auth-page-header.tsx` (logo + theme toggle) and `components/auth/auth-showcase-panel.tsx` (the dark panel beside login/signup/forgot-password) are shared across all four `(auth)` pages — don't fork per-page copies. The showcase panel states three specific, true things about Archon (self-hosted, hash-chained, built for the assessment) instead of a stock illustration + generic tagline — extend that list rather than reintroducing marketing-stock imagery.

## What's intentionally unchanged

Per-page layout, spacing and copy outside of what's listed above were not touched in this pass — the token/typography/theme foundation was verified across the landing page, all four auth pages, onboarding, the dashboard shell, and a settings/table page (light + dark on each), and it cascades correctly since every surface already reads from the same CSS variables. A deeper pass (density, spacing rhythm, per-page polish) is a reasonable next step but wasn't required to hit the brief.
