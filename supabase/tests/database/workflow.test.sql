-- Run with: supabase test db
-- Covers the business workflow on top of freeze.test.sql
begin;
select plan(32);

-- ===== user A =====
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

select set_config('test.t1', public.submit_thesis('ETH','CRYPTO','claim one',60,now()+interval '30 days','text')::text, true);
select set_config('test.t2', public.submit_thesis('SOL','CRYPTO','claim two',50,now()+interval '30 days','text')::text, true);
select set_config('test.t3', public.submit_thesis('AAPL','US','claim three',70,now()+interval '30 days','text')::text, true);

-- ---- derived status / probability ----
-- 1
select is((select status from public.thesis_current where id = current_setting('test.t1')::uuid),
  'active', 'new thesis is active');
-- 2
select lives_ok($$select public.append_update(current_setting('test.t1')::uuid,'u1',55)$$, 'first update');
-- 3
select lives_ok($$select public.append_update(current_setting('test.t1')::uuid,'u2',70)$$, 'second update');
-- 4
select is((select current_probability::int from public.thesis_current where id = current_setting('test.t1')::uuid),
  70, 'current probability follows the latest update');
-- 5
select is((select initial_probability::int from public.thesis_current where id = current_setting('test.t1')::uuid),
  60, 'initial probability is unchanged');

-- ---- resolve ----
-- 6
select lives_ok($$select public.resolve_thesis(current_setting('test.t1')::uuid, true, 3500, 'hit')$$, 'resolve works');
-- 7
select is((select status from public.thesis_current where id = current_setting('test.t1')::uuid),
  'resolved', 'status becomes resolved');
-- 8
select is((select outcome from public.thesis_current where id = current_setting('test.t1')::uuid),
  true, 'outcome is recorded');
-- 9
select throws_ok($$select public.append_update(current_setting('test.t1')::uuid,'late')$$,
  '55000', null, 'cannot update a resolved thesis');
-- 10
select throws_ok($$select public.resolve_thesis(current_setting('test.t1')::uuid, false)$$,
  '55000', null, 'cannot resolve twice');

-- ---- review ----
-- 11
select lives_ok($$select public.submit_review(current_setting('test.t1')::uuid, 3, null, 5, null, 2, 'why', 'lesson', 'redo')$$,
  'review on resolved thesis works');
-- 12
select is((select status from public.thesis_current where id = current_setting('test.t1')::uuid),
  'reviewed', 'status becomes reviewed');
-- 13
select is((select thesis_regret::int from public.reviews where thesis_id = current_setting('test.t1')::uuid),
  3, 'regret score stored');
-- 14
select throws_ok($$select public.submit_review(current_setting('test.t1')::uuid, 1)$$,
  '55000', null, 'only one review per thesis');
-- 15
select is((select is_valid from public.verify_thesis(current_setting('test.t1')::uuid)),
  true, 'hash still valid after events and review');

-- ---- cancel ----
-- 16
select lives_ok($$select public.cancel_thesis(current_setting('test.t2')::uuid,'changed mind')$$, 'cancel works');
-- 17
select is((select status from public.thesis_current where id = current_setting('test.t2')::uuid),
  'cancelled', 'status becomes cancelled');
-- 18
select throws_ok($$select public.append_update(current_setting('test.t2')::uuid,'x')$$,
  '55000', null, 'cannot update a cancelled thesis');
-- 19
select throws_ok($$select public.resolve_thesis(current_setting('test.t2')::uuid, true)$$,
  '55000', null, 'cannot resolve a cancelled thesis');

-- ---- validation ----
-- 20
select lives_ok($$select public.resolve_thesis(current_setting('test.t3')::uuid, false)$$, 'resolve third thesis');
-- 21
select throws_ok($$select public.submit_review(current_setting('test.t3')::uuid, 11)$$,
  '23514', null, 'regret score above 10 is rejected');
-- 22
select throws_ok($$select public.submit_thesis('X','US','c',100,now()+interval '1 day','t')$$,
  '23514', null, 'probability 100 is rejected');
-- 23
select throws_ok($$select public.submit_thesis('X','US','c',50,now()-interval '1 day','t')$$,
  '23514', null, 'resolve date in the past is rejected');

-- ---- tamper demo ----
-- 24
select matches(public.demo_attempt_tamper(current_setting('test.t1')::uuid),
  '^REJECTED', 'tamper demo reports a database rejection');

-- ---- trades ----
-- 25
select lives_ok($$insert into public.trades (asset_symbol, side, quantity, price, currency, traded_at)
  values ('BTC','buy',0.1,60000,'USD',now())$$, 'trade without a thesis is allowed');

with ins as (
  insert into public.trades (asset_symbol, side, quantity, price, currency, traded_at)
  values ('ETH','buy',1,3000,'USD',now()) returning id)
select set_config('test.tradeA', id::text, true) from ins;

-- 26
select lives_ok($$insert into public.thesis_trades (thesis_id, trade_id)
  values (current_setting('test.t1')::uuid, current_setting('test.tradeA')::uuid)$$,
  'link own trade to own thesis');

-- user B creates a trade
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
with ins as (
  insert into public.trades (asset_symbol, side, quantity, price, currency, traded_at)
  values ('ETH','buy',2,3000,'USD',now()) returning id)
select set_config('test.tradeB', id::text, true) from ins;

-- 27
select throws_ok($$insert into public.thesis_trades (thesis_id, trade_id)
  values (current_setting('test.t1')::uuid, current_setting('test.tradeB')::uuid)$$,
  '42501', null, 'user B cannot link a trade to user A thesis');

-- back to user A
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
-- 28
select is((select count(*)::int from public.trades where id = current_setting('test.tradeB')::uuid),
  0, 'user A cannot see user B trades');

-- unauthenticated
select set_config('request.jwt.claims', '', true);
-- 29
select throws_ok($$select public.submit_thesis('X','US','c',50,now()+interval '1 day','t')$$,
  '28000', null, 'submit requires authentication');

-- ===== privileged role =====
reset role;
-- 30
select throws_ok($$insert into public.thesis_events (thesis_id, user_id, event_type)
  values (current_setting('test.t1')::uuid, '11111111-1111-1111-1111-111111111111', 'resolved')$$,
  '23505', null, 'unique index blocks a duplicate resolved event');
-- 31
select throws_ok($$truncate public.thesis_events$$,
  '23000', null, 'TRUNCATE on the event log is blocked');

-- 32. The function-level guard (test 14) is not the only thing preventing a
-- second review: inserting one directly, as a privileged role that bypasses both
-- RLS and the app functions, must hit the unique constraint on
-- reviews.thesis_id. Without it, a single forged INSERT would silently double
-- count a thesis in every regret statistic.
select throws_ok($$insert into public.reviews (thesis_id, user_id)
  values (current_setting('test.t1')::uuid, '11111111-1111-1111-1111-111111111111')$$,
  '23505', null, 'unique constraint blocks a duplicate review row');

select * from finish();
rollback;
