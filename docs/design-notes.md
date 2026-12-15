# Design notes

Decisions that were not obvious, why they were made that way, and what they cost.
Written while the database layer was fresh, so the reasoning is not reconstructed
after the fact. These notes are the raw material for the README's "trade-offs"
section.

---

## 1. Status is derived from the event log, never stored

`theses` has no `status` column. Current state is computed by the `thesis_current`
view from (a) the presence of lifecycle events in `thesis_events` and (b) the
existence of a row in `reviews`.

**Why not store it.** A stored `status` is a cache, and a cache needs an
invalidation strategy. Here there is no good place to put one:

1. **It contradicts immutability.** Rule B says the original record can never be
   updated. If `status` lived on `theses`, the transition `active → resolved`
   would require an `UPDATE` on `theses` — which the `theses_immutable` trigger
   rejects with SQLSTATE 23000. The two requirements cannot both hold. Deriving
   is the only design where "the thesis row never changes" and "the thesis has a
   current state" are simultaneously true.
2. **One timestamp can never be cached at all.** `pending_resolution` is a
   function of wall-clock time: `resolve_at <= now()`. No stored column stays
   correct without a scheduler silently rewriting rows. A derived status is
   always right by construction.
3. **Every writer would have to remember.** With a column, each of the five write
   functions must update it in the same transaction, and any future writer that
   forgets produces a row that lies. With events, there is nothing to remember:
   the event *is* the state change.

**Consequence — the event log is the source of truth.** Any state can be rebuilt
by replaying events. That property is what makes the immutable design auditable
rather than merely restrictive.

**The precedence order is load-bearing.** In the `case` expression, `cancelled`
wins over `reviewed`, which wins over `resolved`, which wins over
`pending_resolution`. Cancel must win: a thesis cancelled after resolution should
not present itself as reviewed. Getting this order wrong is invisible in a happy
path and shows up only in the workflow tests (`status becomes cancelled`,
`status becomes reviewed`).

**Cost.** Reading `thesis_current` performs four `LATERAL` joins. This is
irrelevant at personal-journal scale. If it ever stopped being irrelevant, the
fix is a materialised view refreshed on event insert — and because the derivation
lives in exactly one place, the materialised version would stay subordinate to
it rather than becoming a second definition of truth.

---

## 2. Canonicalisation rules for the content hash

`content_hash` is a SHA-256 over a canonical JSON rendering of the frozen
snapshot. It exists because immutability triggers protect against `UPDATE` and
`DELETE`, but not against a superuser disabling the trigger, or a restored backup
with altered rows. The hash is an out-of-band check: recompute, compare,
`verify_thesis()` reports the result.

**The hash is computed inside the database, never by the client.** If the client
hashed, the client would define the canonical form — two clients could disagree,
and a malicious client could submit the hash of something other than what it
stored. `submit_thesis()` is the only place the value is produced.

**Rules, and the failure each one prevents:**

- **Explicit field list, not `to_jsonb(row)`.** `thesis_canonical()` names each
  field. Serialising the whole row would (a) silently include any column added by
  a later migration, invalidating every historical hash, and (b) include
  `content_hash` itself, which is circular.
- **`jsonb`, so key order is deterministic.** `jsonb` sorts object keys on
  construction. This gives canonical ordering for free — no hand-written
  serialiser, no alphabetic-maintenance burden.
- **Timestamps rendered as UTC with explicit microseconds.**
  `to_char(t at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`. Relying on
  `timestamptz::text` would make the hash depend on the session's `TimeZone`
  setting: the same row would hash differently in `Asia/Shanghai` and `UTC`.
  `US` is microsecond precision, matching `timestamptz`'s internal resolution, so
  the render is lossless and the recomputation is byte-identical.
- **`convert_to(text, 'UTF8')` before hashing.** Makes the digest independent of
  `server_encoding`.
- **`numeric` keeps the scale it was stored with.** `60` and `60.00` are different
  canonical forms. Intentional — the scale is part of what the author typed — but
  worth knowing if the input path ever normalises it.
- **`null` is preserved and the field is always present.** "Field absent" and
  "field null" can never both occur, so the shape is fixed.
- **`v: 1` version tag.** Changing the canonical form later means adding a `v2`
  function and keeping `v1` for historical rows. Without the tag, a single edit
  to `thesis_canonical()` would retroactively invalidate every stored record with
  no way to tell old from new.

**Scope: the hash covers the original snapshot only.** Updates, resolutions and
reviews are separate events. They do not — and must not — invalidate the hash.
This is exactly what the `hash still valid after events and review` assertion
pins down: an append-only log grows around the frozen record without touching it.

**Cost.** The canonical form is a hand-maintained list. Adding a field means
deciding, deliberately, whether it belongs to the frozen snapshot, and bumping
the version if it does. That friction is the point, but it is real.

---

## 3. `FORCE ROW LEVEL SECURITY` would break the entire write path

Every write goes through a `SECURITY DEFINER` function owned by `postgres`, who
owns the tables. **Table owners bypass RLS by default.** That exemption is not an
accident of the setup — it is what allows `submit_thesis()` to do
`insert into public.theses select v.*` while the table has RLS enabled and no
INSERT policy.

`ALTER TABLE ... FORCE ROW LEVEL SECURITY` removes the owner exemption, applying
policies to the owner too. At that moment:

- `theses`, `thesis_events` and `reviews` have **SELECT policies only**. There is
  no INSERT policy on any of them.
- The insert inside each write function violates RLS and fails with **42501**.
- All five write paths break simultaneously: `submit_thesis`, `append_update`,
  `resolve_thesis`, `cancel_thesis`, `submit_review`.
- Reads keep working, so the app looks half-alive: lists render, every submit
  fails.

**Why this is worth writing down.** `FORCE ROW LEVEL SECURITY` is normally the
*safe* hardening choice, and a reviewer who does not know the SECURITY DEFINER
convention here would reasonably suggest adding it. The suggestion is correct in
general and fatal in this design.

**If it were ever actually required**, the fix is not to weaken the functions but
to give them INSERT policies scoped to a dedicated owner role — i.e. create a
`thesis_writer` role, own the functions with it, and write policies for that role
explicitly. That is a genuine change of mechanism, not a one-line hardening.

**Detection.** The tests catch it immediately: `submit_thesis returns an id`,
`append_update works`, `review on resolved thesis works` all go red with 42501.
This is the strongest argument for keeping the pgTAP suite in CI — the change
looks innocuous in review and is catastrophic at runtime.

---

## 4. Where test 27's `42501` actually comes from

Test 27 asserts that user B cannot link their own trade to user A's thesis, and
expects SQLSTATE **42501**. The code is misleading at first glance, because 42501
is `insufficient_privilege` — the code for "you were never granted this".

It is not a grant problem. `authenticated` **does** hold INSERT on
`thesis_trades`; it is granted explicitly, because that table is user-editable by
design. Nor is it the immutability trigger: `thesis_trades` has none.

It comes from the RLS `WITH CHECK` of policy `thesis_trades_own`:

```sql
with check (
  user_id = auth.uid()
  and exists (select 1 from public.theses t where t.id = thesis_id and t.user_id = auth.uid())
  and exists (select 1 from public.trades  r where r.id = trade_id  and r.user_id = auth.uid())
)
```

The `exists` subquery on `theses` runs as `authenticated`, so it is itself subject
to `theses_select_own`, which filters on `user_id = auth.uid()`. B cannot see A's
thesis, the subquery returns no rows, `exists` is false, and the `WITH CHECK`
fails. **PostgreSQL reports a `WITH CHECK` violation as 42501** — the same code as
a real privilege denial. The coincidence of codes is why the test comment says
"RLS" rather than "permission".

**The coupling this reveals.** The protection is *derived from the SELECT policy
on `theses`*, not stated independently. If `theses_select_own` is ever loosened —
say, to let users browse shared or public theses — this guard silently
disappears. B would then be able to link a trade to A's thesis, because the
foreign key only checks that the row exists, not who owns it. Nothing would fail;
the test would go green for the wrong reason only if the expectation were
rewritten, and no test would catch the regression.

If that day comes, the fix is to decouple the check from the SELECT policy:
perform the ownership test through a `SECURITY DEFINER` helper
(`owns_thesis(uuid)`) that reads `theses` directly and returns a boolean. The
policy then calls the helper, and its correctness no longer depends on what
`theses` exposes to the caller.

**Also note what the test does not isolate.** B's own trade passes the second
`exists`; only the thesis branch fails. Both branches raise the same 42501, so the
assertion would still pass if the trade branch were the one failing. Adding a
second case — B linking to B's thesis with A's trade — would separate them.

---

## 5. Demo mode: backdated timestamps and how "demo" is marked

*Design only. Deliberately not implemented in Stage 1.*

Stage 5 requires a read-only, clearly labelled demo dataset that visitors can
browse without signing up (Rule D: never present mock data as real). Two
constraints from the master prompt shape the whole design:

- `theses` **must not be altered** (Rule B; §3 of the prompt: "never alter the
  immutable tables"). So there can be no `is_demo` column on `theses`.
- `submit_thesis()` stamps `submitted_at := now()` and folds it into the content
  hash. So demo data **cannot be produced through the public write path** if it is
  to look three months old.

### 5.1 Backdating without weakening the write path

A parallel seeding function, not a flag on the public one:

```sql
create function public.seed_thesis(..., p_submitted_at timestamptz, ...)
returns uuid
language plpgsql security definer set search_path = public as $$
-- same body shape as submit_thesis, except submitted_at is a parameter
-- and content_hash is computed from the resulting row, not from now()
$$;

revoke execute on function public.seed_thesis(...) from public, anon, authenticated;
```

Why this and not a `p_backdate boolean` on `submit_thesis`: a boolean on the
public function is a hole. Every caller can pass `true`, so the freeze timestamp
stops meaning anything and the immutability claim is decorative. A separate
function with **no** execute grant to any app role is only callable by the
database owner, i.e. from a seed migration — and `seed_thesis` is never reachable
over the Data API.

Why it must reuse `thesis_hash` rather than accept a precomputed hash: the hash
has to cover the backdated `submitted_at`, and it has to *verify*. If demo rows
failed `verify_thesis()`, the integrity page (Stage 6) would show the demo
dataset as tampered — the exact opposite of the claim the page exists to make.

Two more fields have to be backdated consistently, or the dataset contradicts
itself:

- `thesis_events.created_at` — otherwise a thesis "submitted in March" has a
  timeline whose events all happened "just now", and the detail page reads as
  broken. `created_at` defaults to `now()`, so the seed sets it explicitly.
- `resolve_at` — `status` is derived as `pending_resolution` when
  `resolve_at <= now()`, so resolved demo rows need a past `resolve_at` or they
  will display as active.

### 5.2 Marking demo data: a registry table, not a column

Because `theses` cannot be altered, demo membership lives beside it:

```sql
create table public.demo_theses (
  thesis_id uuid primary key references public.theses(id),
  dataset   text not null default 'portfolio',
  added_at  timestamptz not null default now()
);
```

Additive, and it does not touch any provided object. Exposure is a **new** view
rather than a rewrite of the provided one:

```sql
create view public.thesis_with_demo with (security_invoker = true) as
select c.*, (d.thesis_id is not null) as is_demo
from public.thesis_current c
left join public.demo_theses d on d.thesis_id = c.id;
```

`security_invoker = true` matters: the view must not become a way around RLS.

### 5.3 Anonymous sign-in, and why the policy has to be scoped carefully

Demo visitors sign in anonymously (`enable_anonymous_sign_ins = true` in
`config.jsonc`, local only — production flips it with CAPTCHA, §5.9). They get a real JWT with
`is_anonymous: true`, so `auth.uid()` is a real UUID — the RLS policies work
unchanged in shape, which is the entire advantage over handing out a
`service_role` key.

But naively widening `theses_select_own` to `user_id = auth.uid() or
is_demo_thesis(id)` would be a bug: a **registered** user would then see demo rows
mixed into their own list, and demo data would contaminate their accuracy and
calibration statistics. Rule D violated in the most damaging way — wrong numbers,
not just unlabeled ones.

So the demo branch is scoped to anonymous sessions only:

```sql
create policy theses_select_own on public.theses
  for select to authenticated
  using (
    user_id = auth.uid()
    or (
      coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
      and public.is_demo_thesis(id)
    )
  );
```

A registered user sees only their own rows. An anonymous visitor sees only demo
rows. The two sets never mix, so no statistics are ever computed over a blend.

### 5.4 Read-only is enforced in the database, not the UI

"Read-only" as a UI property is a promise; as a database property it is a fact.
Anonymous visitors would otherwise be able to create theses of their own (they
hold `authenticated` and the write functions authorise on `auth.uid()`), which is
harmless in isolation but means demo mode is not actually read-only.

Enforcement: each write function rejects anonymous sessions outright —
`if coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false) then raise exception
'demo mode is read-only' using errcode = '55000'`. One check per function, and the
UI need not be trusted.

### 5.5 The coupling this creates — and the fix it forces

§4 explains that `thesis_trades_own`'s protection is *derived from*
`theses_select_own`. Adding an `or is_demo_thesis(id)` branch to that policy makes
the derivation worse: an anonymous visitor could satisfy the `exists` subquery for
a demo thesis. That is why the ownership helper proposed at the end of §4 stops
being optional once demo mode lands:

```sql
create function public.owns_thesis(p_thesis_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.theses where id = p_thesis_id and user_id = auth.uid())
$$;
```

Policies call `owns_thesis(id)` instead of inlining an `exists` over `theses`, and
the check stops depending on what the caller can *see*. Demo mode and this helper
should therefore ship in the same stage — not because either is broken alone, but
because together they are.

### 5.6 Cost

- Demo rows are ordinary rows owned by a demo user. Resetting the demo dataset is
  a `delete from demo_theses` plus a bounded delete of theses — but theses are
  immutable, so **deleting demo rows requires disabling the trigger**. The honest
  options are a dedicated `demo` schema/table pair, or accepting that the dataset
  is rebuilt by `db reset` and never deleted at runtime. The latter is simpler and
  recommended: demo rows are written once by a migration and thereafter are as
  frozen as anything else.
- Every `theses` read in demo mode goes through the `is_demo_thesis` lookup. It is
  a primary-key probe; irrelevant at this scale, and the reason it is a table and
  not a JSONB sidecar.

### 5.7 The read-path functions must open up too: `verify_thesis`, `demo_attempt_tamper`

Both functions are `SECURITY DEFINER` and both filter on
`where id = p_thesis_id and user_id = auth.uid()`. For an anonymous visitor
looking at a demo thesis that predicate is false — the demo rows belong to the
demo user — so both return `P0002`. That breaks precisely the two screens demo
mode exists to show: the integrity page (stored hash equals recomputed hash) and
the "try to modify" button.

The fix is one shared predicate, not two bespoke filters:

```sql
create function public.can_read_thesis(p_thesis_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.theses t
    where t.id = p_thesis_id
      and (
        t.user_id = auth.uid()
        or (
          coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
          and exists (select 1 from public.demo_theses d where d.thesis_id = t.id)
        )
      )
  )
$$;
```

Each function then replaces its own `and user_id = auth.uid()` with
`where id = p_thesis_id and public.can_read_thesis(p_thesis_id)`.

**Why this does not weaken the freeze.** The hash covers the frozen row's content.
It says nothing about who is allowed to read that row, so widening read access
cannot change a hash or make a tampered row verify. `demo_attempt_tamper` still
performs a real `UPDATE`, which still hits `theses_immutable` and still raises
23000; the exception handler only turns that into a string. Read access to the
function is not write access to the table — and the integrity claim is *more*
convincing when a non-owner can press the button and be refused.

**One real caveat.** `can_read_thesis` is `SECURITY DEFINER`, so it bypasses RLS.
That is unavoidable: it must see rows the caller cannot. It therefore *is* the
security boundary for those two functions, and must stay a pure boolean predicate
with no write path and no side effects. It also becomes a small oracle — a caller
can test whether a given id is a readable demo thesis. That leaks nothing new:
demo theses are public by construction, and for a non-demo thesis it returns
false regardless of whether the row exists, which is exactly what RLS already
tells the caller.

EXECUTE stays revoked from `anon` and granted only to `authenticated`. Demo
visibility is a property of the *session*, not of the role.

### 5.8 `thesis_events` and `reviews` need the same demo branch

Widening `theses` alone produces the worst possible outcome: a demo thesis is
visible, but its timeline and its review are not. The detail page renders an
empty history next to a populated thesis, which reads as a product bug rather
than as a permission boundary. A half-declared demo branch is worse than no demo
mode.

So both select policies get the identical shape:

```sql
create policy events_select_own on public.thesis_events
  for select to authenticated
  using (user_id = auth.uid() or (public.is_anon() and public.is_demo_thesis(thesis_id)));

create policy reviews_select_own on public.reviews
  for select to authenticated
  using (user_id = auth.uid() or (public.is_anon() and public.is_demo_thesis(thesis_id)));
```

`is_anon()` exists only so the JWT expression appears once instead of in five
policies; it is `stable` and reads the same claim as §5.3. `is_demo_thesis(uuid)`
is the primary-key probe already implied by the registry table.

The reviews policy previously keyed on `user_id` and still does — demo reviews are
owned by the demo user, so the shape carries over unchanged.

### 5.9 Risks that anonymous sign-in introduces

Anonymous sign-in is not a read-only feature: every anonymous visitor causes a
write to `auth.users` and receives a JWT. That has three consequences, in
increasing order of severity.

1. **Bot signups.** A script can mint sessions indefinitely. This must be gated by
   a CAPTCHA (`auth.captcha`, currently present but disabled in
   `config.jsonc`) — and enabled *in the same change* as anonymous sign-in, not
   afterwards. Shipping the feature first and the gate later is how these things
   end up ungated in production.
2. **Rate limits need a deliberate number, not the default.**
   `auth.rate_limit.anonymous_users` defaults to 30/hour/IP. On a shared NAT that
   may be too tight; against a single abuser it is generous. The value should be
   chosen against the expected demo traffic and written down, along with
   `sign_in_sign_ups` (30/5min/IP), rather than inherited.
3. **Anonymous writing collides with append-only, and this is the sharp one.**
   If anonymous sessions are allowed to create theses (§5.4 says they must not),
   then an abuser with unlimited signups can write rows into an immutable table.
   Those rows **cannot be deleted** — the trigger blocks `DELETE` for everyone,
   including the owner — so the only remedy is a maintenance operation that
   disables the trigger, which is exactly the operation the design exists to
   prevent. Read-only enforcement for anonymous sessions is therefore not a
   nicety; it is what keeps the immutability guarantee from becoming a
   self-inflicted denial of service.

Secondary: `auth.users` accumulates anonymous rows with no natural expiry. That
needs a scheduled purge or an explicit decision to let it grow, and any analytics
over `auth.users` must exclude them — otherwise the account count becomes a
vanity metric inflated by bots.

### 5.10 Tests that must exist before demo mode ships

Written now, while the rules are fresh, so demo mode is not declared done before
its boundaries are asserted:

| # | Assertion | Why it matters |
|---|---|---|
| 1 | anonymous session sees none of a registered user's theses | the original isolation guarantee, now with a second principal |
| 2 | a registered user sees **no** demo rows | statistics purity — demo data must never enter anyone's accuracy or Brier score |
| 3 | anonymous calling any of the five write functions fails with 55000 | read-only is enforced in the database, not the UI (§5.4, §5.9.3) |
| 4 | anonymous can read a demo thesis's events and review | otherwise the detail page contradicts itself (§5.8) |
| 5 | `verify_thesis` on a demo thesis returns `is_valid = true` for an anonymous session | the integrity page must work in demo mode |
| 6 | `demo_attempt_tamper` on a demo thesis returns `REJECTED` for an anonymous session | the proof page's entire point (§5.7) |
| 7 | a registered user calling `verify_thesis` on a demo thesis gets `not_found` | proves §5.7 widened only anonymous sessions, not everyone |

Assertions 2 and 7 are the ones that will catch an over-broad policy — the
failure mode where a convenient `or is_demo_thesis(id)` is added without the
`is_anon()` guard, and every user's statistics silently start including fixtures.

Implemented in `supabase/migrations/20261202000000_demo_mode.sql`, asserted in
`supabase/tests/database/demo.test.sql`: 38 assertions — the seven above, plus the
anonymous `trades` / `thesis_trades` guards, `seed_thesis` being unreachable from
any application role, and the fixture's own integrity (every seeded hash verifies,
the created event is stamped at `submitted_at`, `seq` order agrees with the
timestamps, and the record's distribution really does contain both the
high-confidence misses and the early settlements it claims).

Stage 5a Remediation (§5.11) revisits five of those assertions from the first
version: `trades` and `thesis_trades` are now part of the demo read surface, so
demo.test.sql asserts the anonymous session sees the six fixture trades; the ACL
and timeline coverage moved into `remediation.test.sql` (86 assertions). The two
files together hold 124 assertions; all pgTAP files total 167. A live GoTrue /
PostgREST check lives in `scripts/verify-stage5a-remediation.mjs` (`npm run
verify:demo`).

---

### 5.11 Stage 5a Remediation — what changed after the independent review

The review found the core promises held, with two Medium defects and a set of
Low items. The remediation is recorded in full in `docs/stage-5a-remediation.md`;
the design-relevant points:

**Function ACLs (Medium-1, Low-1).** `create function` grants EXECUTE to
PUBLIC, and Supabase's default privileges add `anon`/`authenticated`/
`service_role` — so "granted to authenticated" alone closed nothing. Every
predicate a policy calls is now explicitly revoked from PUBLIC, `anon` and
`service_role`, then granted to `authenticated` only: `is_anon`,
`is_demo_thesis`, `can_read_thesis`, `owns_thesis`, and the two new trade
predicates below. `demo_user_id()` and `seed_thesis()` keep **no** application
grant: the owner id is reached only inside SECURITY DEFINER functions, never as
an RPC. The Stage 1 internals (`thesis_hash`, `thesis_canonical`,
`forbid_mutation`) were swept too; they are internal-only and never needed the
implicit PUBLIC grant.

**Demo trades are readable (Medium-2).** The original migration deliberately
left trades out of demo mode; the review called that a broken demo (the trade
counters had nothing to count). Two SECURITY DEFINER predicates now mirror
`can_read_thesis`: `can_read_trade(uuid)` — own row for a registered session, or
demo-owned row for an anonymous one — and `can_read_thesis_trade(uuid, uuid)`,
which additionally requires the thesis to be in the demo registry and the trade
to be demo-owned. Each backs a **SELECT-only** policy (`trades_demo_read`,
`thesis_trades_demo_read`). The original ALL policies are untouched, so every
write still requires `not is_anon()`, and a registered session never satisfies
the demo branch.

**The dataset is fixed in time (Medium-3, Low-7).** The first seed used
`now() - N days` while the claims named calendar dates — so `#1` was submitted
in July for a claim about June 30, and the gap drifted on every reset. All 34
rows now carry absolute UTC instants: `resolve_at` is 23:59 UTC on the date the
claim can be decided; `submitted_at` is 09:00 UTC on an earlier date; an on-time
settlement is 06:00 UTC the next day; early settlements (three of them) happen
before `resolve_at` and their note says 「提前」; reviews follow two days later.
`seed_thesis` gained guards for `reviewed_at >= resolved_at` and
`update_at < closing event`. `remediation.test.sql` pins all 34
claim→submitted/deadline/settled triples, so a change to any claim or date has
to be made on purpose.

**`is_anon()` reads only the exact boolean.** `(auth.jwt() ->> 'is_anonymous')::boolean`
would raise on a malformed string claim; `(auth.jwt() -> 'is_anonymous') = to_jsonb(true)`
returns false for missing, null, numeric or string claims, so an unreadable
session is never treated as an anonymous demo visitor.

**Table grants (Low-2).** Default privileges had left `anon` with ALL on
`demo_theses`, `thesis_with_demo` and `thesis_current`. They now carry SELECT
for `authenticated` only; anon holds nothing.

**Stage 5b (Low-5).** See §5.12.

**Residual, recorded not fixed:** `demo_theses` is readable by every
authenticated user (membership is not a secret — the rows themselves are still
filtered); RLS evaluates a SECURITY DEFINER predicate per row (irrelevant at
this size); the app still reads `thesis_current` until Stage 5b; anonymous
sign-in is local-only until production enables CAPTCHA with it (§5.9).

### 5.12 Stage 5b data-access requirements

The database layer is ready; Stage 5b is the UI/route layer, and these are hard
requirements from the remediation:

1. **Read `thesis_with_demo`, not `thesis_current`.** It is
   `thesis_current` plus `is_demo` (boolean). Every list/detail/analysis query
   that renders theses or counts them must go through it. `thesis_current` has
   no demo marker and must not be the source of user-visible rows in demo mode.
2. **`is_demo` is the badge, not an inference.** Never decide "this is a demo
   record" from `user_id`, an email, or a client-side flag. For an anonymous
   session every row the view returns has `is_demo = true`; for a registered
   user every row has `is_demo = false`.
3. **Demo rows never enter personal statistics.** Statistics are computed over
   rows the user owns; the RLS predicate already guarantees a registered
   session cannot read demo rows, and the anonymous session's read surface is
   exactly the demo set (34 theses), so a session-level statistics query cannot
   mix the two. Do not add a client-side filter as a substitute.
4. **Never present demo rows as the visitor's own.** In an anonymous session the
   UI shows demo mode as a read-only showcase: no "my record" wording, and the
   create/update/settle/cancel/review/trade actions are hidden or disabled. The
   database refuses them anyway (55000 / 42501); the UI should not offer them.
5. **Trades are read-only too.** An anonymous session reads 6 demo trades and 4
   `thesis_trades` links; the trade forms and any edit/delete affordance are
   registered-only.
6. **The entry point lives in 5b**, not earlier: `signInAnonymously()` from
   `@supabase/supabase-js` on the existing local stack (anonymous sign-in is
   enabled in `supabase/config.jsonc` for local development only; production
   enables it together with CAPTCHA — §6.2). No anonymous UI exists in the
   database layer.
7. **ACL surface Stage 5b may call:** the five write RPCs, `verify_thesis`,
   `demo_attempt_tamper`, plus SELECT on the views. `demo_user_id()` is not an
   RPC; `seed_thesis` is not an RPC; the six predicates are implementation
   details and must not be used as application APIs.

---

## 6. Two risks that arrive with the first real user

Neither of these is a bug today. Both become bugs the moment the app is deployed
to a real Supabase project, and both are cheap to write down now and expensive to
discover later.

### 6.1 Email confirmation quota

Local development runs with `enable_confirmations = false`, so `signUp()` returns
a session immediately and `authenticate()` redirects to `/theses`. In production
Supabase wants confirmations on, and that changes three things at once:

1. **The redirect becomes a loop.** With confirmations on, `signUp()` returns
   `{ user, session: null }` and no error. The current action only checks
   `error`, so it would `redirect('/theses')`, the layout's `requireUser()` would
   find no session, and the visitor would be bounced back to `/login` with no
   explanation. The fix is one branch — `if (data.session === null)` render a
   "check your inbox" state — but it has to be made **before** confirmations are
   switched on, not after the first confused user.

2. **Every sign-up now depends on an email being delivered.** The built-in SMTP
   is for testing and is rate limited per hour. When the quota is exhausted GoTrue
   answers with a rate-limit error, and the account is not created. This is the
   risk: a portfolio demo that gets a burst of traffic from a link being shared
   will stop accepting new users, silently, at exactly the wrong moment.

3. **One Supabase message currently reaches the user verbatim.** In
   `src/app/login/actions.ts`, a failed `signUp` returns `error.message`. That is
   deliberate — "User already registered" is actionable in a way a generic mapped
   code is not — but it is the only place in the app where an upstream message is
   rendered, and it is the place where a rate-limit error would appear as a raw
   string. When custom SMTP is configured, this becomes mapped copy like
   everything else.

**Mitigation, in order:** configure custom SMTP (Resend/Postmark/SES all work)
and verify the sending domain → make the `session === null` branch → replace the
verbatim `signUp` message with a mapped code plus a specific
`rate_limited` case. Do not turn confirmations on before the first of these.

### 6.2 CAPTCHA on the anonymous entry point

Stage 5 introduces demo mode on anonymous sign-in (§5). Anonymous sign-in is a
public endpoint that creates a row in `auth.users` and needs no credential, so
without a challenge a single script can mint accounts without limit. §5.9.3
explains why that is worse here than elsewhere: rows in the frozen tables cannot
be deleted, not even by their owner, so bulk-created junk is permanent.

Two independent controls, both required:

1. **A challenge in the same change as the entry point.** GoTrue verifies an
   hCaptcha or Cloudflare Turnstile token server-side when `[auth.captcha]` is
   configured, which is why the token is passed to `signInAnonymously()` rather
   than checked in the component — a check in the component is a suggestion, a
   check in GoTrue is a gate. Shipping demo mode first and adding the challenge
   later means shipping an open account factory, so these land together.

2. **An explicit "try the demo" action, never an implicit one.** The tempting
   shortcut is to have the middleware sign a visitor in anonymously when no
   session exists. Every request would then be able to mint a user — crawlers,
   link previewers, uptime checks — and the table grows from traffic the owner
   never sees. A button that the visitor presses is also a natural place to hang
   the CAPTCHA and to explain that demo data is read-only.

Rate limits belong with these (`rate_limit_email_sent`, `sign_in_sign_ups`), and
the values should be chosen deliberately rather than inherited — the default
`sign_in_sign_ups` of 30 per 5 minutes per IP is generous against a bot and tight
against a shared office NAT, which is the wrong shape for both.

---

## 7. "Not before tomorrow" is evaluated in the server's time zone

The resolve-date rule is checked twice: in the form's `<input type="date" min>`
and again in the server action. Both evaluate "tomorrow" against the **server's**
clock and zone, because that is where the rule runs — `earliestResolveDate()` is
computed in the Server Component and passed down as `minResolveDate`, not
recomputed in the browser.

That leaves a real gap at the boundary. A reader in UTC−8 and a server in
`Asia/Shanghai` disagree about which calendar day it is for up to fourteen hours,
so the earliest acceptable date can differ by one day between what the reader
believes and what the server enforces. Two failure modes, in opposite directions:

- **Server is ahead.** The reader picks what they think is tomorrow and is
  refused, with no visible reason — the date looks fine to them.
- **Server is behind.** The reader is allowed a date they consider today, and the
  claim they wrote intending "tomorrow" is already expired when they submit it.

Neither is likely to bite a single-user journal whose owner lives in the same zone
as the deployment, which is why the rule is not replaced with an explicit
timezone selector. But the boundary has to be *stated*, not hidden: the hint
under the field names the zone — `不早于明天（按服务器时区 Asia/Shanghai 计算）` —
so a reader in another zone can see the discrepancy instead of guessing at it.
`serverTimeZone()` supplies the name from `Intl` and falls back to `UTC` rather
than rendering an empty pair of parentheses.

**If this ever needed to be exact**, the fix is not a client-side check — that
would let a browser with a wrong clock define the rule. It is to store the
author's zone with the thesis and compare in that zone server-side, which is a
column on a table that cannot be altered. Worth knowing before reaching for it.

---

## 8. Cancelling can be used to hide a bad prediction

A cancelled thesis never enters the accuracy statistics. That is the correct
default — a prediction that stopped being a prediction did not come true and did
not come false, and scoring it either way would be inventing an outcome.

It is also the only incentive in the product. A thesis going badly can be
cancelled instead of settled, and the number that would have been wrong never
gets computed. Nobody has to lie; they only have to reach for the exit that
exists. This is worth stating plainly because the mechanism is invisible: the
accuracy figure stays clean, and the reason it is clean is that the evidence
against it was filed under "no longer applicable".

**Three responses, in increasing order of what they actually buy:**

1. **A required reason.** Cancelling now demands a written justification, in the
   form and again in the server action. This removes no incentive — it makes
   every use of it a permanent, countable, human-readable event. That is the
   difference between an escape hatch and an anonymous one.
2. **Nothing is quiet.** The record keeps an 已取消 badge, the reason sits in the
   timeline forever, and a cancelled thesis can never be settled afterwards —
   `cancel_thesis` is one-way. The exit cannot be used to buy time and then
   decided later.
3. **The ratio is on the page.** The analysis view must show the cancelled count
   and its share next to the resolved count (Stage 4 requires this). This is the
   only response that addresses the incentive rather than the record: if a third
   of a journal is cancelled, that *is* the finding, and it is visible without
   anyone having to be accused of anything.

**Two fixes that were deliberately rejected.**

- *Count cancelled as wrong.* Tempting, and wrong. Invalidation conditions are a
  feature: a thesis that says "sell if BTC closes below 60k" has done its job when
  that triggers, and scoring it as a failed prediction would punish exactly the
  discipline the product exists to encourage. It would also make an honest cancel
  cost the same as a dishonest one, which removes the remaining signal.
- *Remove the cancel action.* Then people write fewer predictions they are unsure
  about, which biases the sample in a way no statistic can detect. A visible
  escape hatch beats an invisible filter on what gets written.

**The residual risk, stated rather than solved.** A reader can still cancel
everything and see no accuracy number at all. The mitigation is not a rule — it is
that the analysis page shows the denominator. "0 已结算 / 12 已取消" is a more
informative statement than an empty accuracy panel pretending there is nothing to
report, and suppressing the accuracy panel below a sample threshold (§4 of the
Stage 4 requirements) makes that ratio the thing the reader sees.

---

## 9. The trade compensation can fail, and that is a known limit

`createTrade` writes twice: the fill, then the link to a thesis. They are separate
HTTP requests and cannot be one transaction, so a failed link is undone by
deleting the fill. Three ways that leaves the data wrong, in order of likelihood:

1. **The compensating delete fails too.** Network, expired token, or the row is
   gone already. The result is an orphan fill: a trade with no thesis link, which
   the reader did not ask for in that shape. The error message includes the trade
   id, but nothing retries and nothing cleans up. Trades are deletable, so the
   reader can remove it by hand — which is the entire reason this is tolerable
   rather than fatal.
2. **The delete succeeds and the response is lost.** The caller retries and gets a
   fresh fill. Correct outcome, one wasted round trip.
3. **Both writes succeed and the response is lost.** The caller retries and now
   there are two fills and two links. There is no idempotency key, so nothing
   distinguishes the retry from a genuine second purchase.

**Why not a transaction.** The honest fix is one `SECURITY DEFINER` function doing
both inserts, which is how every immutable write in this codebase works. But
`trades` and `thesis_trades` are user-editable *by design* — a fill is a fact about
the world, and a mis-typed quantity must be correctable — and the price of that
design is that they sit behind RLS rather than behind a function. PostgREST offers
no multi-statement transaction, so the choice is between this compensation and
giving up editability. For a personal journal with a handful of rows the
compensation is the better trade, and the failure it can leave behind is a stray
row that can be deleted in one click.

**What would promote this from a limit to a bug.** Anything that treats trade
counts as load-bearing: P&L, position sizing, "how often do I act on my theses".
The analysis page reports counts only, never money, and that is part of why. If
trade data ever becomes financial, this section becomes a blocker and trades move
behind a function.

---

## 10. `method="post"` on a form with a function action was not a safeguard

Stage 2 added `method="post"` to every form, to stop a native submit during the
hydration window from becoming a GET that put the typed values in the URL and
cleared the form. The intent was right; the attribute was doing nothing, and it
was actively producing a defect.

What the browser console said, once an end-to-end run was watched closely:

1. `Cannot specify a encType or method for a form that specifies a function as
   the action. React provides those automatically. They will get overridden.`
2. A hydration mismatch on every page with a form: server rendered `method="post"`,
   client rendered `method="POST"`.

`node_modules/react-dom` explains both. For `action={fn}` the server renderer
takes `method`/`encType` from `getCustomFormFields()` — overwriting whatever the
component passed — or, when there is no resumable state, sets them to `null` and
emits `action="javascript:throw new Error(...)"` instead. Neither branch keeps the
prop. The prop reached the HTML only because React wrote *its own* lowercase
`post` on the server and the client then set the property to uppercase `POST`.

Removing the attribute from the five forms whose `action` is a function cleared
both messages. The SSR output of the login form is now:

```html
<form class="flex flex-col gap-4" action="" encType="multipart/form-data" method="POST">
```

with no attribute written by us. What prevents the GET fallback is React's own
`method="POST"` plus the submit button being disabled until hydration — the
second half of the same Stage 2 requirement, which was carrying the weight all
along.

**The rule now.** Do not pass `method`, `encType` or `target` to `<form
action={fn}>`: React overrides them, and a lowercase value produces a hydration
mismatch React will not patch. Keep `method="post"` on the forms that submit
through `onSubmit` and have no `action` — four remaining in the app — because
nothing else supplies one there, and that is exactly the pre-hydration case the
attribute was meant for.

---

## Open questions for review

- **Colour convention — decided.** Red = up for `zh`, green = up otherwise;
  switched by `<html lang>` through `--signal-up` / `--signal-down`, and never the
  sole signal: every gain/loss carries a glyph (`▲`/`▼`, `+`/`-`) and the numeric
  delta. Tokens live in `src/app/globals.css`.
- **`owns_thesis` timing — decided in principle.** It is not required until demo
  mode, and demo mode and the helper ship together (§5.5). Until then the
  inline `exists` in `thesis_trades_own` is correct, and test 27 covers it.

