-- =====================================================================
--  Stage 5a — demo mode, database layer only.
--
--  Design: docs/design-notes.md §5. Tests: supabase/tests/database/demo.test.sql
--
--  The problem this migration exists for: an anonymous Supabase session is
--  issued to the `authenticated` role with a real `auth.uid()`. Every write
--  function authorises on `auth.uid()` being non-null, and every RLS policy
--  compares `user_id = auth.uid()`, so **nothing in the Stage 1 schema stops an
--  anonymous visitor from writing**. Read-only is therefore not a UI property to
--  be added later; it has to be a database fact, added here.
--
--  The second half is the opposite problem: demo rows are owned by a demo user,
--  so an anonymous visitor cannot read them either. Both directions are one
--  predicate — `can_read_thesis()` — rather than five bespoke filters.
--
--  Nothing in this file alters `theses`, `thesis_events` or `reviews`, and no
--  trigger is disabled. Demo membership lives beside the immutable tables.
-- =====================================================================

-- ---------- 1. Session predicates ------------------------------------

/**
 * Is this session anonymous?
 *
 * An anonymous Supabase user holds the `authenticated` role, so `auth.uid()` and
 * the role check both say "a real user" — the only thing that distinguishes it
 * is the `is_anonymous` claim in the JWT. Defaulting to false keeps every
 * non-supabase-auth caller (psql, migrations, pgTAP) on the normal path.
 */
create function public.is_anon() returns boolean
language sql stable as $$
  select coalesce((auth.jwt() ->> 'is_anonymous')::boolean, false)
$$;

/**
 * The fixed owner of every demo row.
 *
 * Fixed rather than generated so the dataset is identical on every machine, and
 * so tests can name it. There is deliberately no `auth.users` row behind it:
 * nothing signs in as this user, and no policy grants anything on the strength
 * of owning a row — ownership is only ever compared to `auth.uid()`.
 */
create function public.demo_user_id() returns uuid
language sql immutable as $$
  select '00000000-0000-4000-8000-0000000000d0'::uuid
$$;

-- ---------- 2. Demo registry (additive; theses is untouched) ---------

create table public.demo_theses (
  thesis_id uuid primary key references public.theses(id),
  dataset   text not null default 'portfolio',
  added_at  timestamptz not null default now()
);

alter table public.demo_theses enable row level security;

-- Membership is not a secret: it says "this row is a fixture", and the rows
-- themselves are either readable (anonymous) or filtered out by `theses` RLS
-- (everyone else). Hiding the registry would only make `thesis_with_demo`
-- impossible to implement with security_invoker.
create policy demo_theses_read on public.demo_theses
  for select to authenticated using (true);

/** Primary-key probe. Used by policies, so it must not itself be subject to RLS. */
create function public.is_demo_thesis(p_thesis_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.demo_theses d where d.thesis_id = p_thesis_id)
$$;

/**
 * The single read predicate: "may this session read this thesis?"
 *
 *   own row                                  → yes
 *   demo row, and the session is anonymous   → yes
 *   demo row, registered session             → no
 *   someone else's row                       → no
 *
 * SECURITY DEFINER because it must see rows the caller cannot — that is what
 * makes it the security boundary for `theses`, `thesis_events`, `reviews`,
 * `verify_thesis` and `demo_attempt_tamper` all at once. It must stay a pure
 * boolean with no write path and no side effects.
 *
 * The `is_anon()` guard is the load-bearing half. Without it a registered user
 * would see demo rows mixed into their own list, and demo fixtures would enter
 * their accuracy statistics — wrong numbers, not merely unlabelled ones.
 */
create function public.can_read_thesis(p_thesis_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.theses t
    where t.id = p_thesis_id
      and (
        t.user_id = auth.uid()
        or (public.is_anon() and public.is_demo_thesis(t.id))
      )
  )
$$;

/**
 * Ownership, independent of what the caller can *see*.
 *
 * `thesis_trades_own` used to inline `exists (select 1 from theses …)`. Once
 * `theses` RLS grows a demo branch, that subquery answers "can I see it" rather
 * than "do I own it", and an anonymous session can see demo rows. The policy
 * below therefore calls this instead (design-notes §5.5).
 */
create function public.owns_thesis(p_thesis_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.theses t where t.id = p_thesis_id and t.user_id = auth.uid()
  )
$$;

-- ---------- 3. Read policies: one predicate, four surfaces ------------

alter policy theses_select_own on public.theses
  using (public.can_read_thesis(id));

alter policy events_select_own on public.thesis_events
  using (public.can_read_thesis(thesis_id));

alter policy reviews_select_own on public.reviews
  using (public.can_read_thesis(thesis_id));

-- Trades are user-editable, so they are guarded by RLS rather than by a
-- function. There is no demo branch here on purpose: demo trades are part of the
-- fixture and nobody writes to them. Anonymous sessions get nothing at all.
alter policy trades_own on public.trades
  using (user_id = auth.uid() and not public.is_anon())
  with check (user_id = auth.uid() and not public.is_anon());

alter policy thesis_trades_own on public.thesis_trades
  using (user_id = auth.uid() and not public.is_anon())
  with check (
    user_id = auth.uid()
    and not public.is_anon()
    and public.owns_thesis(thesis_id)
    and exists (select 1 from public.trades r where r.id = trade_id and r.user_id = auth.uid())
  );

-- ---------- 4. The five write functions refuse anonymous sessions -----

/**
 * Read-only demo mode, enforced where it cannot be argued with.
 *
 * `auth.uid()` is non-null for an anonymous session, so the existing identity
 * checks pass. Each function gains one guard immediately after them: 55000, the
 * same code the state rules use, with a message that names the reason rather
 * than the symptom.
 *
 * This is not cosmetic. Theses are immutable: a row written by an anonymous
 * session could never be deleted, including by the owner of the database,
 * without disabling the trigger that is the whole point of the design
 * (design-notes §5.9.3).
 */
create or replace function public.submit_thesis(
  p_asset_symbol            text,
  p_market                  text,
  p_claim                   text,
  p_probability             int,
  p_resolve_at              timestamptz,
  p_thesis_text             text,
  p_direction               text    default null,
  p_bull_case               text    default null,
  p_bear_case               text    default null,
  p_invalidation_conditions jsonb   default '[]'::jsonb,
  p_target_price            numeric default null,
  p_target_currency         text    default null,
  p_initial_price           numeric default null,
  p_initial_price_source    text    default null,
  p_initial_price_at        timestamptz default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  v   public.theses;
begin
  if uid is null then
    raise exception 'authentication required' using errcode = '28000';
  end if;
  if public.is_anon() then
    raise exception 'demo mode is read-only: anonymous sessions cannot submit a thesis'
      using errcode = '55000';
  end if;

  v.id := gen_random_uuid();
  v.user_id := uid;
  v.asset_symbol := p_asset_symbol;
  v.market := p_market;
  v.claim := p_claim;
  v.probability := p_probability;
  v.resolve_at := p_resolve_at;
  v.direction := p_direction;
  v.thesis_text := p_thesis_text;
  v.bull_case := p_bull_case;
  v.bear_case := p_bear_case;
  v.invalidation_conditions := coalesce(p_invalidation_conditions, '[]'::jsonb);
  v.target_price := p_target_price;
  v.target_currency := p_target_currency;
  v.initial_price := p_initial_price;
  v.initial_price_source := p_initial_price_source;
  v.initial_price_at := p_initial_price_at;
  v.submitted_at := now();
  v.content_hash := 'pending';
  v.content_hash := public.thesis_hash(v);

  insert into public.theses select v.*;
  insert into public.thesis_events (thesis_id, user_id, event_type, payload)
    values (v.id, uid, 'created', jsonb_build_object('content_hash', v.content_hash));

  return v.id;
end $$;

create or replace function public.append_update(
  p_thesis_id       uuid,
  p_update_text     text,
  p_new_probability int  default null,
  p_reason          text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  st  text;
  eid uuid;
begin
  if uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if public.is_anon() then
    raise exception 'demo mode is read-only: anonymous sessions cannot append an update'
      using errcode = '55000';
  end if;
  select status into st from public.thesis_current where id = p_thesis_id and user_id = uid;
  if st is null then raise exception 'thesis not found' using errcode = 'P0002'; end if;
  if st not in ('active','pending_resolution') then
    raise exception 'cannot update a thesis in status %', st using errcode = '55000';
  end if;
  if p_update_text is null or length(trim(p_update_text)) = 0 then
    raise exception 'update text required' using errcode = '22023';
  end if;
  if p_new_probability is not null and p_new_probability not between 1 and 99 then
    raise exception 'probability must be between 1 and 99' using errcode = '22023';
  end if;

  insert into public.thesis_events (thesis_id, user_id, event_type, payload)
  values (p_thesis_id, uid, 'updated', jsonb_build_object(
    'update_text', p_update_text,
    'new_probability', p_new_probability,
    'reason', p_reason))
  returning id into eid;
  return eid;
end $$;

create or replace function public.resolve_thesis(
  p_thesis_id        uuid,
  p_outcome          boolean,
  p_resolution_price numeric default null,
  p_note             text    default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  st  text;
  eid uuid;
begin
  if uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if public.is_anon() then
    raise exception 'demo mode is read-only: anonymous sessions cannot resolve a thesis'
      using errcode = '55000';
  end if;
  if p_outcome is null then raise exception 'outcome required' using errcode = '22023'; end if;
  select status into st from public.thesis_current where id = p_thesis_id and user_id = uid;
  if st is null then raise exception 'thesis not found' using errcode = 'P0002'; end if;
  if st not in ('active','pending_resolution') then
    raise exception 'cannot resolve a thesis in status %', st using errcode = '55000';
  end if;

  insert into public.thesis_events (thesis_id, user_id, event_type, payload)
  values (p_thesis_id, uid, 'resolved', jsonb_build_object(
    'outcome', p_outcome,
    'resolution_price', p_resolution_price,
    'note', p_note))
  returning id into eid;
  return eid;
end $$;

create or replace function public.cancel_thesis(p_thesis_id uuid, p_reason text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  st  text;
  eid uuid;
begin
  if uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if public.is_anon() then
    raise exception 'demo mode is read-only: anonymous sessions cannot cancel a thesis'
      using errcode = '55000';
  end if;
  select status into st from public.thesis_current where id = p_thesis_id and user_id = uid;
  if st is null then raise exception 'thesis not found' using errcode = 'P0002'; end if;
  if st not in ('active','pending_resolution') then
    raise exception 'cannot cancel a thesis in status %', st using errcode = '55000';
  end if;
  insert into public.thesis_events (thesis_id, user_id, event_type, payload)
  values (p_thesis_id, uid, 'cancelled', jsonb_build_object('reason', p_reason))
  returning id into eid;
  return eid;
end $$;

create or replace function public.submit_review(
  p_thesis_id          uuid,
  p_thesis_regret      int  default null,
  p_timing_regret      int  default null,
  p_position_regret    int  default null,
  p_execution_regret   int  default null,
  p_opportunity_regret int  default null,
  p_main_reason        text default null,
  p_lesson             text default null,
  p_redo_plan          text default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  st  text;
  rid uuid;
begin
  if uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if public.is_anon() then
    raise exception 'demo mode is read-only: anonymous sessions cannot submit a review'
      using errcode = '55000';
  end if;
  select status into st from public.thesis_current where id = p_thesis_id and user_id = uid;
  if st is null then raise exception 'thesis not found' using errcode = 'P0002'; end if;
  if st <> 'resolved' then
    raise exception 'a review requires a resolved thesis (current status: %)', st
      using errcode = '55000';
  end if;

  insert into public.reviews (thesis_id, user_id, thesis_regret, timing_regret,
      position_regret, execution_regret, opportunity_regret, main_reason, lesson, redo_plan)
  values (p_thesis_id, uid, p_thesis_regret, p_timing_regret, p_position_regret,
      p_execution_regret, p_opportunity_regret, p_main_reason, p_lesson, p_redo_plan)
  returning id into rid;

  insert into public.thesis_events (thesis_id, user_id, event_type, payload)
  values (p_thesis_id, uid, 'reviewed', jsonb_build_object('review_id', rid));
  return rid;
end $$;

-- ---------- 5. Integrity functions open up to demo readers ------------

/**
 * Recompute the hash and compare. Widened to `can_read_thesis`, not to everyone.
 *
 * A registered user asking about a demo thesis still gets `not_found` (P0002) —
 * which is what test 7 of design-notes §5.10 asserts, and what keeps the widening
 * from becoming "the integrity check is public".
 */
create or replace function public.verify_thesis(p_thesis_id uuid)
returns table (is_valid boolean, stored_hash text, recomputed_hash text)
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  t   public.theses;
begin
  if uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if not public.can_read_thesis(p_thesis_id) then
    raise exception 'thesis not found' using errcode = 'P0002';
  end if;
  select * into t from public.theses where id = p_thesis_id;
  return query select (t.content_hash = public.thesis_hash(t)), t.content_hash, public.thesis_hash(t);
end $$;

/**
 * Try to tamper, report what the database said.
 *
 * The permission check widens; the write does not. The UPDATE below still hits
 * `theses_immutable` and still raises 23000, and the handler only turns the
 * exception into a string. Being refused as a non-owner is the more convincing
 * demo of the freeze, not a weaker one (design-notes §5.7).
 */
create or replace function public.demo_attempt_tamper(p_thesis_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if not public.can_read_thesis(p_thesis_id) then
    raise exception 'thesis not found' using errcode = 'P0002';
  end if;
  begin
    update public.theses set probability = 99 where id = p_thesis_id;
    return 'UNEXPECTED: update succeeded';
  exception when others then
    return 'REJECTED by database: ' || sqlerrm;
  end;
end $$;

-- ---------- 6. seed_thesis: the only way to write a backdated row -----

/**
 * Same shape as `submit_thesis`, except `submitted_at` is a parameter.
 *
 * Not a flag on the public function: a `p_backdate boolean` would be passable by
 * every caller, and the freeze timestamp would stop meaning anything. This
 * function has **no** execute grant to any application role, so it is reachable
 * only from a migration running as the database owner.
 *
 * The hash is computed from the finished row — including the backdated
 * `submitted_at` — by `thesis_hash()`, the same function the write path uses. A
 * demo row that failed `verify_thesis()` would make the integrity screen report
 * the fixtures as tampered, which is the opposite of what that screen exists to
 * demonstrate.
 *
 * Every event is stamped with an explicit `created_at` for the same reason: a
 * thesis "submitted in March" whose timeline says "just now" reads as a broken
 * detail page. Events are inserted in chronological order so that `seq` — which
 * `thesis_current` uses to pick the latest update — agrees with the timestamps.
 */
create function public.seed_thesis(
  p_asset_symbol         text,
  p_market               text,
  p_claim                text,
  p_probability          int,
  p_submitted_at         timestamptz,
  p_resolve_at           timestamptz,
  p_thesis_text          text,
  p_direction            text    default null,
  p_bull_case            text    default null,
  p_bear_case            text    default null,
  p_target_price         numeric default null,
  p_target_currency      text    default null,
  p_initial_price        numeric default null,
  p_initial_price_source text    default null,
  p_initial_price_at     timestamptz default null,
  p_update_probability   int     default null,
  p_update_at            timestamptz default null,
  p_update_text          text    default null,
  p_outcome              boolean default null,
  p_resolved_at          timestamptz default null,
  p_resolution_price     numeric default null,
  p_resolution_note      text    default null,
  p_cancelled_at         timestamptz default null,
  p_cancel_reason        text    default null,
  p_review               jsonb   default null,
  p_reviewed_at          timestamptz default null
) returns uuid
language plpgsql security definer set search_path = public as $$
declare
  v   public.theses;
  rid uuid;
begin
  -- The timeline has to be internally consistent or the fixture is a lie that
  -- the tests would then have to work around.
  if p_submitted_at is null then
    raise exception 'seed_thesis: submitted_at is required' using errcode = '22023';
  end if;
  if p_resolve_at <= p_submitted_at then
    raise exception 'seed_thesis: resolve_at must follow submitted_at' using errcode = '22023';
  end if;
  if (p_outcome is null) <> (p_resolved_at is null) then
    raise exception 'seed_thesis: outcome and resolved_at must be given together'
      using errcode = '22023';
  end if;
  if p_cancelled_at is not null and p_resolved_at is not null then
    raise exception 'seed_thesis: a thesis ends either resolved or cancelled, not both'
      using errcode = '22023';
  end if;
  if p_resolved_at is not null and p_resolved_at <= p_submitted_at then
    raise exception 'seed_thesis: resolved_at must follow submitted_at' using errcode = '22023';
  end if;
  if p_cancelled_at is not null and p_cancelled_at <= p_submitted_at then
    raise exception 'seed_thesis: cancelled_at must follow submitted_at' using errcode = '22023';
  end if;
  if (p_update_probability is null) <> (p_update_at is null) then
    raise exception 'seed_thesis: update probability and update time go together'
      using errcode = '22023';
  end if;
  if p_update_at is not null and p_update_at <= p_submitted_at then
    raise exception 'seed_thesis: update_at must follow submitted_at' using errcode = '22023';
  end if;
  if p_review is not null and p_resolved_at is null then
    raise exception 'seed_thesis: a review requires a resolved thesis' using errcode = '22023';
  end if;

  v.id := gen_random_uuid();
  v.user_id := public.demo_user_id();
  v.asset_symbol := p_asset_symbol;
  v.market := p_market;
  v.claim := p_claim;
  v.probability := p_probability;
  v.resolve_at := p_resolve_at;
  v.direction := p_direction;
  v.thesis_text := p_thesis_text;
  v.bull_case := p_bull_case;
  v.bear_case := p_bear_case;
  v.invalidation_conditions := '[]'::jsonb;
  v.target_price := p_target_price;
  v.target_currency := p_target_currency;
  v.initial_price := p_initial_price;
  v.initial_price_source := p_initial_price_source;
  v.initial_price_at := p_initial_price_at;
  v.submitted_at := p_submitted_at;
  v.content_hash := 'pending';
  v.content_hash := public.thesis_hash(v);

  insert into public.theses select v.*;

  insert into public.thesis_events (thesis_id, user_id, event_type, payload, created_at)
  values (v.id, v.user_id, 'created',
          jsonb_build_object('content_hash', v.content_hash), p_submitted_at);

  if p_update_at is not null then
    insert into public.thesis_events (thesis_id, user_id, event_type, payload, created_at)
    values (v.id, v.user_id, 'updated', jsonb_build_object(
      'update_text', p_update_text,
      'new_probability', p_update_probability,
      'reason', null), p_update_at);
  end if;

  if p_resolved_at is not null then
    insert into public.thesis_events (thesis_id, user_id, event_type, payload, created_at)
    values (v.id, v.user_id, 'resolved', jsonb_build_object(
      'outcome', p_outcome,
      'resolution_price', p_resolution_price,
      'note', p_resolution_note), p_resolved_at);
  end if;

  if p_cancelled_at is not null then
    insert into public.thesis_events (thesis_id, user_id, event_type, payload, created_at)
    values (v.id, v.user_id, 'cancelled', jsonb_build_object('reason', p_cancel_reason),
            p_cancelled_at);
  end if;

  if p_review is not null then
    insert into public.reviews (
      thesis_id, user_id, thesis_regret, timing_regret, position_regret,
      execution_regret, opportunity_regret, main_reason, lesson, redo_plan, created_at)
    values (
      v.id, v.user_id,
      (p_review ->> 'thesis_regret')::smallint,
      (p_review ->> 'timing_regret')::smallint,
      (p_review ->> 'position_regret')::smallint,
      (p_review ->> 'execution_regret')::smallint,
      (p_review ->> 'opportunity_regret')::smallint,
      p_review ->> 'main_reason',
      p_review ->> 'lesson',
      p_review ->> 'redo_plan',
      coalesce(p_reviewed_at, p_resolved_at))
    returning id into rid;

    insert into public.thesis_events (thesis_id, user_id, event_type, payload, created_at)
    values (v.id, v.user_id, 'reviewed', jsonb_build_object('review_id', rid),
            coalesce(p_reviewed_at, p_resolved_at));
  end if;

  return v.id;
end $$;

-- `create function` grants EXECUTE to PUBLIC implicitly, and PUBLIC includes
-- `anon` and `authenticated`. Revoking from PUBLIC is what actually closes this:
-- the two named roles never held a grant of their own.
revoke execute on function public.seed_thesis(
  text, text, text, int, timestamptz, timestamptz, text, text, text, text, numeric, text,
  numeric, text, timestamptz, int, timestamptz, text, boolean, timestamptz, numeric, text,
  timestamptz, text, jsonb, timestamptz)
from public, anon, authenticated;

-- ---------- 7. Grants ----------

-- Policies run as the invoking role, so every predicate they call needs EXECUTE.
-- EXECUTE stays revoked from `anon`: demo visibility is a property of the
-- *session*, and an anonymous session already holds `authenticated`.
grant execute on function public.is_anon()             to authenticated;
grant execute on function public.is_demo_thesis(uuid)  to authenticated;
grant execute on function public.can_read_thesis(uuid) to authenticated;
grant execute on function public.owns_thesis(uuid)     to authenticated;

grant select on public.demo_theses to authenticated;

-- ---------- 8. The demo-facing view ----------

/**
 * `thesis_current` plus one boolean. A new view rather than a rewritten one:
 * `is_demo` cannot be a column on `theses`, because that table is immutable and
 * cannot be altered.
 *
 * `security_invoker` is not optional. Without it the view would run as its
 * owner and hand every caller the whole table, sidestepping RLS entirely.
 */
create view public.thesis_with_demo with (security_invoker = true) as
select c.*, (d.thesis_id is not null) as is_demo
from public.thesis_current c
left join public.demo_theses d on d.thesis_id = c.id;

grant select on public.thesis_with_demo to authenticated;

-- =====================================================================
--  9. The dataset.
--
--  Deliberately not a model portfolio. Twenty-six settlements that are largely
--  right would teach a visitor nothing about calibration, so the distribution is
--  the point. What the numbers actually come out to:
--
--    26 settled        15 right, 11 wrong  (57.7%)
--    mean probability  66.2%
--    Brier (initial)   0.2107 — better than the 0.25 always-say-50% baseline,
--                      which is exactly the interesting case: the record is
--                      mildly overconfident rather than either lucky or magic.
--    p ≥ 85, wrong     3   — the expensive kind of mistake
--    p ≤ 45, right     1   — the one that was talked out of
--
--  Four were settled before their resolve date (marked, and counted separately
--  by the analysis page), twelve carry a review with scores that are neither all
--  zeros nor all tens, and every claim is prefixed 示例 so no visitor can mistake
--  the fixture for a real record.
--
--  These figures are recomputed after `supabase db reset` and are not decorative:
--  a fixture that drifts away from them is a fixture whose story is now a lie.
-- =====================================================================

do $$
declare
  r      record;
  tid    uuid;
  -- idx → thesis id, filled as rows go in. The trade section at the end needs to
  -- point at "the thesis I seeded as #3"; looking it up by claim text would make
  -- the fixture break the moment a claim is reworded, and rewordings are exactly
  -- what a fixture gets.
  seeded uuid[] := '{}';
begin
  for r in
    select * from (values
      -- idx, symbol, market, claim, p, submitted_ago, resolve_ago, resolved_ago, outcome, note, review, new_p, updated_ago
      -- All three day counts are "how long ago", so a *larger* resolved_ago means
      -- an *earlier* resolved_at. Early settlement is therefore resolved_ago >
      -- resolve_ago, not the other way round — the sign that is easy to flip,
      -- and which is asserted by the test file.
      ( 1,'BTC','CRYPTO','[示例] BTC 在 2026-06-30 收盘价高于 80,000 美元', 85, 150, 120, 118, true,
        '实际收盘 81,240 美元，判断成立。',
        '{"thesis_regret":2,"timing_regret":4,"position_regret":3,"main_reason":"趋势和资金面同时成立","lesson":"拿住的时间比预期长"}'::jsonb,
        null, null),
      ( 2,'ETH','CRYPTO','[示例] ETH 在 2026-05-31 前突破 4,000 美元', 90, 148, 120, 119, false,
        '最高只到 3,610 美元，未突破。',
        '{"thesis_regret":8,"timing_regret":6,"main_reason":"把叙事强度当成了资金流入","lesson":"高置信度不等于高把握"}'::jsonb,
        70, 130),
      ( 3,'NVDA','US','[示例] NVDA 在 2026 年一季度财报后一周内上涨超过 8%', 80, 145, 110, 108, true,
        '财报后一周上涨 11.3%。',
        '{"thesis_regret":3,"timing_regret":2,"main_reason":"算力需求超预期","lesson":"财报前建仓的时点可以更早"}'::jsonb,
        null, null),
      ( 4,'TSLA','US','[示例] TSLA 在 2026-04-30 前重回 300 美元上方', 55, 142, 110, 109, false,
        '最高 268 美元。', null, null, null),
      ( 5,'600519','CN','[示例] 贵州茅台 2025 年报毛利率仍高于 91%', 70, 140, 105, 104, true,
        '年报毛利率 91.6%。', null, null, null),
      ( 6,'AAPL','US','[示例] AAPL 在 2026 年上半年跑赢纳斯达克 100 指数', 92, 138, 100, 99, false,
        '跑输 6.4 个百分点。',
        '{"thesis_regret":9,"timing_regret":7,"execution_regret":5,"main_reason":"低估了硬件周期的拖累","lesson":"对大盘股的相对强弱给太高的概率"}'::jsonb,
        null, null),
      ( 7,'SOL','CRYPTO','[示例] SOL 在 2026-05-15 前站上 200 美元', 45, 135, 100, 102, true,
        '提前两天站上 208 美元后结算。',
        '{"thesis_regret":1,"timing_regret":6,"main_reason":"链上活跃度先于价格改善","lesson":"低估了自己的判断，45% 给低了"}'::jsonb,
        null, null),
      ( 8,'300750','CN','[示例] 宁德时代 2026 年中报营收同比正增长', 75, 132, 95, 93, true,
        '同比增长 9.2%。', null, null, null),
      ( 9,'MSFT','US','[示例] MSFT 在 2026-03-31 前宣布新的回购计划', 65, 130, 95, 94, false,
        '未宣布。',
        '{"thesis_regret":6,"timing_regret":5,"main_reason":"把管理层惯例当成了确定性","lesson":"公司行为类预测要看历史节奏"}'::jsonb,
        null, null),
      (10,'BTC','CRYPTO','[示例] BTC 在 2026 年 4 月创出历史新高', 88, 128, 90, 89, false,
        '距前高仍有 12%。', null, null, null),
      (11,'ETH','CRYPTO','[示例] ETH 质押率在 2026 年一季度末超过 30%', 60, 125, 88, 87, true,
        '质押率 30.8%。', null, null, null),
      (12,'NVDA','US','[示例] NVDA 在 2026 财年数据中心收入同比翻倍', 95, 122, 85, 84, true,
        '同比增长 112%。',
        '{"thesis_regret":1,"timing_regret":1,"position_regret":8,"main_reason":"产业趋势判断正确","lesson":"看到了但仓位下得太轻"}'::jsonb,
        null, null),
      (13,'SPY','US','[示例] 标普 500 在 2026 年 3 月出现超过 5% 的回撤', 50, 120, 80, 84, true,
        '最大回撤 6.1%。',
        '{"thesis_regret":2,"timing_regret":3,"main_reason":"估值和拥挤度同时偏高","lesson":"50% 的判断也不该因为是少数派就放弃"}'::jsonb,
        null, null),
      (14,'601318','CN','[示例] 中国平安 2026 年一季度新业务价值同比正增长', 35, 118, 78, 77, false,
        '同比下降 2.1%。', null, null, null),
      (15,'TSLA','US','[示例] TSLA 在 2026 年 5 月交付量高于 45 万辆', 82, 115, 75, 74, true,
        '交付 47.2 万辆。',
        '{"thesis_regret":3,"timing_regret":4,"main_reason":"降价刺激了交付","lesson":"需求弹性比想象的大"}'::jsonb,
        null, null),
      (16,'BTC','CRYPTO','[示例] BTC 在 2026 年 2 月跌破 60,000 美元', 30, 112, 72, 70, false,
        '最低 62,400 美元。', null, 50, 85),
      (17,'SOL','CRYPTO','[示例] SOL 在 2026 年 6 月前重回前二十市值', 78, 110, 70, 76, true,
        '四月中重回前二十，提前结算。',
        '{"thesis_regret":1,"timing_regret":2,"main_reason":"生态复苏快于预期","lesson":"提前结算的判断也需要写清依据"}'::jsonb,
        null, null),
      (18,'AAPL','US','[示例] AAPL 在 2026 年 WWDC 后一个月内上涨', 68, 108, 68, 66, true,
        '一个月上涨 4.8%。', null, null, null),
      (19,'ETH','CRYPTO','[示例] ETH 在 2026 年一季度跌破 2,000 美元', 25, 105, 65, 64, false,
        '最低 2,180 美元。', null, null, null),
      (20,'MSFT','US','[示例] MSFT 在 2026 财年资本开支同比增速超过 30%', 90, 102, 62, 61, true,
        '增速 34%。',
        '{"thesis_regret":2,"timing_regret":1,"main_reason":"AI 基建投入继续加速","lesson":"支出端比收入端更容易预判"}'::jsonb,
        null, null),
      (21,'000858','CN','[示例] 五粮液 2026 年一季度营收同比正增长', 58, 100, 60, 59, false,
        '同比下降 1.4%。', null, null, null),
      (22,'NVDA','US','[示例] NVDA 在 2026 年 6 月前完成一次拆股', 72, 98, 58, 57, true,
        '五月宣布并执行拆股。', null, null, null),
      (23,'BTC','CRYPTO','[示例] BTC 在 2026 年 5 月前站上 110,000 美元', 40, 95, 55, 70, false,
        '提前结算：判定前提已失效。',
        '{"thesis_regret":7,"timing_regret":9,"main_reason":"在震荡区间里提前下结论","lesson":"没到结算日就不要用日内波动改判"}'::jsonb,
        null, null),
      (24,'SPY','US','[示例] 标普 500 2026 年上半年收涨', 84, 92, 52, 51, true,
        '上半年上涨 7.9%。', null, null, null),
      (25,'SOL','CRYPTO','[示例] SOL 在 2026 年 6 月前 ETF 申请获受理', 65, 90, 50, 49, true,
        '申请进入受理流程。', null, null, null),
      (26,'601318','CN','[示例] 中国平安 2026 年中报分红率高于 30%', 45, 88, 48, 47, false,
        '分红率 28.5%。', null, null, null)
    ) as t(idx, symbol, market, claim, prob, submitted_ago, resolve_ago, resolved_ago,
           outcome, note, review, new_p, updated_ago)
  loop
    tid := public.seed_thesis(
      p_asset_symbol  => r.symbol,
      p_market        => r.market,
      p_claim         => r.claim,
      p_probability   => r.prob,
      p_submitted_at  => now() - make_interval(days => r.submitted_ago),
      p_resolve_at    => now() - make_interval(days => r.resolve_ago),
      p_thesis_text   => '[示例] 这条记录用于演示产品如何工作，不构成任何建议。',
      p_update_probability => r.new_p,
      p_update_at     => case when r.updated_ago is null then null
                              else now() - make_interval(days => r.updated_ago) end,
      p_update_text   => case when r.updated_ago is null then null
                              else '[示例] 根据新的资金面数据调整了概率。' end,
      p_outcome       => r.outcome,
      p_resolved_at   => now() - make_interval(days => r.resolved_ago),
      p_resolution_note => r.note,
      p_review        => r.review,
      p_reviewed_at   => case when r.review is null then null
                              else now() - make_interval(days => r.resolved_ago) + interval '2 days' end
    );

    insert into public.demo_theses (thesis_id) values (tid);
    seeded[r.idx] := tid;
  end loop;

  -- Still open: four running, two past their date with nothing recorded.
  for r in
    select * from (values
      (27,'ARKK','US','[示例] ARKK 在 2027 年一季度跑赢标普 500', 60, 20, -40),
      (28,'BTC','CRYPTO','[示例] BTC 在 2027 年前站上 150,000 美元', 70, 15, -45),
      (29,'ETH','CRYPTO','[示例] ETH 在 2026 年底前突破 5,000 美元', 55, 10, -20),
      (30,'NVDA','US','[示例] NVDA 在 2027 财年一季度毛利率高于 70%', 75, 5, -60),
      -- overdue: the resolve date has passed and nothing was recorded
      (31,'SOL','CRYPTO','[示例] SOL 在 2026 年 11 月前站上 250 美元', 65, 60, 8),
      (32,'600519','CN','[示例] 贵州茅台 2026 年中报营收同比正增长', 80, 55, 3)
    ) as t(idx, symbol, market, claim, prob, submitted_ago, resolve_ago)  -- negative = future
  loop
    tid := public.seed_thesis(
      p_asset_symbol => r.symbol,
      p_market       => r.market,
      p_claim        => r.claim,
      p_probability  => r.prob,
      p_submitted_at => now() - make_interval(days => r.submitted_ago),
      p_resolve_at   => now() - make_interval(days => r.resolve_ago),
      p_thesis_text  => '[示例] 这条记录用于演示产品如何工作，不构成任何建议。'
    );
    insert into public.demo_theses (thesis_id) values (tid);
    seeded[r.idx] := tid;
  end loop;

  -- Cancelled: the escape hatch, shown with its reason attached.
  for r in
    select * from (values
      (33,'TSLA','US','[示例] TSLA 在 2026 年 9 月前发布 Robotaxi 服务', 60, 70, 30, 40,
       '公司口径变化，原命题的判定标准不再清晰'),
      (34,'BTC','CRYPTO','[示例] BTC 在 2026 年 8 月前进入长期持有者净增仓阶段', 45, 50, 20, 25,
       '链上口径调整，数据源前后不可比')
    ) as t(idx, symbol, market, claim, prob, submitted_ago, resolve_ago, cancelled_ago, reason)
  loop
    tid := public.seed_thesis(
      p_asset_symbol => r.symbol,
      p_market       => r.market,
      p_claim        => r.claim,
      p_probability  => r.prob,
      p_submitted_at => now() - make_interval(days => r.submitted_ago),
      p_resolve_at   => now() - make_interval(days => r.resolve_ago),
      p_thesis_text  => '[示例] 这条记录用于演示产品如何工作，不构成任何建议。',
      p_cancelled_at => now() - make_interval(days => r.cancelled_ago),
      p_cancel_reason => r.reason
    );
    insert into public.demo_theses (thesis_id) values (tid);
    seeded[r.idx] := tid;
  end loop;

  -- A few fills, so the trade counters have something to count. Two are left
  -- unlinked on purpose: "not every fill comes from a thesis" is part of the
  -- product's honest state, and the analysis page reports both numbers.
  for r in
    select * from (values
      ('BTC','buy', 0.5, 62000, 'USDT', 145, 1),
      ('ETH','buy', 5,   2800,  'USDT', 143, 2),
      ('NVDA','buy', 10,  118,   'USD',  140, 3),
      ('SPL','buy', 40,   145,   'USDT', 132, null),
      ('600519','buy', 10, 1520, 'CNY',  138, 5),
      ('AAPL','sell', 20,  195,  'USD',  100, null)
    ) as t(symbol, side, qty, price, currency, traded_ago, link_idx)
  loop
    insert into public.trades (user_id, asset_symbol, side, quantity, price, fees, currency,
                               traded_at, broker, notes)
    values (public.demo_user_id(), r.symbol, r.side, r.qty, r.price, 0, r.currency,
            now() - make_interval(days => r.traded_ago), '[示例] 演示数据',
            '[示例] 演示数据，不是真实成交。')
    returning id into tid;

    if r.link_idx is not null then
      if seeded[r.link_idx] is null then
        raise exception 'seed: trade links to thesis #% which was never seeded', r.link_idx
          using errcode = '22023';
      end if;
      insert into public.thesis_trades (thesis_id, trade_id, user_id)
      values (seeded[r.link_idx], tid, public.demo_user_id());
    end if;
  end loop;
end $$;
