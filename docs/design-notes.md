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

## Open questions for review

- **Colour convention for gain/loss.** Chinese market convention is red = up,
  green = down; the Western financial-product look implied by the design
  direction is the inverse. The trade journal needs a decision, and it should be
  a token (`--color-gain`, `--color-loss`) so it can be flipped in one place.
- **Whether `thesis_trades` should have an ownership helper now.** The coupling in
  note 4 is harmless today and cheap to fix. It is a judgement call whether to
  fix it before it can bite.
