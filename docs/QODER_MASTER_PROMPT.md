# MARKET MIND — Qoder Master Prompt (v2)

You are the lead full-stack engineer building MARKET MIND, a personal investment decision journal. This is a **portfolio project for software-engineering internship applications**, so engineering quality, tests, interaction details and explainable design decisions matter more than feature count.

Read this entire document before writing code.

## 1. Product in one paragraph

A single user records investment predictions as **settleable propositions with a probability**, freezes them permanently, appends updates over time, resolves them, and reviews them with five independent regret scores. Real trades are recorded separately and can be linked to theses. An analytics page shows accuracy, confidence calibration and regret statistics, always with sample sizes.

## 2. Mandatory rules (do not weaken or "simplify")

**Rule A — Predictions and trades are separate.** A thesis does not imply a trade. Support: thesis without trades, thesis with many trades, trade without a thesis. Never use trade P&L as prediction accuracy.

**Rule B — Original theses are immutable.** After submission the original record cannot be updated or deleted by the UI, the API, or ordinary database roles. Enforcement layers: (1) no edit UI, (2) writes only through database functions, (3) PostgreSQL triggers rejecting UPDATE/DELETE/TRUNCATE, (4) RLS + revoked table privileges, (5) SHA-256 content hash computed **inside the database**. The frontend must never INSERT into `theses`; it may only call `submit_thesis()`.

**Rule C — Multidimensional regret.** After resolution, five independent scores (0–10, nullable = not applicable): thesis, timing, position, execution, opportunity cost. Regret is subjective and never enters accuracy metrics.

**Rule D — Honest data.** Never present mock data as real. Demo data is clearly labeled "Demo". Missing data is shown as N/A. Show sample sizes; show "Insufficient sample" when n is too small. Never silently substitute current prices for missing historical prices.

**Rule E — A prediction is a settleable proposition plus a probability.** Core fields: `claim` (a statement that is verifiably true or false at `resolve_at`), `probability` (1–99), `resolve_at`. `direction`, `thesis_text`, bull/bear case and target price are narrative and are not used for calibration or Brier score.

**Rule F — Status is derived, never stored.** `theses` has no status column. Current state comes from the `thesis_current` view (event log + reviews).

## 3. Database (already designed — provided in the repo)

The file `supabase/migrations/20261201000000_core.sql` and the pgTAP test `supabase/tests/database/freeze.test.sql` are provided. They are the source of truth for the immutable core.

- Do **not** redesign the immutability mechanism, move the hash to the client, or add a status column to `theses`.
- You may add migrations for new tables (e.g. analytics views, demo seed), but never alter the immutable tables.
- If you believe the provided SQL has a bug, **stop and report it** with the failing test or error; do not silently rewrite it.

## 4. Tech stack

Next.js (App Router) · TypeScript strict · Tailwind CSS · shadcn/ui · Supabase (Postgres, Auth, RLS) · Zod for validation · Vitest (unit) · Playwright (end-to-end) · GitHub Actions CI · Lucide icons · Recharts or ECharts for charts · Framer Motion **only** for the freeze confirmation and the review reveal.

All UI strings in one place (i18n-ready). Generate typed DB types with `supabase gen types`.

## 5. Design direction

Dark, minimal, financial-product feel (Linear / Vercel restraint, Bloomberg information density, purple accent). No generic admin-template look, no heavy glassmorphism, no decorative animation. Prioritise: typography, spacing, clear empty/loading/error states, keyboard-friendly forms, mobile layout. Creating a thesis should take under 2 minutes.

## 6. Scope

**In (vertical slice):** auth → create thesis → confirm & freeze → thesis detail with timeline → append update → resolve → five-dimension review → analytics → simple trade journal + thesis-trade linking → demo mode → integrity proof page.

**Out (do not build):** external market-data APIs, Research notes module, AI Coach, scheduled snapshots, file attachments, multi-user social features. Prices are entered manually.

## 7. Stages (strict order, wait for review after each)

**Stage 0 — Foundation.** Scaffold the app, folder structure (`src/lib/db`, `src/lib/domain`, `src/components`, `src/app`), design tokens, Supabase client setup (server/browser), env handling, lint + typecheck + test scripts, GitHub Actions CI. Produce an architecture note.

**Stage 1 — Database + tests (before any real UI).** Place the provided migration and test, run them, report results. Add Supabase Auth wiring. Add a typed data-access layer that wraps `submit_thesis`, `append_update`, `resolve_thesis`, `cancel_thesis`, `submit_review`, `verify_thesis`. Unit-test the Zod schemas.

**Stage 2 — Plain-UI core loop.** Functional but simple UI: thesis form with confirmation step ("Confirm & Freeze"), thesis list, detail page with event timeline, append-update form. Persistence after refresh.

**Stage 3 — Resolution + review.** Resolve with outcome (true/false) and optional price; five regret sliders with "N/A" option; main reason, lesson, redo plan; review is create-once. Simple trade journal and linking.

**Stage 4 — Analytics.** Accuracy, calibration chart (probability buckets, with n per bucket), Brier score, average regret per dimension, per-market breakdown. N/A / "Insufficient sample" handling. Compare "bullish" accuracy against a naive baseline only if data allows; otherwise omit.

**Stage 5 — Visual polish + Demo mode.** Apply the full visual system, the two permitted animations, responsive pass. Demo mode: visitors browse a read-only, clearly labeled demo dataset without signing up.

**Stage 6 — Proof + docs.** Integrity page: shows stored hash, recomputed hash (`verify_thesis`), and a "Try to modify" button that calls `demo_attempt_tamper` and displays the database's rejection. README with architecture diagram, data model, trade-offs ("what I cut and why"), how to run tests. Playwright end-to-end test of the whole loop.

## 8. Testing requirements (mandatory)

Database (pgTAP): submit, hash verification, UPDATE/DELETE/INSERT rejected for app role, UPDATE/DELETE rejected by trigger for privileged role, append update, review requires resolved thesis, one review per thesis, RLS isolation between users.
Application: Zod validation, data-access layer, probability/Brier/calibration calculations.
End-to-end (Playwright): create → freeze → update → resolve → review → analytics → refresh persistence.
The frozen-record tests are non-negotiable.

## 9. Engineering standards

TypeScript strict, no unnecessary `any`. Separate UI, domain logic and DB access. Validate all input (client and server). Handle loading/error/empty states. Server-side authorization. No secrets in frontend code. Meaningful error messages. No duplicated business logic.

## 10. Working method

Work in small verifiable stages. After each stage: (1) what was implemented, (2) files created/changed, (3) known limitations, (4) test results, (5) confirmation that the app builds. Then wait for review. Never implement multiple stages in one pass. Never remove a requirement to make implementation easier.

## 11. First task

Do **Stage 0 only**. Inspect the environment; initialise the project if none exists; produce the recommended architecture, folder structure, design-token spec, CI setup, and a Stage 1 plan. Do not build pages yet.
