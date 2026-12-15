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
 *
 * Only the exact JSON value `true` counts. Anything else — a missing claim, a
 * string "true", a number, a null — is a registered/normal session rather than
 * a demo visitor. A session whose identity cannot be read is never treated as
 * anonymous, because the anonymous branch is the one that opens up demo rows.
 * (`->` rather than `->>` keeps a malformed claim from raising a cast error in
 * the middle of a policy evaluation.)
 */
create function public.is_anon() returns boolean
language sql stable as $$
  select coalesce((auth.jwt() -> 'is_anonymous') = to_jsonb(true), false)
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

/**
 * Read predicate for trades, and its `thesis_trades` counterpart.
 *
 * Same shape as `can_read_thesis`:
 *
 *   own row (registered session only)    → yes
 *   demo row, anonymous session          → yes
 *   demo row, registered session         → no
 *   someone else's row                   → no
 *
 * "Is demo" is "user_id = demo_user_id()" — a property stored in the row, not a
 * flag the client supplies. `can_read_trade` is SECURITY DEFINER, both so it
 * can see past `trades` RLS and so `demo_user_id()` is reached only from an
 * owner-privileged function and never needs an application-role grant (and
 * therefore never becomes a client-callable RPC).
 *
 * These are read-only predicates. Every write to `trades` and `thesis_trades`
 * is still decided by the `trades_own` / `thesis_trades_own` ALL policies,
 * whose USING and WITH CHECK both require `not is_anon()`. The demo policies
 * below are SELECT-only, so an anonymous session can read the fixture and do
 * nothing else to it.
 */
create function public.can_read_trade(p_trade_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.trades t
    where t.id = p_trade_id
      and (
        (not public.is_anon() and t.user_id = auth.uid())
        or (public.is_anon() and t.user_id = public.demo_user_id())
      )
  )
$$;

/**
 * `thesis_trades` variant: the link itself must belong to the reader, or be a
 * demo link whose thesis is registered as demo **and** whose trade belongs to
 * the demo user. The extra joins are defence in depth — a link row cannot turn
 * into a side door to a registered user's trade or thesis.
 */
create function public.can_read_thesis_trade(p_thesis_id uuid, p_trade_id uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1
    from public.thesis_trades tt
    join public.trades t on t.id = tt.trade_id
    where tt.thesis_id = p_thesis_id
      and tt.trade_id = p_trade_id
      and (
        (
          not public.is_anon()
          and tt.user_id = auth.uid()
          and t.user_id = auth.uid()
        )
        or (
          public.is_anon()
          and tt.user_id = public.demo_user_id()
          and t.user_id = public.demo_user_id()
          and public.is_demo_thesis(tt.thesis_id)
        )
      )
  )
$$;

-- ---------- 3. Read policies: one predicate, four surfaces ------------

alter policy theses_select_own on public.theses
  using (public.can_read_thesis(id));

alter policy events_select_own on public.thesis_events
  using (public.can_read_thesis(thesis_id));

alter policy reviews_select_own on public.reviews
  using (public.can_read_thesis(thesis_id));

-- Trades are user-editable, so writes stay guarded by the ALL policies below
-- (USING and WITH CHECK both require `not is_anon()`). Reads get one extra,
-- SELECT-only policy each: an anonymous session may read the demo user's
-- trades and demo links, through the two SECURITY DEFINER predicates above.
-- A registered session never satisfies the demo branch (`can_read_trade`
-- checks `is_anon()`), so demo rows stay invisible to it — and the own-row
-- branch still requires `user_id = auth.uid()`.
alter policy trades_own on public.trades
  using (user_id = auth.uid() and not public.is_anon())
  with check (user_id = auth.uid() and not public.is_anon());

create policy trades_demo_read on public.trades
  for select to authenticated
  using (public.can_read_trade(id));

alter policy thesis_trades_own on public.thesis_trades
  using (user_id = auth.uid() and not public.is_anon())
  with check (
    user_id = auth.uid()
    and not public.is_anon()
    and public.owns_thesis(thesis_id)
    and exists (select 1 from public.trades r where r.id = trade_id and r.user_id = auth.uid())
  );

create policy thesis_trades_demo_read on public.thesis_trades
  for select to authenticated
  using (public.can_read_thesis_trade(thesis_id, trade_id));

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
  if p_reviewed_at is not null and p_review is null then
    raise exception 'seed_thesis: reviewed_at requires a review' using errcode = '22023';
  end if;
  if p_reviewed_at is not null and p_reviewed_at < p_resolved_at then
    raise exception 'seed_thesis: reviewed_at must not precede resolved_at' using errcode = '22023';
  end if;
  -- The event log is append-only and read in seq order, so the closing event
  -- cannot be stamped earlier than an event that precedes it.
  if p_update_at is not null and p_resolved_at is not null and p_update_at >= p_resolved_at then
    raise exception 'seed_thesis: update_at must precede resolved_at' using errcode = '22023';
  end if;
  if p_update_at is not null and p_cancelled_at is not null and p_update_at >= p_cancelled_at then
    raise exception 'seed_thesis: update_at must precede cancelled_at' using errcode = '22023';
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
-- `anon` and `authenticated`. Revoking from PUBLIC is what actually closes this;
-- the named roles only ever held explicit or default-privilege grants, and
-- service_role is included too: seeding is a migration-owner operation, not a
-- backend API operation, so no application role is left holding EXECUTE.
revoke execute on function public.seed_thesis(
  text, text, text, int, timestamptz, timestamptz, text, text, text, text, numeric, text,
  numeric, text, timestamptz, int, timestamptz, text, boolean, timestamptz, numeric, text,
  timestamptz, text, jsonb, timestamptz)
from public, anon, authenticated, service_role;

-- ---------- 7. Grants ----------
--
-- Policies run as the invoking role, so every predicate a policy calls needs
-- EXECUTE for that role. `authenticated` is the only application role that
-- evaluates them (every policy is `to authenticated`), so it is the only one
-- that keeps EXECUTE on the four thesis predicates and the two trade
-- predicates. PUBLIC is revoked explicitly: `create function` grants EXECUTE to
-- PUBLIC by default, and PUBLIC includes anon — which is how the first version
-- left all five helpers reachable over RPC (Medium-1).
--
-- `demo_user_id()` is different: no policy calls it, and no client has any
-- reason to. It is only ever called from inside the SECURITY DEFINER functions
-- above and from the seed DO block, both of which run as the owner. It keeps no
-- application grant at all, so PostgREST has nothing to expose, and the fixed
-- owner id is not an RPC.
revoke execute on function public.is_anon()             from public, anon, authenticated, service_role;
revoke execute on function public.is_demo_thesis(uuid)  from public, anon, authenticated, service_role;
revoke execute on function public.can_read_thesis(uuid) from public, anon, authenticated, service_role;
revoke execute on function public.owns_thesis(uuid)     from public, anon, authenticated, service_role;
revoke execute on function public.demo_user_id()        from public, anon, authenticated, service_role;
revoke execute on function public.can_read_trade(uuid)  from public, anon, authenticated, service_role;
revoke execute on function public.can_read_thesis_trade(uuid, uuid)
  from public, anon, authenticated, service_role;

grant execute on function public.is_anon()             to authenticated;
grant execute on function public.is_demo_thesis(uuid)  to authenticated;
grant execute on function public.can_read_thesis(uuid) to authenticated;
grant execute on function public.owns_thesis(uuid)     to authenticated;
grant execute on function public.can_read_trade(uuid)  to authenticated;
grant execute on function public.can_read_thesis_trade(uuid, uuid) to authenticated;

-- The Stage 1 internals kept the implicit PUBLIC grant `create function`
-- bestows, which also made them reachable over RPC (as anon, no less). They are
-- called only from the SECURITY DEFINER write/verify functions, from the seed
-- block and from the immutability triggers — all of which run as the owner (or
-- as the trigger, which does not consult EXECUTE at fire time) — so no
-- application role needs a grant on any of them.
revoke execute on function public.thesis_canonical(public.theses)
  from public, anon, authenticated, service_role;
revoke execute on function public.thesis_hash(public.theses)
  from public, anon, authenticated, service_role;
revoke execute on function public.forbid_mutation()
  from public, anon, authenticated, service_role;

-- Supabase's default privileges grant ALL on new public objects to anon,
-- authenticated and service_role. RLS would still filter the rows, but the
-- grant itself is wider than the boundary the product draws: anon has no
-- legitimate access to any of these surfaces at all, and `demo_theses` is a
-- registry, not a user-writable table. Reduce all three to SELECT for
-- authenticated, nothing for anon/PUBLIC. (thesis_current is included because
-- it carries the same default grant; the app reads it as authenticated.)
revoke all on table public.demo_theses from public, anon, authenticated;
grant select on table public.demo_theses to authenticated;

revoke all on table public.thesis_current from public, anon, authenticated;
grant select on table public.thesis_current to authenticated;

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

-- Same least-privilege cleanup as the two surfaces above: default privileges
-- grant ALL to every API role on a new view, and RLS/security_invoker is not a
-- substitute for the table grant itself being minimal.
revoke all on table public.thesis_with_demo from public, anon, authenticated;
grant select on table public.thesis_with_demo to authenticated;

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
--  Three were settled before their resolve date — the ones whose note says
--  「提前」 — twelve carry a review, and every claim is prefixed 示例 so no
--  visitor can mistake the fixture for a real record.
--
--  ── Timeline (Medium-3). Every timestamp below is an absolute UTC instant,
--  not `now() - N days`: a fixture whose dates move on every `db reset` is not
--  a history, and it will contradict any date written in its own claim. The
--  rules the rows obey (asserted in demo.test.sql / remediation.test.sql):
--
--    resolve_at   23:59 UTC on the date the claim can be decided — the date
--                 named in the claim, or the day the named report/data is out.
--    submitted_at 09:00 UTC on a date strictly before resolve_at.
--    resolved_at  06:00 UTC the next day for an on-time settlement.
--    early        resolved_at is before resolve_at, and the note says 「提前」.
--    updated_at   12:00 UTC, between submitted_at and the closing event.
--    reviewed_at  two days after resolved_at, never before it.
--
--  submitted_at < resolve_at                         (every row)
--  resolved_at >= resolve_at                         (unless the note says 提前)
--  resolved_at <  resolve_at                         (iff the note says 提前)
--  reviewed_at >= resolved_at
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
  -- Dates are carried as `date` and lifted to UTC instants (fixed wall-clock
  -- times, see the header) in the seed_thesis() calls, so the time-of-day
  -- convention lives in one place.
  for r in
    select * from (values
      -- idx, symbol, market, claim, p, submitted_on, resolve_on, resolved_on, outcome, note, review, new_p, updated_on
      ( 1,'BTC','CRYPTO','[示例] BTC 在 2026-06-30 收盘价高于 80,000 美元', 85,
        date '2026-04-12', date '2026-06-30', date '2026-07-01', true,
        '实际收盘 81,240 美元，判断成立。',
        '{"thesis_regret":2,"timing_regret":4,"position_regret":3,"main_reason":"趋势和资金面同时成立","lesson":"拿住的时间比预期长"}'::jsonb,
        null, null),
      ( 2,'ETH','CRYPTO','[示例] ETH 在 2026-05-31 前突破 4,000 美元', 90,
        date '2026-03-18', date '2026-05-31', date '2026-06-01', false,
        '最高只到 3,610 美元，未突破。',
        '{"thesis_regret":8,"timing_regret":6,"main_reason":"把叙事强度当成了资金流入","lesson":"高置信度不等于高把握"}'::jsonb,
        70, date '2026-04-20'),
      ( 3,'NVDA','US','[示例] NVDA 在 2026 年一季度财报后一周内上涨超过 8%', 80,
        date '2026-05-15', date '2026-06-03', date '2026-06-04', true,
        '财报后一周上涨 11.3%。',
        '{"thesis_regret":3,"timing_regret":2,"main_reason":"算力需求超预期","lesson":"财报前建仓的时点可以更早"}'::jsonb,
        null, null),
      ( 4,'TSLA','US','[示例] TSLA 在 2026-04-30 前重回 300 美元上方', 55,
        date '2026-02-10', date '2026-04-30', date '2026-05-01', false,
        '最高 268 美元。', null, null, null),
      ( 5,'600519','CN','[示例] 贵州茅台 2025 年报毛利率仍高于 91%', 70,
        date '2026-01-20', date '2026-03-31', date '2026-04-01', true,
        '年报毛利率 91.6%。', null, null, null),
      ( 6,'AAPL','US','[示例] AAPL 在 2026 年上半年跑赢纳斯达克 100 指数', 92,
        date '2026-03-25', date '2026-06-30', date '2026-07-01', false,
        '跑输 6.4 个百分点。',
        '{"thesis_regret":9,"timing_regret":7,"execution_regret":5,"main_reason":"低估了硬件周期的拖累","lesson":"对大盘股的相对强弱给太高的概率"}'::jsonb,
        null, null),
      ( 7,'SOL','CRYPTO','[示例] SOL 在 2026-05-15 前站上 200 美元', 45,
        date '2026-04-01', date '2026-05-15', date '2026-05-13', true,
        '提前两天站上 208 美元后结算。',
        '{"thesis_regret":1,"timing_regret":6,"main_reason":"链上活跃度先于价格改善","lesson":"低估了自己的判断，45% 给低了"}'::jsonb,
        null, null),
      ( 8,'300750','CN','[示例] 宁德时代 2026 年中报营收同比正增长', 75,
        date '2026-06-20', date '2026-08-31', date '2026-09-01', true,
        '同比增长 9.2%。', null, null, null),
      ( 9,'MSFT','US','[示例] MSFT 在 2026-03-31 前宣布新的回购计划', 65,
        date '2026-02-05', date '2026-03-31', date '2026-04-01', false,
        '未宣布。',
        '{"thesis_regret":6,"timing_regret":5,"main_reason":"把管理层惯例当成了确定性","lesson":"公司行为类预测要看历史节奏"}'::jsonb,
        null, null),
      (10,'BTC','CRYPTO','[示例] BTC 在 2026 年 4 月创出历史新高', 88,
        date '2026-03-02', date '2026-04-30', date '2026-05-01', false,
        '距前高仍有 12%。', null, null, null),
      (11,'ETH','CRYPTO','[示例] ETH 质押率在 2026 年一季度末超过 30%', 60,
        date '2026-02-15', date '2026-03-31', date '2026-04-01', true,
        '质押率 30.8%。', null, null, null),
      (12,'NVDA','US','[示例] NVDA 在 2026 财年数据中心收入同比翻倍', 95,
        date '2025-12-05', date '2026-02-28', date '2026-03-01', true,
        '同比增长 112%。',
        '{"thesis_regret":1,"timing_regret":1,"position_regret":8,"main_reason":"产业趋势判断正确","lesson":"看到了但仓位下得太轻"}'::jsonb,
        null, null),
      (13,'SPY','US','[示例] 标普 500 在 2026 年 3 月出现超过 5% 的回撤', 50,
        date '2026-01-15', date '2026-03-31', date '2026-04-01', true,
        '最大回撤 6.1%。',
        '{"thesis_regret":2,"timing_regret":3,"main_reason":"估值和拥挤度同时偏高","lesson":"50% 的判断也不该因为是少数派就放弃"}'::jsonb,
        null, null),
      (14,'601318','CN','[示例] 中国平安 2026 年一季度新业务价值同比正增长', 35,
        date '2026-03-10', date '2026-04-30', date '2026-05-01', false,
        '同比下降 2.1%。', null, null, null),
      (15,'TSLA','US','[示例] TSLA 在 2026 年 5 月交付量高于 45 万辆', 82,
        date '2026-04-25', date '2026-06-02', date '2026-06-03', true,
        '交付 47.2 万辆。',
        '{"thesis_regret":3,"timing_regret":4,"main_reason":"降价刺激了交付","lesson":"需求弹性比想象的大"}'::jsonb,
        null, null),
      (16,'BTC','CRYPTO','[示例] BTC 在 2026 年 2 月跌破 60,000 美元', 30,
        date '2025-12-20', date '2026-02-28', date '2026-03-01', false,
        '最低 62,400 美元。', null, 50, date '2026-02-10'),
      (17,'SOL','CRYPTO','[示例] SOL 在 2026 年 6 月前重回前二十市值', 78,
        date '2026-02-25', date '2026-05-31', date '2026-04-20', true,
        '四月中重回前二十，提前结算。',
        '{"thesis_regret":1,"timing_regret":2,"main_reason":"生态复苏快于预期","lesson":"提前结算的判断也需要写清依据"}'::jsonb,
        null, null),
      (18,'AAPL','US','[示例] AAPL 在 2026 年 WWDC 后一个月内上涨', 68,
        date '2026-05-20', date '2026-07-08', date '2026-07-09', true,
        '一个月上涨 4.8%。', null, null, null),
      (19,'ETH','CRYPTO','[示例] ETH 在 2026 年一季度跌破 2,000 美元', 25,
        date '2026-01-10', date '2026-03-31', date '2026-04-01', false,
        '最低 2,180 美元。', null, null, null),
      (20,'MSFT','US','[示例] MSFT 在 2026 财年资本开支同比增速超过 30%', 90,
        date '2026-05-15', date '2026-07-31', date '2026-08-01', true,
        '增速 34%。',
        '{"thesis_regret":2,"timing_regret":1,"main_reason":"AI 基建投入继续加速","lesson":"支出端比收入端更容易预判"}'::jsonb,
        null, null),
      (21,'000858','CN','[示例] 五粮液 2026 年一季度营收同比正增长', 58,
        date '2026-03-05', date '2026-04-30', date '2026-05-01', false,
        '同比下降 1.4%。', null, null, null),
      (22,'NVDA','US','[示例] NVDA 在 2026 年 6 月前完成一次拆股', 72,
        date '2026-03-10', date '2026-05-31', date '2026-06-01', true,
        '五月宣布并执行拆股。', null, null, null),
      (23,'BTC','CRYPTO','[示例] BTC 在 2026 年 5 月前站上 110,000 美元', 40,
        date '2026-01-20', date '2026-04-30', date '2026-04-10', false,
        '提前结算：判定前提已失效。',
        '{"thesis_regret":7,"timing_regret":9,"main_reason":"在震荡区间里提前下结论","lesson":"没到结算日就不要用日内波动改判"}'::jsonb,
        null, null),
      (24,'SPY','US','[示例] 标普 500 2026 年上半年收涨', 84,
        date '2026-03-01', date '2026-06-30', date '2026-07-01', true,
        '上半年上涨 7.9%。', null, null, null),
      (25,'SOL','CRYPTO','[示例] SOL 在 2026 年 6 月前 ETF 申请获受理', 65,
        date '2026-02-20', date '2026-05-31', date '2026-06-01', true,
        '申请进入受理流程。', null, null, null),
      (26,'601318','CN','[示例] 中国平安 2026 年中报分红率高于 30%', 45,
        date '2026-06-10', date '2026-08-31', date '2026-09-01', false,
        '分红率 28.5%。', null, null, null)
    ) as t(idx, symbol, market, claim, prob, submitted_on, resolve_on, resolved_on,
           outcome, note, review, new_p, updated_on)
  loop
    tid := public.seed_thesis(
      p_asset_symbol  => r.symbol,
      p_market        => r.market,
      p_claim         => r.claim,
      p_probability   => r.prob,
      p_submitted_at  => (r.submitted_on + time '09:00') at time zone 'UTC',
      p_resolve_at    => (r.resolve_on   + time '23:59') at time zone 'UTC',
      p_thesis_text   => '[示例] 这条记录用于演示产品如何工作，不构成任何建议。',
      p_update_probability => r.new_p,
      p_update_at     => case when r.updated_on is null then null
                              else (r.updated_on + time '12:00') at time zone 'UTC' end,
      p_update_text   => case when r.updated_on is null then null
                              else '[示例] 根据新的资金面数据调整了概率。' end,
      p_outcome       => r.outcome,
      p_resolved_at   => (r.resolved_on + time '06:00') at time zone 'UTC',
      p_resolution_note => r.note,
      p_review        => r.review,
      p_reviewed_at   => case when r.review is null then null
                              else (r.resolved_on + time '06:00') at time zone 'UTC'
                                   + interval '2 days' end
    );

    insert into public.demo_theses (thesis_id, added_at)
      values (tid, timestamptz '2026-12-01 00:00:00+00');
    seeded[r.idx] := tid;
  end loop;

  -- Still open: four running, two past their date with nothing recorded.
  for r in
    select * from (values
      (27,'ARKK','US','[示例] ARKK 在 2027 年一季度跑赢标普 500', 60,
        date '2026-10-15', date '2027-03-31'),
      (28,'BTC','CRYPTO','[示例] BTC 在 2027 年前站上 150,000 美元', 70,
        date '2026-09-01', date '2026-12-31'),
      (29,'ETH','CRYPTO','[示例] ETH 在 2026 年底前突破 5,000 美元', 55,
        date '2026-10-01', date '2026-12-31'),
      (30,'NVDA','US','[示例] NVDA 在 2027 财年一季度毛利率高于 70%', 75,
        date '2026-11-20', date '2027-05-31'),
      -- overdue: the resolve date has passed and nothing was recorded
      (31,'SOL','CRYPTO','[示例] SOL 在 2026 年 11 月前站上 250 美元', 65,
        date '2026-08-01', date '2026-11-30'),
      (32,'600519','CN','[示例] 贵州茅台 2026 年中报营收同比正增长', 80,
        date '2026-06-15', date '2026-08-31')
    ) as t(idx, symbol, market, claim, prob, submitted_on, resolve_on)
  loop
    tid := public.seed_thesis(
      p_asset_symbol => r.symbol,
      p_market       => r.market,
      p_claim        => r.claim,
      p_probability  => r.prob,
      p_submitted_at => (r.submitted_on + time '09:00') at time zone 'UTC',
      p_resolve_at   => (r.resolve_on   + time '23:59') at time zone 'UTC',
      p_thesis_text  => '[示例] 这条记录用于演示产品如何工作，不构成任何建议。'
    );
    insert into public.demo_theses (thesis_id, added_at)
      values (tid, timestamptz '2026-12-01 00:00:00+00');
    seeded[r.idx] := tid;
  end loop;

  -- Cancelled: the escape hatch, shown with its reason attached.
  for r in
    select * from (values
      (33,'TSLA','US','[示例] TSLA 在 2026 年 9 月前发布 Robotaxi 服务', 60,
        date '2026-04-10', date '2026-08-31', date '2026-07-15',
        '公司口径变化，原命题的判定标准不再清晰'),
      (34,'BTC','CRYPTO','[示例] BTC 在 2026 年 8 月前进入长期持有者净增仓阶段', 45,
        date '2026-04-05', date '2026-07-31', date '2026-06-20',
        '链上口径调整，数据源前后不可比')
    ) as t(idx, symbol, market, claim, prob, submitted_on, resolve_on, cancelled_on, reason)
  loop
    tid := public.seed_thesis(
      p_asset_symbol => r.symbol,
      p_market       => r.market,
      p_claim        => r.claim,
      p_probability  => r.prob,
      p_submitted_at => (r.submitted_on + time '09:00') at time zone 'UTC',
      p_resolve_at   => (r.resolve_on   + time '23:59') at time zone 'UTC',
      p_thesis_text  => '[示例] 这条记录用于演示产品如何工作，不构成任何建议。',
      p_cancelled_at => (r.cancelled_on + time '06:00') at time zone 'UTC',
      p_cancel_reason => r.reason
    );
    insert into public.demo_theses (thesis_id, added_at)
      values (tid, timestamptz '2026-12-01 00:00:00+00');
    seeded[r.idx] := tid;
  end loop;

  -- A few fills, so the trade counters have something to count. Two are left
  -- unlinked on purpose: "not every fill comes from a thesis" is part of the
  -- product's honest state, and the analysis page reports both numbers.
  -- Each linked fill is dated after its thesis was submitted and before it was
  -- decided, so the trade can plausibly have followed the thesis.
  for r in
    select * from (values
      ('BTC','buy', 0.5, 62000, 'USDT', date '2026-04-15', 1),
      ('ETH','buy', 5,   2800,  'USDT', date '2026-03-20', 2),
      ('NVDA','buy', 10,  118,   'USD',  date '2026-05-18', 3),
      ('SPL','buy', 40,   145,   'USDT', date '2026-06-10', null),
      ('600519','buy', 10, 1520, 'CNY',  date '2026-01-22', 5),
      ('AAPL','sell', 20,  195,  'USD',  date '2026-07-15', null)
    ) as t(symbol, side, qty, price, currency, traded_on, link_idx)
  loop
    insert into public.trades (user_id, asset_symbol, side, quantity, price, fees, currency,
                               traded_at, broker, notes)
    values (public.demo_user_id(), r.symbol, r.side, r.qty, r.price, 0, r.currency,
            (r.traded_on + time '14:00') at time zone 'UTC', '[示例] 演示数据',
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
