-- =====================================================================
-- MARKET MIND · Migration 001 · Core schema
-- Principle: the frozen thesis is an immutable snapshot; everything that
-- happens afterwards is an append-only event. Status is DERIVED, never stored.
--
-- Hash canonicalisation (v1):
--   canonical JSON = jsonb_build_object(...) over the fields listed in
--   thesis_canonical(); jsonb has a deterministic key order. Timestamps are
--   rendered as UTC ISO-8601 with microseconds. numeric values keep the
--   scale they were stored with. hash = hex(sha256(utf8(canonical::text))).
--   The hash is computed ONLY inside submit_thesis(), never by the client.
-- =====================================================================

-- ---------- 1. Tables ------------------------------------------------

create table public.theses (
  id                      uuid primary key,
  user_id                 uuid not null,
  asset_symbol            text not null check (length(trim(asset_symbol)) > 0),
  market                  text not null check (market in ('US','CN','CRYPTO','OTHER')),
  -- settleable proposition + probability (core of the prediction)
  claim                   text not null check (length(trim(claim)) > 0),
  probability             smallint not null check (probability between 1 and 99),
  resolve_at              timestamptz not null,
  -- narrative (not used in statistics)
  direction               text check (direction in ('bullish','bearish','neutral')),
  thesis_text             text not null check (length(trim(thesis_text)) > 0),
  bull_case               text,
  bear_case               text,
  invalidation_conditions jsonb not null default '[]'::jsonb,
  target_price            numeric,
  target_currency         text,
  -- manual market snapshot at submission time
  initial_price           numeric,
  initial_price_source    text,
  initial_price_at        timestamptz,
  submitted_at            timestamptz not null,
  content_hash            text not null,
  constraint resolve_after_submit check (resolve_at > submitted_at)
);
create index theses_user_submitted_idx on public.theses (user_id, submitted_at desc);

create table public.thesis_events (
  id          uuid primary key default gen_random_uuid(),
  seq         bigint generated always as identity,
  thesis_id   uuid not null references public.theses(id),
  user_id     uuid not null,
  event_type  text not null check (event_type in
                ('created','updated','evidence_added','resolved','cancelled','reviewed')),
  payload     jsonb not null default '{}'::jsonb,
  created_at  timestamptz not null default now()
);
create index thesis_events_thesis_idx on public.thesis_events (thesis_id, seq);
-- each of these may happen at most once per thesis (also protects against races)
create unique index thesis_events_once_idx on public.thesis_events (thesis_id, event_type)
  where event_type in ('created','resolved','cancelled','reviewed');

create table public.reviews (
  id                  uuid primary key default gen_random_uuid(),
  thesis_id           uuid not null unique references public.theses(id),
  user_id             uuid not null,
  thesis_regret       smallint check (thesis_regret between 0 and 10),
  timing_regret       smallint check (timing_regret between 0 and 10),
  position_regret     smallint check (position_regret between 0 and 10),
  execution_regret    smallint check (execution_regret between 0 and 10),
  opportunity_regret  smallint check (opportunity_regret between 0 and 10),
  main_reason         text,
  lesson              text,
  redo_plan           text,
  created_at          timestamptz not null default now()
);

-- Trades are editable (simplified for the MVP): one row = one fill.
create table public.trades (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null default auth.uid(),
  asset_symbol  text not null,
  side          text not null check (side in ('buy','sell','short','cover')),
  quantity      numeric not null check (quantity > 0),
  price         numeric not null check (price >= 0),
  fees          numeric not null default 0 check (fees >= 0),
  currency      text not null,
  traded_at     timestamptz not null,
  broker        text,
  notes         text,
  created_at    timestamptz not null default now()
);
create index trades_user_time_idx on public.trades (user_id, traded_at desc);

create table public.thesis_trades (
  thesis_id   uuid not null references public.theses(id),
  trade_id    uuid not null references public.trades(id) on delete cascade,
  user_id     uuid not null default auth.uid(),
  created_at  timestamptz not null default now(),
  primary key (thesis_id, trade_id)
);

-- ---------- 2. Immutability triggers ---------------------------------

create function public.forbid_mutation() returns trigger
language plpgsql as $$
begin
  raise exception '% on % is not allowed: this table is immutable / append-only',
    tg_op, tg_table_name
    using errcode = 'integrity_constraint_violation';  -- SQLSTATE 23000
end $$;

create trigger theses_immutable
  before update or delete on public.theses
  for each row execute function public.forbid_mutation();
create trigger theses_no_truncate
  before truncate on public.theses
  for each statement execute function public.forbid_mutation();

create trigger thesis_events_immutable
  before update or delete on public.thesis_events
  for each row execute function public.forbid_mutation();
create trigger thesis_events_no_truncate
  before truncate on public.thesis_events
  for each statement execute function public.forbid_mutation();

create trigger reviews_immutable
  before update or delete on public.reviews
  for each row execute function public.forbid_mutation();
create trigger reviews_no_truncate
  before truncate on public.reviews
  for each statement execute function public.forbid_mutation();

-- ---------- 3. Canonical form + hash ---------------------------------

create function public.thesis_canonical(t public.theses) returns jsonb
language sql stable as $$
  select jsonb_build_object(
    'v', 1,
    'id', t.id,
    'user_id', t.user_id,
    'asset_symbol', t.asset_symbol,
    'market', t.market,
    'claim', t.claim,
    'probability', t.probability,
    'resolve_at', to_char(t.resolve_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'direction', t.direction,
    'thesis_text', t.thesis_text,
    'bull_case', t.bull_case,
    'bear_case', t.bear_case,
    'invalidation_conditions', t.invalidation_conditions,
    'target_price', t.target_price,
    'target_currency', t.target_currency,
    'initial_price', t.initial_price,
    'initial_price_source', t.initial_price_source,
    'initial_price_at', to_char(t.initial_price_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'),
    'submitted_at', to_char(t.submitted_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')
  )
$$;

create function public.thesis_hash(t public.theses) returns text
language sql stable as $$
  select encode(sha256(convert_to(public.thesis_canonical(t)::text, 'UTF8')), 'hex')
$$;

-- ---------- 4. Derived current state (view) --------------------------

create view public.thesis_current with (security_invoker = true) as
select
  t.id, t.user_id, t.asset_symbol, t.market, t.claim,
  t.probability                                   as initial_probability,
  coalesce(u.new_probability, t.probability)      as current_probability,
  t.resolve_at, t.submitted_at,
  r.outcome, r.resolution_price, r.resolved_at,
  case
    when c.thesis_id  is not null then 'cancelled'
    when rv.thesis_id is not null then 'reviewed'
    when r.thesis_id  is not null then 'resolved'
    when t.resolve_at <= now()    then 'pending_resolution'
    else 'active'
  end                                             as status
from public.theses t
left join lateral (
  select (e.payload->>'new_probability')::smallint as new_probability
  from public.thesis_events e
  where e.thesis_id = t.id and e.event_type = 'updated'
    and e.payload->>'new_probability' is not null
  order by e.seq desc limit 1
) u on true
left join lateral (
  select e.thesis_id,
         (e.payload->>'outcome')::boolean          as outcome,
         (e.payload->>'resolution_price')::numeric as resolution_price,
         e.created_at                              as resolved_at
  from public.thesis_events e
  where e.thesis_id = t.id and e.event_type = 'resolved'
  order by e.seq desc limit 1
) r on true
left join lateral (
  select e.thesis_id from public.thesis_events e
  where e.thesis_id = t.id and e.event_type = 'cancelled' limit 1
) c on true
left join public.reviews rv on rv.thesis_id = t.id;

-- ---------- 5. Write functions (the ONLY write path) ------------------

create function public.submit_thesis(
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

  insert into public.theses select v.*;   -- check constraints validate everything
  insert into public.thesis_events (thesis_id, user_id, event_type, payload)
    values (v.id, uid, 'created', jsonb_build_object('content_hash', v.content_hash));

  return v.id;
end $$;

create function public.append_update(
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

create function public.resolve_thesis(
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

create function public.cancel_thesis(p_thesis_id uuid, p_reason text default null)
returns uuid
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  st  text;
  eid uuid;
begin
  if uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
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

create function public.submit_review(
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

-- Integrity check: recompute the hash and compare with the stored one.
create function public.verify_thesis(p_thesis_id uuid)
returns table (is_valid boolean, stored_hash text, recomputed_hash text)
language plpgsql security definer set search_path = public as $$
declare
  uid uuid := auth.uid();
  t   public.theses;
begin
  if uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  select * into t from public.theses where id = p_thesis_id and user_id = uid;
  if not found then raise exception 'thesis not found' using errcode = 'P0002'; end if;
  return query select (t.content_hash = public.thesis_hash(t)), t.content_hash, public.thesis_hash(t);
end $$;

-- Portfolio demo: tries to tamper with a thesis and reports what the database said.
create function public.demo_attempt_tamper(p_thesis_id uuid) returns text
language plpgsql security definer set search_path = public as $$
declare uid uuid := auth.uid();
begin
  if uid is null then raise exception 'authentication required' using errcode = '28000'; end if;
  if not exists (select 1 from public.theses where id = p_thesis_id and user_id = uid) then
    raise exception 'thesis not found' using errcode = 'P0002';
  end if;
  begin
    update public.theses set probability = 99 where id = p_thesis_id;
    return 'UNEXPECTED: update succeeded';
  exception when others then
    return 'REJECTED by database: ' || sqlerrm;
  end;
end $$;

-- ---------- 6. Row Level Security + grants ---------------------------

alter table public.theses        enable row level security;
alter table public.thesis_events enable row level security;
alter table public.reviews       enable row level security;
alter table public.trades        enable row level security;
alter table public.thesis_trades enable row level security;

create policy theses_select_own on public.theses
  for select to authenticated using (user_id = auth.uid());
create policy events_select_own on public.thesis_events
  for select to authenticated using (user_id = auth.uid());
create policy reviews_select_own on public.reviews
  for select to authenticated using (user_id = auth.uid());

create policy trades_own on public.trades
  for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy thesis_trades_own on public.thesis_trades
  for all to authenticated
  using (user_id = auth.uid())
  with check (
    user_id = auth.uid()
    and exists (select 1 from public.theses t where t.id = thesis_id and t.user_id = auth.uid())
    and exists (select 1 from public.trades  r where r.id = trade_id  and r.user_id = auth.uid())
  );

-- Immutable tables: read-only for app roles. All writes go through functions.
revoke all on public.theses, public.thesis_events, public.reviews from anon, authenticated;
grant select on public.theses, public.thesis_events, public.reviews to authenticated;
grant select on public.thesis_current to authenticated;

revoke all on public.trades, public.thesis_trades from anon;
grant select, insert, update, delete on public.trades, public.thesis_trades to authenticated;

-- Function execution: authenticated only
do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname in ('submit_thesis','append_update','resolve_thesis','cancel_thesis',
                        'submit_review','verify_thesis','demo_attempt_tamper')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated', f.sig);
  end loop;
end $$;
