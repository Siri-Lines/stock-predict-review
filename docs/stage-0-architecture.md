# Stage 0 — Foundation (architecture proposal)

Status: **proposal, awaiting review. No application code has been scaffolded yet.**
Deliberately so: Stage 0's reviewable output is the set of decisions below, and
scaffolding first would lock them in before anyone looked at them.

---

## 0. Environment inspection

Measured on this machine, not assumed:

| Component | Found | Note |
|---|---|---|
| Node | 22.22.2 | matches LTS line, fine for Next 16 |
| npm | 10.9.7 | |
| Docker | 29.9.3 (Desktop, WSL2 backend) | engine healthy |
| Supabase CLI | 3.4.0 via `npx` | config is `supabase/config.jsonc` — CLI v3 moved off `config.toml` |
| Local Postgres | 17.12 (`supabase/postgres:17.12.0.002`) | `db.major_version = 17` |
| Git | 2.55.0 | repo initialised, this commit is the database-layer milestone |

**Database layer is already verified, not proposed.** `supabase db reset` applies
`20261201000000_core.sql` cleanly; `supabase test db` reports **42 passing
assertions across 2 files** (11 freeze + 31 workflow). This was re-run from a
clean `db reset` to rule out state carried over from a previous session. The stage
that the master prompt schedules for *Stage 1* is therefore already done, and
Stage 1 below shrinks accordingly.

Current stable versions at time of writing (from the registry, to pin explicitly
rather than float):

| Package | Version |
|---|---|
| next | 16.4.6 |
| react | 19.3.1 |
| tailwindcss | 4.3.5 |
| @supabase/ssr | 0.12.7 |
| @supabase/supabase-js | 2.119.2 |
| zod | 4.6.7 |
| vitest | 5.1.2 |
| @playwright/test | 1.65.1 |
| typescript | 7.0.2 |

---

## 1. Recommended architecture

### 1.1 Rendering model

App Router with **Server Components for reads** and **Server Actions for writes**.

Reads go straight from a server component to Postgres via the server-side
Supabase client — no API route, no client-side fetching, no loading spinner on
first paint. The `thesis_current` view is exactly the shape the list and detail
pages need, so most pages are one query.

Writes are server actions that call the `SECURITY DEFINER` functions through
`.rpc()`. This is not a stylistic choice: Rule B says the frontend must never
`INSERT` into `theses`, and RPC is the only path that satisfies it.

### 1.2 No `service_role` key anywhere in the application

`SUPABASE_SERVICE_ROLE_KEY` will not be referenced in any client, server action,
or script in `src/`. Two reasons:

1. **It would not work.** Every write function authorises on `auth.uid()`. A
   service-role request carries no end-user JWT, so `auth.uid()` is null and
   `submit_thesis()` raises 28000 before it does anything. The functions are
   designed to run *as the user*.
2. **It removes the blast radius.** With no service-role credential in the
   deployment, there is no credential whose leak turns RLS off for every table.
   All access is anon + user session, and RLS is the only thing standing between
   one user and another's rows — which is testable, and tested (assertions 11, 27,
   28).

The env surface is therefore three variables, not four: `NEXT_PUBLIC_SUPABASE_URL`,
`NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`, and nothing secret at all on the client.

### 1.3 Layering: UI / domain / DB access

Three layers, with a hard rule about imports:

```
components, app/          →  may import lib/domain and lib/db
lib/domain                →  pure TypeScript, imports NOTHING from supabase
lib/db                    →  may import lib/domain (for schemas) and supabase-js
```

`lib/domain` holds Brier score, calibration buckets, accuracy and regret
aggregation as pure functions over plain arrays. That is what makes Stage 4
testable with Vitest and no database, and it is the layer most likely to contain
arithmetic worth being wrong about.

### 1.4 Error contract: SQLSTATE → domain error

The database already speaks in specific codes, and the tests pin them. The data
access layer maps them once, so no component ever inspects a Postgres error
string.

| SQLSTATE | Postgres meaning | Raised by | Domain error | UI treatment |
|---|---|---|---|---|
| `28000` | invalid_authorization_specification | `submit_thesis` et al. when `auth.uid()` is null | `Unauthenticated` | redirect to login |
| `P0002` | no_data_found | "thesis not found" in write functions | `ThesisNotFound` | 404 |
| `55000` | object_not_in_prerequisite_state | wrong lifecycle state (update a resolved thesis, resolve twice, review an unresolved one) | `InvalidTransition` | inline message on the action, not a toast |
| `23514` | check_violation | probability out of 1–99, regret out of 0–10, `resolve_at` in the past | `ValidationFailed` | field-level error |
| `23505` | unique_violation | duplicate `resolved` event, second review | `AlreadyExists` | "already done" |
| `42501` | insufficient_privilege | RLS denial, direct table write | `Forbidden` | generic refusal, never leak which check failed |

Note that `42501` is overloaded: it is both a grant denial and an RLS `WITH CHECK`
denial. See `design-notes.md` §4 — the app treats both as `Forbidden`, which is
correct behaviourally, but the distinction matters when debugging.

### 1.5 Validation

One Zod schema per write function, in `lib/domain/schemas.ts`, used by the client
form (for immediate feedback) and again in the server action (as the authority).
The database `CHECK` constraints are the third line. Three layers is not
redundancy here — the client can be bypassed, and the server action's input can be
crafted.

The schemas must mirror the SQL constraints exactly, including
`resolve_at > now()`. That one is time-dependent and cannot be a pure schema; it
lives in a refine that runs server-side only.

---

## 2. Folder structure

The repository root is the project root — `supabase/` and `docs/` are already
here, so the Next app goes at the top level rather than nested in a subdirectory.

```
.
├─ .github/workflows/ci.yml
├─ docs/
│  ├─ QODER_MASTER_PROMPT.md
│  ├─ design-notes.md
│  └─ stage-0-architecture.md
├─ supabase/
│  ├─ config.jsonc
│  ├─ migrations/20261201000000_core.sql
│  ├─ seed.sql                      ← to add (currently missing; reset warns)
│  └─ tests/database/
│     ├─ freeze.test.sql
│     └─ workflow.test.sql
├─ src/
│  ├─ app/
│  │  ├─ layout.tsx
│  │  ├─ globals.css                ← Tailwind v4 @theme tokens live here
│  │  ├─ (auth)/login/page.tsx
│  │  └─ (app)/
│  │     ├─ layout.tsx              ← nav shell
│  │     ├─ theses/page.tsx         ← list
│  │     ├─ theses/new/page.tsx     ← form + Confirm & Freeze
│  │     ├─ theses/[id]/page.tsx    ← detail + timeline
│  │     ├─ trades/page.tsx
│  │     ├─ analytics/page.tsx
│  │     └─ integrity/page.tsx
│  ├─ components/
│  │  ├─ ui/                        ← shadcn primitives, generated
│  │  └─ domain/                    ← ThesisCard, EventTimeline, RegretSlider,
│  │                                  ProbabilityField, FreezeConfirm
│  ├─ lib/
│  │  ├─ db/
│  │  │  ├─ client.ts               ← browser client (anon key only)
│  │  │  ├─ server.ts               ← server client, cookie-bound
│  │  │  ├─ types.ts                ← generated: supabase gen types
│  │  │  ├─ errors.ts               ← SQLSTATE → domain error
│  │  │  └─ theses.ts               ← rpc wrappers, one per write function
│  │  ├─ domain/
│  │  │  ├─ schemas.ts
│  │  │  ├─ calibration.ts          ← buckets, Brier, sample-size guards
│  │  │  └─ regret.ts
│  │  └─ i18n/strings.ts            ← every user-visible string
│  └─ middleware.ts                 ← session refresh (see §5 note)
├─ tests/e2e/
├─ .env.example
└─ vitest.config.ts, playwright.config.ts, tsconfig.json, next.config.ts
```

`src/lib/db/theses.ts` holds exactly six functions, one per RPC:
`submitThesis`, `appendUpdate`, `resolveThesis`, `cancelThesis`, `submitReview`,
`verifyThesis`. Nothing else in the codebase calls `.rpc()`.

---

## 3. Design tokens

Tailwind v4 is CSS-first: there is no `tailwind.config.js` by default. Tokens are
declared in `globals.css` under `@theme` and consumed as normal utility classes.

```css
@theme {
  /* surfaces — flat, no shadows; separation by 1px border only */
  --color-bg:            #0A0A0B;
  --color-surface:       #111113;
  --color-surface-2:     #17171A;
  --color-border:        #232327;
  --color-border-strong: #32323A;

  /* text — three levels, used strictly */
  --color-text:       #EDEDF0;
  --color-text-muted: #8E8E99;
  --color-text-faint: #5C5C66;

  /* accent */
  --color-accent:       #7C5CFF;
  --color-accent-hover: #8F74FF;
  --color-accent-dim:   #2A2350;

  /* verdicts, not prices */
  --color-correct:   #2FBF9B;
  --color-incorrect: #E5533D;
  --color-warn:      #D9A441;
}
```

**Typography.** Inter (variable) for UI; JetBrains Mono for hashes only. Base size
14px with 1.5 line-height — Bloomberg density rather than marketing airiness.
Scale: 12 / 14 / 16 / 20 / 28 / 40. Headings at 600, body at 400, numbers at 500.

**Numerals.** `font-variant-numeric: tabular-nums` is mandatory on every
probability, price, date and score. Column-aligned digits are the single biggest
contributor to "this looks like a financial product" and cost one CSS property.

**Spacing.** 4px grid: 4 / 8 / 12 / 16 / 24 / 32 / 48 / 64. Nothing off-grid.

**Radii.** 4px inputs, 8px cards, 999px pills. No mixed radii within a component.

**Elevation.** None. No box-shadows anywhere. Depth comes from background steps
(`bg` → `surface` → `surface-2`) plus border colour. This is the specific thing
that separates the Linear/Vercel look from a generic admin template.

**Motion — exactly two, per Rule F of the design direction.**
1. *Freeze confirmation*: the claim card scales 0.98 → 1 and fades in over 240ms. One-shot; reinforces that the record is now immutable.
2. *Review reveal*: the five regret sliders fade in with a 60ms stagger after resolution.

Both `prefers-reduced-motion: reduce` → instant. No hover-scale, no page
transitions, no skeleton shimmer (use a static block, not a pulse).

---

## 4. CI

Three jobs. The database job is the one that matters — it is what protects the
frozen-record guarantees from a well-meaning future refactor.

```yaml
name: CI
on:
  push:
    branches: [main]
  pull_request:

jobs:
  quality:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - run: npm ci
      - run: npm run lint
      - run: npm run typecheck
      - run: npm run test:unit

  database:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: supabase/setup-cli@v1
        with:
          version: 3.4.0
      - run: supabase start
      - run: supabase db reset
      - run: supabase test db

  e2e:
    runs-on: ubuntu-latest
    needs: [quality, database]
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with:
          node-version: 22
          cache: npm
      - uses: supabase/setup-cli@v1
        with:
          version: 3.4.0
      - run: npm ci
      - run: supabase start
      - run: supabase db reset
      - run: npx playwright install --with-deps chromium
      - run: npm run build
      - run: npm run test:e2e
```

`database` has no `needs` — it is independent of the app build, so a broken UI
cannot mask a broken immutability guarantee. `e2e` waits for both.

Scripts in `package.json`: `lint`, `typecheck` (`tsc --noEmit`), `test:unit`
(`vitest run`), `test:e2e` (`playwright test`), `test:db` (`supabase test db`),
`db:types` (`supabase gen types typescript --local > src/lib/db/types.ts`).

---

## 5. Stage 1 plan

The master prompt's Stage 1 is "database + tests, then auth wiring, then typed data
access layer". The first two items are already done and verified (42 assertions),
so Stage 1 is now:

1. **Scaffold** — `create-next-app` into the existing root (App Router, TS strict,
   Tailwind, `src/`), then `shadcn init` with the tokens from §3 overriding
   shadcn's defaults. Confirm `npm run build` is green before writing any feature
   code.
2. **Env contract** — `.env.example` with the three public variables; `.env.local`
   populated from `supabase status`; `.gitignore` already excludes `.env*`.
3. **Supabase clients** — `lib/db/client.ts` (browser) and `lib/db/server.ts`
   (cookie-bound via `@supabase/ssr`). Session refresh in middleware. *Note:* Next
   16 renamed middleware to `proxy.ts` in some releases; I will confirm against the
   installed version rather than assume, and the file will be whatever that version
   documents.
4. **Generated types** — `npm run db:types`, commit the output. This is what makes
   the RPC wrappers typed without hand-written interfaces.
5. **Error mapping** — `lib/db/errors.ts` implementing the table in §1.4, with
   Vitest coverage of each code (unit test, no database needed).
6. **Data access layer** — the six wrappers in `lib/db/theses.ts`, each returning
   `{ ok: true, data } | { ok: false, error: DomainError }`. No throwing across the
   boundary.
7. **Zod schemas** — `lib/domain/schemas.ts` mirroring the SQL constraints, with
   unit tests including the boundary cases the DB tests already pin (probability
   1 and 99 accepted, 0 and 100 rejected).
8. **Auth wiring** — login page, sign-out, `auth.users` → session in server
   components. Enough to establish `auth.uid()` end to end.
9. **Report** — build status, test counts, what is still stubbed. Then stop and
   wait, per §10 of the master prompt.

Stage 1 produces no thesis UI. The first thesis form is Stage 2.

---

## 6. Decisions I want reviewed before scaffolding

1. **No `service_role` key at all** (§1.2). This is the strongest of the
   recommendations and the easiest to reverse later, but it must be decided now
   because it determines the env surface and the deployment story.
2. **TypeScript 7.0.2 vs 5.9.** 7.0 is the native/Go compiler and is what the
   registry serves as `latest`. It is faster and it is very new; shadcn's codegen
   and some type-level libraries have historically lagged a major compiler
   release. My default is to pin **5.9** for a portfolio project where "it builds
   on a reviewer's machine" beats "it builds 3× faster", and to note the choice in
   the README. Happy to go to 7 if you prefer currency over stability.
3. **Gain/loss colours.** Chinese market convention is red = up, green = down; the
   dark-financial-product look implies the inverse, and the same tokens would be
   used for probability deltas. The trade journal needs a decision. Whichever way
   it goes, it becomes `--color-gain` / `--color-loss` so it flips in one place
   rather than being scattered through components.
4. **`supabase/seed.sql`.** Currently absent, so `db reset` prints
   "no files matched pattern". Fine for now; it becomes load-bearing at Stage 5
   (demo mode), where the demo dataset must be clearly labelled as demo and
   reproducible. Proposal: add it in Stage 5, not now.
5. **Repo layout.** App at the repository root rather than nested, because
   `supabase/` and `docs/` are already at the root and moving them would break the
   paths the master prompt refers to literally (`supabase/migrations/20261201000000_core.sql`).

---

## 7. What this stage does not do

- No application code, no pages, no components. Nothing to click yet.
- No `package.json`, no dependencies installed.
- No `seed.sql`.
- No changes to the provided migration or tests. Nothing in `supabase/` was
  modified to make anything easier, and nothing needed to be.
