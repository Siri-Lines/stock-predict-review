-- Run with: supabase test db
--
-- Stage 5a Remediation. Covers what the first demo.test.sql did not:
--   * function / table ACLs (Medium-1, Low-1, Low-2) — asserted against
--     pg_proc / has_function_privilege / aclexplode, and exercised as the bare
--     `anon` role;
--   * anonymous read of the six demo trades and four thesis-trades links
--     (Medium-2), plus the negative side for registered users and the bare anon;
--   * write attempts (INSERT / UPDATE / DELETE) followed by a check of the final
--     database state, not just the error code;
--   * forged user_id / cross-user link attacks;
--   * missing and malformed `is_anonymous` claims (Low-8);
--   * the fixed demo timeline: pinned claim→deadline table, settlement rules,
--     review ordering, and fixed UTC wall-clock times (Medium-3, Low-7).
--
-- Principals, as in demo.test.sql:
--   bare anon                       = `set local role anon`, no JWT claims
--   anonymous session               = `authenticated` + {"is_anonymous": true}
--   registered session              = `authenticated`, no is_anonymous claim
--   owner (postgres)                = `reset role`, what a migration runs as
--
-- NOTE: expected count lives in plan() below. pgTAP will print "planned N, ran
-- M" if it drifts; the number is not there to be bumped silently.
begin;
select plan(86);

-- ===== fixtures (owner) ===============================================
reset role;
select set_config('request.jwt.claims', '', true);

select set_config('test.demo_user', public.demo_user_id()::text, true);
select set_config('test.demo_thesis',
  (select d.thesis_id::text
   from public.demo_theses d
   join public.reviews r on r.thesis_id = d.thesis_id
   order by d.thesis_id
   limit 1), true);
select set_config('test.demo_trade',
  (select id::text from public.trades
   where user_id = public.demo_user_id() order by traded_at, id limit 1), true);
select set_config('test.demo_trade_price',
  (select price::text from public.trades
   where id = current_setting('test.demo_trade')::uuid), true);
select set_config('test.demo_trade_last',
  (select id::text from public.trades
   where user_id = public.demo_user_id() order by traded_at desc, id desc limit 1), true);
select set_config('test.demo_link_thesis',
  (select thesis_id::text from public.thesis_trades
   where user_id = public.demo_user_id() order by thesis_id, trade_id limit 1), true);
select set_config('test.demo_link_trade',
  (select trade_id::text from public.thesis_trades
   where user_id = public.demo_user_id() order by thesis_id, trade_id limit 1), true);

select ok(
  current_setting('test.demo_thesis', true) is not null
  and current_setting('test.demo_trade', true) is not null
  and current_setting('test.demo_link_thesis', true) is not null,
  'fixture: demo thesis with review, demo trade and demo link all exist');

-- ===== A. ACLs: read from the catalog, not from the migration text =====
select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (array['is_anon','is_demo_thesis','can_read_thesis','owns_thesis',
                                 'can_read_trade','can_read_thesis_trade'])),
  6, 'ACL: all six policy predicates exist');

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (array['is_anon','is_demo_thesis','can_read_thesis','owns_thesis',
                                 'can_read_trade','can_read_thesis_trade'])
     and has_function_privilege('anon', p.oid, 'execute')),
  0, 'ACL: anon cannot execute any policy predicate');

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (array['is_anon','is_demo_thesis','can_read_thesis','owns_thesis',
                                 'can_read_trade','can_read_thesis_trade'])
     and has_function_privilege('service_role', p.oid, 'execute')),
  0, 'ACL: service_role cannot execute any policy predicate');

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (array['is_anon','is_demo_thesis','can_read_thesis','owns_thesis',
                                 'can_read_trade','can_read_thesis_trade'])
     and exists (select 1 from aclexplode(coalesce(p.proacl, '{}'::aclitem[])) a
                 where a.grantee = 0 and a.privilege_type = 'EXECUTE')),
  0, 'ACL: PUBLIC holds no EXECUTE on any policy predicate');

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (array['is_anon','is_demo_thesis','can_read_thesis','owns_thesis',
                                 'can_read_trade','can_read_thesis_trade'])
     and not has_function_privilege('authenticated', p.oid, 'execute')),
  0, 'ACL: authenticated can execute every policy predicate');

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'demo_user_id'
     and (has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('authenticated', p.oid, 'execute')
          or has_function_privilege('service_role', p.oid, 'execute')
          or exists (select 1 from aclexplode(coalesce(p.proacl, '{}'::aclitem[])) a
                     where a.grantee = 0 and a.privilege_type = 'EXECUTE'))),
  0, 'ACL: demo_user_id is executable by no application role and not by PUBLIC');

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname = 'seed_thesis'
     and (has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('authenticated', p.oid, 'execute')
          or has_function_privilege('service_role', p.oid, 'execute')
          or exists (select 1 from aclexplode(coalesce(p.proacl, '{}'::aclitem[])) a
                     where a.grantee = 0 and a.privilege_type = 'EXECUTE'))),
  0, 'ACL: seed_thesis is executable by no application role and not by PUBLIC');

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = any (array['thesis_hash','thesis_canonical','forbid_mutation'])
     and (has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('authenticated', p.oid, 'execute')
          or has_function_privilege('service_role', p.oid, 'execute')
          or exists (select 1 from aclexplode(coalesce(p.proacl, '{}'::aclitem[])) a
                     where a.grantee = 0 and a.privilege_type = 'EXECUTE'))),
  0, 'ACL: internal helpers (hash, canonical, trigger) are executable by no API role and not by PUBLIC');

select is(
  (select count(*)::int
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.prosecdef
     and not exists (select 1 from unnest(coalesce(p.proconfig, '{}'::text[])) c
                     where c like 'search_path=%')),
  0, 'ACL: every SECURITY DEFINER function pins search_path');

select is(
  has_table_privilege('anon', 'public.demo_theses', 'select')
  or has_table_privilege('anon', 'public.thesis_with_demo', 'select')
  or has_table_privilege('anon', 'public.thesis_current', 'select'),
  false, 'ACL: anon holds no SELECT on the demo registry or either view');

select is(
  has_table_privilege('authenticated', 'public.demo_theses', 'insert')
  or has_table_privilege('authenticated', 'public.demo_theses', 'update')
  or has_table_privilege('authenticated', 'public.demo_theses', 'delete')
  or has_table_privilege('authenticated', 'public.thesis_with_demo', 'insert')
  or has_table_privilege('authenticated', 'public.thesis_with_demo', 'update')
  or has_table_privilege('authenticated', 'public.thesis_with_demo', 'delete'),
  false, 'ACL: authenticated has only SELECT on demo_theses and thesis_with_demo');

select is(
  has_table_privilege('authenticated', 'public.demo_theses', 'select')
  and has_table_privilege('authenticated', 'public.thesis_with_demo', 'select')
  and has_table_privilege('authenticated', 'public.thesis_current', 'select'),
  true, 'ACL: authenticated keeps SELECT on the demo surfaces it legitimately reads');

-- ---- bare anon role: no JWT at all ----
reset role;
select set_config('request.jwt.claims', '', true);
set local role anon;

select throws_ok(
  $$select public.demo_user_id()$$,
  '42501', null, 'ACL: the bare anon role cannot call demo_user_id');

select throws_ok(
  $$select public.can_read_thesis(gen_random_uuid())$$,
  '42501', null, 'ACL: the bare anon role cannot call a policy predicate');

select throws_ok(
  $$select count(*) from public.demo_theses$$,
  '42501', null, 'ACL: the bare anon role cannot read the demo registry');

select throws_ok(
  $$select count(*) from public.thesis_with_demo$$,
  '42501', null, 'ACL: the bare anon role cannot read the demo view');

select throws_ok(
  $$select count(*) from public.thesis_current$$,
  '42501', null, 'ACL: the bare anon role cannot read thesis_current');

-- ===== fixture: a registered user with a thesis, a trade and a link ====
reset role;
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

select set_config('test.own_thesis',
  public.submit_thesis('MSFT','US','[test] remediation registered thesis',
    60, now() + interval '30 days', 'text')::text, true);

with i as (
  insert into public.trades (asset_symbol, side, quantity, price, currency, traded_at)
  values ('MSFT','buy',1,400,'USD', now()) returning id)
select set_config('test.own_trade', id::text, true) from i;

insert into public.thesis_trades (thesis_id, trade_id)
values (current_setting('test.own_thesis')::uuid, current_setting('test.own_trade')::uuid);

-- ===== B. anonymous demo read surface ==================================
reset role;
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","is_anonymous":true}',
  true);
set local role authenticated;

select is(
  (select count(*)::int from public.theses), 34,
  'anon read: sees exactly the 34 demo theses');

select is(
  (select count(*)::int from public.reviews), 12,
  'anon read: sees exactly the 12 demo reviews');

select is(
  (select count(*)::int from public.thesis_events), 76,
  'anon read: sees exactly the 76 demo events');

select is(
  (select count(*)::int from public.trades), 6,
  'anon read: sees exactly the 6 demo trades');

select is(
  (select count(*)::int from public.thesis_trades), 4,
  'anon read: sees exactly the 4 demo thesis-trade links');

select is(
  (select count(*)::int from public.trades
    where user_id <> current_setting('test.demo_user')::uuid),
  0, 'anon read: every visible trade belongs to the demo user');

select is(
  (select count(*)::int
   from public.thesis_trades tt
   where not exists (select 1 from public.demo_theses d where d.thesis_id = tt.thesis_id)
      or not exists (select 1 from public.trades t
                     where t.id = tt.trade_id
                       and t.user_id = current_setting('test.demo_user')::uuid)),
  0, 'anon read: every visible link joins a demo thesis to a demo trade');

select is(
  (select count(*)::int from public.thesis_with_demo where is_demo), 34,
  'anon read: thesis_with_demo flags all 34 rows as demo');

select is(
  (select count(*)::int from public.trades
    where id = current_setting('test.own_trade')::uuid),
  0, 'anon read: cannot see a registered user''s trade');

select is(
  (select count(*)::int from public.thesis_trades
    where trade_id = current_setting('test.own_trade')::uuid
       or thesis_id = current_setting('test.own_thesis')::uuid),
  0, 'anon read: cannot see a registered user''s thesis-trade link');

-- ===== C. registered user isolation ====================================
reset role;
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

select is(
  (select count(*)::int from public.theses
    where id in (select thesis_id from public.demo_theses)),
  0, 'registered: sees no demo thesis');

select is(
  (select count(*)::int from public.reviews), 0,
  'registered: sees no demo review');

select is(
  (select count(*)::int from public.thesis_events), 1,
  'registered: sees only the event of their own thesis');

select is(
  (select count(*)::int from public.trades), 1,
  'registered: sees only their own trade');

select is(
  (select count(*)::int from public.trades
    where id = current_setting('test.demo_trade')::uuid),
  0, 'registered: cannot see a demo trade by id');

select is(
  (select count(*)::int from public.thesis_trades), 1,
  'registered: sees only their own thesis-trade link');

select is(
  (select count(*)::int from public.thesis_trades
    where thesis_id = current_setting('test.demo_link_thesis')::uuid
      and trade_id = current_setting('test.demo_link_trade')::uuid),
  0, 'registered: cannot see a demo thesis-trade link');

select is(
  (select count(*)::int from public.thesis_with_demo where is_demo), 0,
  'registered: thesis_with_demo flags nothing as demo');

-- ===== D. anonymous writes: refused, and state unchanged ===============
reset role;
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","is_anonymous":true}',
  true);
set local role authenticated;

-- INSERT with a forged user_id (demo owner, then the registered user)
select throws_ok(
  $$insert into public.trades (user_id, asset_symbol, side, quantity, price, currency, traded_at)
    values (current_setting('test.demo_user')::uuid, 'BTC','buy',1,60000,'USDT',now())$$,
  '42501', null, 'anon write: forging user_id = demo user on INSERT trades is refused');

select throws_ok(
  $$insert into public.trades (user_id, asset_symbol, side, quantity, price, currency, traded_at)
    values ('11111111-1111-1111-1111-111111111111', 'BTC','buy',1,60000,'USDT',now())$$,
  '42501', null, 'anon write: forging user_id = a registered user on INSERT trades is refused');

with u as (update public.trades set price = price + 1 returning 1)
select is((select count(*)::int from u), 0,
  'anon write: UPDATE on demo trades touches zero rows');

with d as (delete from public.trades returning 1)
select is((select count(*)::int from d), 0,
  'anon write: DELETE on demo trades removes zero rows');

select throws_ok(
  $$insert into public.thesis_trades (thesis_id, trade_id, user_id)
    values (current_setting('test.demo_link_thesis')::uuid,
            current_setting('test.demo_trade')::uuid,
            current_setting('test.demo_user')::uuid)$$,
  '42501', null, 'anon write: INSERT into thesis_trades is refused even with demo ids');

with u as (update public.thesis_trades set user_id = user_id returning 1)
select is((select count(*)::int from u), 0,
  'anon write: UPDATE on thesis_trades touches zero rows');

with d as (delete from public.thesis_trades returning 1)
select is((select count(*)::int from d), 0,
  'anon write: DELETE on thesis_trades removes zero rows');

select throws_ok(
  $$insert into public.theses (id, user_id, asset_symbol, market, claim, probability,
      resolve_at, thesis_text, submitted_at, content_hash)
    values (gen_random_uuid(), '22222222-2222-4222-8222-222222222222', 'BTC','CRYPTO',
      'sneaky', 50, now() + interval '1 day', 'x', now(), 'x')$$,
  '42501', null, 'anon write: cannot INSERT into theses directly');

select throws_ok(
  $$update public.theses set probability = 50
    where id = current_setting('test.demo_thesis')::uuid$$,
  '42501', null, 'anon write: cannot UPDATE a demo thesis directly');

select throws_ok(
  $$delete from public.theses where id = current_setting('test.demo_thesis')::uuid$$,
  '42501', null, 'anon write: cannot DELETE a demo thesis directly');

select throws_ok(
  $$insert into public.reviews (thesis_id, user_id, main_reason)
    values (current_setting('test.demo_thesis')::uuid,
            current_setting('test.demo_user')::uuid, 'sneaky')$$,
  '42501', null, 'anon write: cannot INSERT a review directly');

select throws_ok(
  $$insert into public.thesis_events (thesis_id, user_id, event_type, payload)
    values (current_setting('test.demo_thesis')::uuid,
            current_setting('test.demo_user')::uuid, 'updated', '{}'::jsonb)$$,
  '42501', null, 'anon write: cannot INSERT an event directly');

select throws_ok(
  $$insert into public.demo_theses (thesis_id) values (current_setting('test.demo_thesis')::uuid)$$,
  '42501', null, 'anon write: cannot INSERT into the demo registry');

-- Final state: the refusals left nothing behind. Read as the anonymous session
-- so this checks what a visitor would see, not what the owner sees.
select is((select count(*)::int from public.trades), 6,
  'anon write: trade count is still 6 after every attempt');
select is((select count(*)::int from public.thesis_trades), 4,
  'anon write: thesis-trade link count is still 4 after every attempt');
select is((select count(*)::int from public.theses), 34,
  'anon write: thesis count is still 34 after every attempt');
select is((select count(*)::int from public.reviews), 12,
  'anon write: review count is still 12 after every attempt');
select is((select count(*)::int from public.thesis_events), 76,
  'anon write: event count is still 76 after every attempt');
select is(
  (select price from public.trades where id = current_setting('test.demo_trade')::uuid),
  current_setting('test.demo_trade_price')::numeric,
  'anon write: the demo trade price is unchanged');

-- ===== E. registered user attacks on demo data =========================
reset role;
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

with u as (update public.trades set price = price + 1
           where id = current_setting('test.demo_trade')::uuid returning 1)
select is((select count(*)::int from u), 0,
  'registered attack: UPDATE on a demo trade touches zero rows');

with d as (delete from public.trades
           where id = current_setting('test.demo_trade')::uuid returning 1)
select is((select count(*)::int from d), 0,
  'registered attack: DELETE on a demo trade removes zero rows');

select throws_ok(
  $$insert into public.thesis_trades (thesis_id, trade_id)
    values (current_setting('test.own_thesis')::uuid,
            current_setting('test.demo_trade')::uuid)$$,
  '42501', null, 'registered attack: linking own thesis to a demo trade is refused');

select throws_ok(
  $$insert into public.thesis_trades (thesis_id, trade_id)
    values (current_setting('test.demo_link_thesis')::uuid,
            current_setting('test.own_trade')::uuid)$$,
  '42501', null, 'registered attack: linking a demo thesis to own trade is refused');

-- Positive control: the same session can still update its own trade, so the
-- zero-row results above are a property of the policy, not of a broken session.
with u as (update public.trades set price = price
           where id = current_setting('test.own_trade')::uuid returning 1)
select is((select count(*)::int from u), 1,
  'registered control: own trade is still updatable');

-- ===== F. missing / malformed is_anonymous claim (Low-8) ===============
reset role;
select set_config('request.jwt.claims',
  '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated","is_anonymous":"true"}',
  true);
set local role authenticated;

select is(public.is_anon(), false,
  'claim: the string "true" is not treated as an anonymous session');
select is((select count(*)::int from public.theses), 0,
  'claim: a session with a string is_anonymous claim sees no demo theses');

reset role;
select set_config('request.jwt.claims',
  '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated","is_anonymous":1}',
  true);
set local role authenticated;

select is(public.is_anon(), false,
  'claim: the number 1 is not treated as an anonymous session');
select is((select count(*)::int from public.theses), 0,
  'claim: a session with a numeric is_anonymous claim sees no demo theses');

reset role;
select set_config('request.jwt.claims',
  '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated","is_anonymous":null}',
  true);
set local role authenticated;

select is(public.is_anon(), false,
  'claim: a null is_anonymous claim is a normal session');
select is((select count(*)::int from public.theses), 0,
  'claim: a session with a null is_anonymous claim sees no demo theses');

reset role;
select set_config('request.jwt.claims',
  '{"sub":"33333333-3333-4333-8333-333333333333","role":"authenticated"}', true);
set local role authenticated;

select is(public.is_anon(), false,
  'claim: a missing is_anonymous claim is a normal session');
select is((select count(*)::int from public.theses), 0,
  'claim: a session with no is_anonymous claim sees no demo theses');

-- ===== G. the fixed demo timeline (Medium-3, Low-7) ====================
reset role;
select set_config('request.jwt.claims', '', true);

select is(
  (select price from public.trades
    where id = current_setting('test.demo_trade')::uuid),
  current_setting('test.demo_trade_price')::numeric,
  'registered attack: the demo trade price is unchanged (checked as owner)');

select is(
  (select count(*)::int from public.demo_theses), 34,
  'timeline: the demo registry holds 34 theses');

select is(
  (select count(*)::int from public.theses
    where user_id = public.demo_user_id() and submitted_at >= resolve_at),
  0, 'timeline: every demo thesis is submitted before its deadline');

select is(
  (select count(*)::int
   from public.thesis_current c
   where c.user_id = public.demo_user_id()
     and c.resolved_at is not null
     and c.resolved_at < c.resolve_at
     and coalesce((select e.payload ->> 'note'
                   from public.thesis_events e
                   where e.thesis_id = c.id and e.event_type = 'resolved'), '')
         not like '%提前%'),
  0, 'timeline: an early settlement is always declared 「提前」 in its note');

select is(
  (select count(*)::int
   from public.thesis_current c
   where c.user_id = public.demo_user_id()
     and coalesce((select e.payload ->> 'note'
                   from public.thesis_events e
                   where e.thesis_id = c.id and e.event_type = 'resolved'), '')
         like '%提前%'
     and (c.resolved_at is null or c.resolved_at >= c.resolve_at)),
  0, 'timeline: a note that says 「提前」 really resolves before the deadline');

select is(
  (select count(*)::int
   from public.thesis_current
   where user_id = public.demo_user_id()
     and resolved_at is not null and resolved_at < resolve_at),
  3, 'timeline: the seed contains exactly three early settlements');

select is(
  (select count(*)::int
   from public.reviews r
   join public.theses t on t.id = r.thesis_id
   where t.user_id = public.demo_user_id()
     and (select min(e.created_at) from public.thesis_events e
          where e.thesis_id = r.thesis_id and e.event_type = 'resolved') > r.created_at),
  0, 'timeline: no review precedes its resolution');

select is(
  (select count(*)::int
   from public.reviews r
   where r.user_id = public.demo_user_id()
     and (select min(e.created_at) from public.thesis_events e
          where e.thesis_id = r.thesis_id and e.event_type = 'reviewed') <> r.created_at),
  0, 'timeline: the reviewed event is stamped exactly at the review''s created_at');

select is(
  (select count(*)::int
   from public.reviews r
   join public.thesis_events e on e.thesis_id = r.thesis_id and e.event_type = 'resolved'
   where r.user_id = public.demo_user_id()
     and r.created_at < e.created_at),
  0, 'timeline: every review is created after its resolution event');

select is(
  (select count(*)::int
   from public.thesis_events u
   join public.theses t on t.id = u.thesis_id
   left join public.thesis_events close_e
     on close_e.thesis_id = u.thesis_id and close_e.event_type in ('resolved','cancelled')
   where t.user_id = public.demo_user_id()
     and u.event_type = 'updated'
     and (u.created_at <= t.submitted_at or u.created_at >= close_e.created_at)),
  0, 'timeline: every update event falls between submission and the closing event');

select is(
  (select count(*)::int
   from public.theses t
   where t.user_id = public.demo_user_id()
     and t.submitted_at <> (((t.submitted_at at time zone 'UTC')::date + time '09:00')
                            at time zone 'UTC')),
  0, 'timeline: every submitted_at is 09:00 UTC');

select is(
  (select count(*)::int
   from public.theses t
   where t.user_id = public.demo_user_id()
     and t.resolve_at <> (((t.resolve_at at time zone 'UTC')::date + time '23:59')
                          at time zone 'UTC')),
  0, 'timeline: every resolve_at is 23:59 UTC on its deadline date');

select is(
  (select count(*)::int
   from public.thesis_events e
   join public.theses t on t.id = e.thesis_id
   where t.user_id = public.demo_user_id()
     and e.event_type = 'resolved'
     and e.created_at <> (((e.created_at at time zone 'UTC')::date + time '06:00')
                          at time zone 'UTC')),
  0, 'timeline: every resolved event is stamped 06:00 UTC');

select is(
  (select count(*)::int
   from public.theses t
   join public.demo_theses d on d.thesis_id = t.id
   where t.claim ~ '[0-9]{4}-[0-9]{2}-[0-9]{2}'
     and substring(t.claim from '[0-9]{4}-[0-9]{2}-[0-9]{2}')::date
         <> (t.resolve_at at time zone 'UTC')::date),
  0, 'timeline: every dated claim resolves on the date its text names');

-- Pinned table: claim -> submitted / deadline / settled dates (UTC), all 34.
-- Deliberately duplicated in the test rather than derived from the seed: if a
-- claim or a date changes, this must be changed on purpose.
with expected(claim, sub, res, settled) as (values
  ('[示例] BTC 在 2026-06-30 收盘价高于 80,000 美元', date '2026-04-12', date '2026-06-30', date '2026-07-01'),
  ('[示例] ETH 在 2026-05-31 前突破 4,000 美元', date '2026-03-18', date '2026-05-31', date '2026-06-01'),
  ('[示例] NVDA 在 2026 年一季度财报后一周内上涨超过 8%', date '2026-05-15', date '2026-06-03', date '2026-06-04'),
  ('[示例] TSLA 在 2026-04-30 前重回 300 美元上方', date '2026-02-10', date '2026-04-30', date '2026-05-01'),
  ('[示例] 贵州茅台 2025 年报毛利率仍高于 91%', date '2026-01-20', date '2026-03-31', date '2026-04-01'),
  ('[示例] AAPL 在 2026 年上半年跑赢纳斯达克 100 指数', date '2026-03-25', date '2026-06-30', date '2026-07-01'),
  ('[示例] SOL 在 2026-05-15 前站上 200 美元', date '2026-04-01', date '2026-05-15', date '2026-05-13'),
  ('[示例] 宁德时代 2026 年中报营收同比正增长', date '2026-06-20', date '2026-08-31', date '2026-09-01'),
  ('[示例] MSFT 在 2026-03-31 前宣布新的回购计划', date '2026-02-05', date '2026-03-31', date '2026-04-01'),
  ('[示例] BTC 在 2026 年 4 月创出历史新高', date '2026-03-02', date '2026-04-30', date '2026-05-01'),
  ('[示例] ETH 质押率在 2026 年一季度末超过 30%', date '2026-02-15', date '2026-03-31', date '2026-04-01'),
  ('[示例] NVDA 在 2026 财年数据中心收入同比翻倍', date '2025-12-05', date '2026-02-28', date '2026-03-01'),
  ('[示例] 标普 500 在 2026 年 3 月出现超过 5% 的回撤', date '2026-01-15', date '2026-03-31', date '2026-04-01'),
  ('[示例] 中国平安 2026 年一季度新业务价值同比正增长', date '2026-03-10', date '2026-04-30', date '2026-05-01'),
  ('[示例] TSLA 在 2026 年 5 月交付量高于 45 万辆', date '2026-04-25', date '2026-06-02', date '2026-06-03'),
  ('[示例] BTC 在 2026 年 2 月跌破 60,000 美元', date '2025-12-20', date '2026-02-28', date '2026-03-01'),
  ('[示例] SOL 在 2026 年 6 月前重回前二十市值', date '2026-02-25', date '2026-05-31', date '2026-04-20'),
  ('[示例] AAPL 在 2026 年 WWDC 后一个月内上涨', date '2026-05-20', date '2026-07-08', date '2026-07-09'),
  ('[示例] ETH 在 2026 年一季度跌破 2,000 美元', date '2026-01-10', date '2026-03-31', date '2026-04-01'),
  ('[示例] MSFT 在 2026 财年资本开支同比增速超过 30%', date '2026-05-15', date '2026-07-31', date '2026-08-01'),
  ('[示例] 五粮液 2026 年一季度营收同比正增长', date '2026-03-05', date '2026-04-30', date '2026-05-01'),
  ('[示例] NVDA 在 2026 年 6 月前完成一次拆股', date '2026-03-10', date '2026-05-31', date '2026-06-01'),
  ('[示例] BTC 在 2026 年 5 月前站上 110,000 美元', date '2026-01-20', date '2026-04-30', date '2026-04-10'),
  ('[示例] 标普 500 2026 年上半年收涨', date '2026-03-01', date '2026-06-30', date '2026-07-01'),
  ('[示例] SOL 在 2026 年 6 月前 ETF 申请获受理', date '2026-02-20', date '2026-05-31', date '2026-06-01'),
  ('[示例] 中国平安 2026 年中报分红率高于 30%', date '2026-06-10', date '2026-08-31', date '2026-09-01'),
  ('[示例] ARKK 在 2027 年一季度跑赢标普 500', date '2026-10-15', date '2027-03-31', null),
  ('[示例] BTC 在 2027 年前站上 150,000 美元', date '2026-09-01', date '2026-12-31', null),
  ('[示例] ETH 在 2026 年底前突破 5,000 美元', date '2026-10-01', date '2026-12-31', null),
  ('[示例] NVDA 在 2027 财年一季度毛利率高于 70%', date '2026-11-20', date '2027-05-31', null),
  ('[示例] SOL 在 2026 年 11 月前站上 250 美元', date '2026-08-01', date '2026-11-30', null),
  ('[示例] 贵州茅台 2026 年中报营收同比正增长', date '2026-06-15', date '2026-08-31', null),
  ('[示例] TSLA 在 2026 年 9 月前发布 Robotaxi 服务', date '2026-04-10', date '2026-08-31', null),
  ('[示例] BTC 在 2026 年 8 月前进入长期持有者净增仓阶段', date '2026-04-05', date '2026-07-31', null)
), actual as (
  select t.claim,
         (t.submitted_at at time zone 'UTC')::date as sub,
         (t.resolve_at at time zone 'UTC')::date as res,
         (c.resolved_at at time zone 'UTC')::date as settled
  from public.theses t
  join public.demo_theses d on d.thesis_id = t.id
  join public.thesis_current c on c.id = t.id
)
select is(
  (select count(*)::int from expected e full join actual a using (claim)
   where e.claim is null or a.claim is null
      or a.sub is distinct from e.sub
      or a.res is distinct from e.res
      or a.settled is distinct from e.settled),
  0, 'timeline: all 34 demo rows match the pinned claim dates, deadlines and settlements');

select is(
  (select count(*)::int from public.trades where user_id = public.demo_user_id()),
  6, 'timeline: the fixture ships exactly 6 demo trades');

select is(
  (select count(*)::int from public.thesis_trades where user_id = public.demo_user_id()),
  4, 'timeline: the fixture ships exactly 4 demo thesis-trade links');

select is(
  (select count(*)::int
   from public.thesis_trades tt
   join public.trades tr on tr.id = tt.trade_id
   join public.theses t on t.id = tt.thesis_id
   where tt.user_id = public.demo_user_id()
     and (tr.user_id <> public.demo_user_id()
          or t.user_id <> public.demo_user_id()
          or tr.traded_at <= t.submitted_at)),
  0, 'timeline: every demo link is demo-owned and its fill follows the thesis submission');

select * from finish();
rollback;
