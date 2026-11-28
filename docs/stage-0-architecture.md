# Stage 0 — Foundation (architecture)

Status: **approved.** The five open decisions are resolved in §6 and Stage 1 is
split into 1a / 1b (§5). Stage 1a is implemented and green; 1b waits on review of
1a.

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
`20261201000000_core.sql` cleanly; `supabase test db` reports **43 passing
assertions across 2 files** (11 freeze + 32 workflow). This was re-run from a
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

## 5. Stage 1, split into 1a and 1b

Review gates are cheaper than rework, so Stage 1 is split. **1a ends the moment CI
is green**, and nothing from 1b starts before that review.

### Stage 1a — toolchain only

Goal: prove the pipeline works end to end, with no product code in it.

1. **Scaffold** — Next 16 App Router, TypeScript, Tailwind v4, `src/` layout, at
   the repository root. Written by hand rather than via `create-next-app`, because
   every dependency must be pinned exactly and `create-next-app` emits caret
   ranges that would then have to be rewritten.
2. **Exact pins.** No `^`, no `~`. `package-lock.json` is committed, and CI runs
   `npm ci` so the lockfile is authoritative.
3. **Token layer** — `src/app/globals.css` under `@theme`, implementing §3,
   including the locale-dependent `--signal-up` / `--signal-down` mapping.
4. **Lint / typecheck / unit** — `eslint` (flat config), `tsc --noEmit`, Vitest
   with one harness test proving the runner and the `@/*` alias resolve.
5. **CI** — `.github/workflows/ci.yml` with two independent jobs: `quality`
   (lint, typecheck, unit) and `database` (`supabase start`, `db reset`,
   `test db`). `database` deliberately has no `needs:` — a broken UI must not be
   able to hide a broken immutability guarantee.
6. **Stop.** Green CI, then wait.

Not in 1a: Supabase clients, generated types, data access layer, auth, shadcn,
any page that does anything.

### Stage 1b — data access and auth

7. **Env contract** — `.env.local` from `supabase status`; three public variables,
   no secret.
8. **Supabase clients** — browser and cookie-bound server client via
   `@supabase/ssr`; session refresh in the file the installed Next version
   documents (16 renamed middleware to `proxy.ts` in recent releases — verified
   against the installed version, not assumed).
9. **Generated types** — `supabase gen types typescript --local`, committed.
10. **Error mapping** — the SQLSTATE table in §1.4, with unit tests per code.
11. **Data access layer** — six RPC wrappers returning
    `{ ok: true, data } | { ok: false, error }`. Nothing throws across the
    boundary.
12. **Zod schemas** — mirroring the SQL constraints, boundaries included
    (probability 1 and 99 pass; 0 and 100 fail).
13. **Auth wiring** — login, sign-out, session in server components. Enough for
    `auth.uid()` to be real end to end.

Stage 1 produces no thesis UI. The first form is Stage 2.

---

## 6. Decisions — resolved

| # | Decision | Outcome |
|---|---|---|
| 1 | `service_role` key | **Not used at all.** Demo mode uses anonymous sign-in instead; design recorded in `design-notes.md` §5, implemented in Stage 5. |
| 2 | TypeScript | **Pinned 5.9.3.** All dependencies exact-pinned, `package-lock.json` committed, CI uses `npm ci`. |
| 3 | Gain/loss colour | **Token, locale-driven.** `--color-signal-up` / `--color-signal-down` remap under `:lang(zh)`; never colour alone — glyph and numeric delta always accompany. |
| 4 | `seed.sql` | **Deferred to Stage 5.** Demo data must be reproducible and labelled; there is nothing to seed before then. |
| 5 | Repo layout | **App at the repository root**, not nested, because the master prompt refers to `supabase/migrations/20261201000000_core.sql` literally. |

Two consequences worth flagging, both now recorded in `design-notes.md`:

- The colour token is switched by `<html lang>`, so **changing the default locale
  flips every gain/loss colour in the product**. That is why a unit test pins
  `DEFAULT_LOCALE` — it is a reviewed decision, not a silent one.
- Demo mode's RLS widening (§5.3 of the design notes) will require the
  `owns_thesis()` helper that §4 argues for. They ship together, in Stage 5.

---

## 7. Stage 1a — what was built

```
package.json          npm ci-exact pins, no ranges; lockfile committed
tsconfig.json         strict + noUncheckedIndexedAccess, @/* alias
next.config.ts        reactStrictMode; no type-error escape hatch
postcss.config.mjs    Tailwind v4 via @tailwindcss/postcss
eslint.config.mjs     flat config
vitest.config.ts      node env, resolves @/*
src/app/globals.css   the token layer from §3, incl. locale-driven signals
src/app/layout.tsx    root layout; <html lang> is the colour switch
src/app/page.tsx      placeholder that exercises the tokens, not a feature
src/lib/constants.ts  APP_NAME, DEFAULT_LOCALE
tests/unit/           2 assertions: harness runs, @/ resolves, locale pinned
.github/workflows/ci.yml   quality + database jobs
.env.example          template only; no secrets, and no service-role key
```

Deliberately absent: Supabase clients, generated types, data access layer, auth,
shadcn, any interactive screen. Those are Stage 1b.

Nothing in `supabase/` was modified for convenience. One assertion was **added**
at review request — a privileged direct INSERT of a duplicate review, expected
23505 — taking the suite from 42 to 43. It closes a real gap: the function-level
guard (`submit_review` rejecting a non-`resolved` status) is not the only defence,
and the unique constraint on `reviews.thesis_id` was previously unasserted.

---

## 8. Stage 2 — what was built

The first product surface: create a thesis, confirm the freeze, read it back.

```
src/app/page.tsx                    redirects a signed-in visitor to /theses
src/app/login/                      email + password, one action, two intents
src/app/theses/layout.tsx           session guard for everything beneath it
src/app/theses/page.tsx             the journal index + empty state
src/app/theses/loading.tsx          skeleton, so the layout does not jump
src/app/theses/error.tsx            boundary; renders no upstream message
src/app/theses/new/page.tsx         passes the server's "tomorrow" to the form
src/app/theses/[id]/page.tsx        the frozen record + timeline + append form
src/app/theses/[id]/not-found.tsx   one page for missing, malformed, not-yours
src/components/domain/thesis-form   two steps: fill, then confirm every field
src/components/domain/append-update-form
src/components/domain/event-timeline
src/components/domain/thesis-card    list row
src/components/domain/status-badge   word + colour, never colour alone
src/components/domain/error-panel    mapped copy, not PostgREST's advice
src/components/domain/hydration-signal
src/lib/db/queries.ts                read side of the data access layer
src/lib/actions/theses.ts            server actions; the only caller of writes
src/lib/domain/form-rules.ts         the "not before tomorrow" product rule
src/lib/format.ts                    dates and probabilities, no locale surprise
src/lib/i18n/strings.ts              every user-visible string, one file
tests/unit/write-boundary.test.ts     static proof of the layering claim
tests/e2e/smoke.spec.ts              register → create → freeze → reload
playwright.config.ts                 one worker, production build in CI
```

Two things that only surfaced by building it, both now load-bearing:

1. **The hydration window is a data-loss window.** Server-rendered markup looks
   interactive before React attaches. A click in that window runs the browser's
   default form submission — a GET that discards everything typed. The e2e test
   hit this on its first run. The fix is `HydrationSignal`, an attribute raised on
   `<html>` once React has taken over; the test waits for it instead of sleeping.
   The same attribute is where a future stylesheet would suppress first-paint
   transitions.

2. **The detail page legitimately shows the same number twice.** On a fresh
   thesis the current probability and the initial one are equal, so `60%` appears
   twice. The e2e assertion was written as "visible" and failed on strict mode;
   it now asserts a count of two, which is a stronger statement about a frozen
   snapshot than the original.

Deliberately not in Stage 2: resolve, cancel, review, and the five-dimension
regret form (Stages 3–4); any editing affordance, because the ledger has none;
animation of any kind; demo mode (Stage 5).

## 9. Stage 3 — what was built

The record stops being write-only: it can be settled, cancelled, reviewed, and
read back filtered.

```
src/app/(app)/layout.tsx            route group: one session guard, URLs unchanged
src/app/(app)/theses/page.tsx       index + status filter + overdue banner
src/app/(app)/theses/[id]/page.tsx  the record, four concurrent reads, then actions
src/app/(app)/trades/page.tsx       fills, with their thesis link or "未关联"
src/app/(app)/trades/new/page.tsx   record a fill; open theses sorted first
src/components/domain/confirm-panel   shared by all four irreversible actions
src/components/domain/resolve-form    two steps, "命题为真 / 命题为假"
src/components/domain/cancel-form     two steps, reason required
src/components/domain/review-form     five dimensions, default 不适用
src/components/domain/review-summary  read-only; there is no edit affordance
src/components/domain/status-filter   a filter is a URL, so it is a link
src/components/domain/submit-button   disabled until hydration
src/components/domain/trade-form
src/lib/db/trades.ts                  the one write that is not a function call
src/lib/actions/trades.ts
tests/integration/trades.test.ts      RLS, the compensation, and null ≠ 0
tests/e2e/trades.spec.ts              linked and unlinked fills
```

Five things that only surfaced by building it:

1. **"Not applicable" and zero are different values, and the default decides
   which one gets recorded.** `reviews.*_regret` is nullable precisely so that
   "I have no view on position sizing here" is not stored as "position sizing was
   perfect". The slider therefore starts at "不适用" and a not-applicable
   dimension is submitted as an *absent field*, not as `0`; the read layer
   flattens the columns to `null` and the summary renders "不适用". Had the
   default been 0, every skipped row would have contributed a fabricated perfect
   score to every average the product will ever compute, and nothing would have
   looked wrong. `tests/integration/trades.test.ts` pins the distinction by
   storing a real `0` next to three `null`s in one review.

2. **Adjacent forms make labels ambiguous, and that is a page-level property.**
   The detail page renders the append form and the cancel form side by side, and
   their labels are "原因（选填）" and "取消原因（选填）". The e2e suite caught the
   collision because a label lookup matches by substring, so the field was
   ambiguous to a screen reader too — the test was reporting a real defect, not
   being fussy. The fix is `exact: true` in the test and a distinct label in the
   UI; the lesson is that unique labels are a property of the *page*, and a
   component cannot guarantee its own.

3. **A filter has to be evaluated where the status is.** `status` is derived, not
   stored, so filtering in the browser over an already-fetched list would be a
   second implementation of the precedence rule and could disagree with the
   badges. `listTheses(db, { status })` filters on `thesis_current.status`, and
   the control is an `<a>` — the filter is in the URL, so it is bookmarkable and
   works before hydration.

4. **The first non-function write path needs compensation, because it is two
   statements.** `createTrade` inserts the fill, then inserts the link. They are
   separate requests and cannot be one transaction over PostgREST, so a failed
   link leaves a trade that the reader did not ask for in that shape. The
   function deletes it on failure. This is only possible because `trades` is
   deletable — the same failure on a frozen table would have to be prevented
   rather than undone, which is exactly why theses do not work this way.

5. **A derived display value has to be gated on the derived status, not on the
   clock.** The list row computed "还有 N 天" from `resolve_at` alone, so a thesis
   settled before its resolve date showed a countdown beside an 已复盘 badge.
   Nothing stops settling early, so this was reachable in ordinary use and
   visible in the first screenshot taken of the filtered list. The fix is one
   line, but the mistake is the interesting part: §1 establishes that current
   state is derived, and the card then derived a value from the raw timestamp as
   if the lifecycle did not exist. Time only means something relative to a
   status.

`(app)` is a route group rather than a path segment: the URLs stay `/theses` and
`/trades`, the guard is written once, and `/login` sits outside the group so the
redirect loop is structurally impossible rather than merely avoided.

Deliberately not in Stage 3: accuracy and calibration statistics, exports,
demo mode (Stage 5), and any animation.

## 10. Stage 4 — the analysis page

The journal starts reporting on itself: calibration, Brier score, regret by
dimension, and the composition of the record.

```
src/lib/stats/types.ts              the input shape and the four thresholds
src/lib/stats/metrics.ts            all arithmetic, pure, no IO and no clock
src/app/(app)/analysis/page.tsx     the page: facts, each next to its own n
src/app/(app)/analysis/loading.tsx
src/lib/domain/settlement.ts        "early" as a calendar-day measure
tests/unit/stats.test.ts            27 assertions, each with its arithmetic
tests/support/seed.ts               backdated rows, written as the table owner
tests/support/local-env.ts          one reader for the stack's coordinates
tests/e2e/overdue.spec.ts           the state the UI cannot otherwise reach
tests/e2e/analysis.spec.ts          the sample threshold actually flipping
```

Seven things worth recording:

1. **The arithmetic is TypeScript, not SQL.** Grouping in a query would mean the
   unit tests and the page tested two implementations of the same formula, and
   the one that runs would be the untested one. `metrics.ts` has no imports
   outside `src/lib/domain`, takes plain objects, and returns `null` — never
   `0` — where a quantity does not exist. The whole suite runs in 22 ms, so there
   is no reason to skip it.

2. **Two probabilities, two scores, one headline.** Only
   `initial_probability` feeds the calibration buckets and the headline Brier
   score. The revised probability gets its own score, its own label and the same
   `n`, plus the count of theses that were revised at all — because for a thesis
   never updated the two numbers are identical by construction, so the difference
   between them is carried entirely by the few that were. Presenting "your
   revised probabilities scored better" as the headline would be a score you can
   improve by revising a thesis you are about to get wrong.

3. **A small sample changes the copy, never the data.** Below twenty settled
   theses the page still shows every number with its `n`, and says in the same
   breath that they are not evidence. The alternative — hiding the panel — hides
   exactly the case worth seeing: `0 已结算 / 12 已取消` is the most informative
   sentence the page can print, and a suppressed panel would print nothing.

4. **Early settlement is derived, and it is a subset.** Nothing in the database
   compares `resolved_at` with `resolve_at`, so "early" is computed — in whole
   calendar days, not elapsed hours, because someone settling the night before a
   midnight deadline is early by a day and not by four hours. It is also a
   *subset* of settled, so the four numbers the page shows do not sum to the
   total; the page labels it 其中 and the test pins both facts.

5. **A verdict is not a signal.** Stage 3 coloured 命题为真 green and 命题为假
   red. That is wrong twice: a verdict is a fact about the world rather than a
   gain or a loss, and in a Chinese finance UI green reads as 跌 — so a claim
   that came true looked like a loss. It is now `✓`/`✗` plus words in the
   ordinary text colour, with the glyph hidden from assistive technology because
   the words already carry it.

6. **A test helper that writes as the owner, and cannot leak.** Two states were
   unreachable and therefore untested: `pending_resolution` (needs a resolve date
   in the past, which the product forbids) and any sample large enough to cross
   the twenty-thesis threshold. `tests/support/seed.ts` connects with `pg` as the
   table owner, builds a `public.theses` composite, and lets `thesis_hash()`
   compute the digest — the same function the write path uses, because a fixture
   with a hand-built hash would fail `verify_thesis()` and the integrity screen
   would then report the fixtures as tampered. It creates no schema object at
   all: the work happens in a `DO` block over a session-scoped temp table. Two
   assertions keep it out of the application — `src/` may not import `pg`, and
   `pg` must be a devDependency — so the capability is not merely unused in
   production, it is not installed there.

7. **The escape hatch is now visible.** Cancelling removes a thesis from the
   accuracy statistics, which makes it the one action with an incentive attached.
   Requirement: a written reason. Mitigation: the analysis page shows the
   cancelled count and its share next to the settled count. design-notes §8
   records the reasoning and the two fixes that were rejected. The shares name
   their denominator ("占全部记录 25%"): a bare 25% under 取消 can be read as a
   quarter of the settled theses, and the difference is the whole point of the
   number.

8. **A fixture must be reachable through the real write path.** The seed helper
   at first inserted the `reviews` row and stopped there, leaving
   `thesis_current.status` at `resolved` — only the `reviewed` *event* moves it
   to `reviewed`. Nothing failed, because nothing asked, which is how a fixture
   starts disagreeing with production about its own state and quietly validates
   a scenario the product cannot produce. It now writes the event as well. The
   rule generalises: where state is derived from an append-only log, a fixture
   that writes only the leaf table has built a different object than the one the
   product builds.

**What this page deliberately does not do.** No trend line through the
calibration buckets: five points per decile is not a curve, and drawing one would
assert a shape the sample cannot support. No verdict about the reader — the page
prints "平均预测 55%，实际发生 60%" and stops. No P&L on trades, because the
simplified log has no cost basis and any such number would be invented. No
animation.

Deliberately not in Stage 4: exports, sharing, demo mode (Stage 5).
