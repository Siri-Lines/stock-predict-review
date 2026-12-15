-- Run with: supabase test db
--
-- Covers docs/design-notes.md §5.10 (the seven demo-mode assertions) plus the
-- anonymous-write and seed-integrity checks that came with Stage 5a.
--
-- Both principals are simulated the way the API gateway does it: a JWT claim
-- blob in `request.jwt.claims`, under the `authenticated` role. The anonymous
-- session differs from the registered one only by `is_anonymous: true` — which
-- is precisely why the migration has to look for that claim. Nothing else about
-- the two sessions is distinguishable to the database.
begin;
select plan(38);

-- ===== fixtures ======================================================
-- The demo thesis is picked first, while the session is still the migration
-- role. Once we are `authenticated`, a registered user can read neither side of
-- this join (demo rows are invisible to them, other people's reviews likewise),
-- and as an anonymous session they cannot see the reviews of a thesis they have
-- not read yet. The owner is the only principal that can see both.
select set_config('test.demo',
  (select d.thesis_id::text
   from public.demo_theses d
   join public.reviews r on r.thesis_id = d.thesis_id
   order by d.thesis_id
   limit 1), true);

-- A fixture guard rather than an assertion about the product: if the seed ever
-- stops shipping a reviewed thesis, the rest of this file would fail with a
-- uuid cast error instead of saying why.
select ok(
  current_setting('test.demo', true) is not null,
  'fixture: the seed contains a demo thesis with a review');

-- The registered user's thesis is created through the normal write path,
-- because that is the only way one is ever created.
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;
select set_config('test.own',
  public.submit_thesis('MSFT','US','[test] a registered user''s own thesis',
    60, now() + interval '30 days', 'text')::text, true);

-- ===== 1. Isolation, both directions (§5.10 #1, #2) ==================
reset role;
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","is_anonymous":true}',
  true);
set local role authenticated;

-- 1
select is(
  (select count(*)::int from public.theses
    where id = current_setting('test.own')::uuid),
  0, 'anonymous sees none of a registered user''s theses');

-- 2. Not vacuous: the anonymous session really does see the demo set, so test 1
-- is not passing merely because there is nothing to see.
select cmp_ok(
  (select count(*)::int from public.theses),
  '>=', 24, 'anonymous sees the seeded demo theses');

-- 3. The read surface of an anonymous session is *exactly* the demo set — no
-- other user's rows, and no demo row missing. This is the "anonymous statistics
-- contain only demo data" requirement stated as a set equality.
select is(
  (select count(*)::int from public.theses),
  (select count(*)::int from public.demo_theses),
  'anonymous read surface equals the demo registry');

-- 4. Trades are part of the demo read surface (Stage 5a Remediation, Medium-2):
-- the fixture ships six, all owned by the demo user, and an anonymous session
-- reads exactly those through the SELECT-only demo policy.
select is(
  (select count(*)::int from public.trades),
  6, 'anonymous sees the six demo trades');

-- 5. And the same set, seen through the view: everything an anonymous session
-- reads is flagged as demo, so the badge can be trusted rather than guessed from
-- the owner id.
select is(
  (select count(*)::int from public.thesis_with_demo where not is_demo),
  0, 'thesis_with_demo flags everything as demo for an anonymous session');

-- ---- swap principals: same role, different claim ----
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);

-- 6
select is(
  (select count(*)::int from public.theses
    where id in (select thesis_id from public.demo_theses)),
  0, 'a registered user sees no demo rows (§5.10 #2)');

-- 7. Statistics purity: a registered user's read surface is exactly their own
-- rows, so no fixture can enter an accuracy or Brier computation.
select is(
  (select count(*)::int from public.theses),
  1, 'a registered user''s read surface is exactly their own rows');

-- 8
select is(
  (select count(*)::int from public.thesis_with_demo where is_demo),
  0, 'thesis_with_demo flags nothing as demo for a registered user');

-- ===== 2. Read-only, enforced by the functions (§5.10 #3) ============
-- Every call targets the demo thesis the anonymous session *can read*. A write
-- refused on a row you cannot see proves nothing.
reset role;
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","is_anonymous":true}',
  true);
set local role authenticated;

-- 9. The message is pinned, not just the code: "read-only" is what the UI will
-- have to show, and a bare 55000 is indistinguishable from a state error.
select throws_ok(
  $$select public.submit_thesis('BTC','CRYPTO','sneaky',50,now() + interval '30 days','text')$$,
  '55000',
  'demo mode is read-only: anonymous sessions cannot submit a thesis',
  'anonymous cannot submit a thesis');

-- 10
select throws_ok(
  $$select public.append_update(current_setting('test.demo')::uuid, 'sneaky')$$,
  '55000', null, 'anonymous cannot append an update');

-- 11
select throws_ok(
  $$select public.resolve_thesis(current_setting('test.demo')::uuid, true)$$,
  '55000', null, 'anonymous cannot resolve a thesis');

-- 12
select throws_ok(
  $$select public.cancel_thesis(current_setting('test.demo')::uuid, 'sneaky')$$,
  '55000', null, 'anonymous cannot cancel a thesis');

-- 13
select throws_ok(
  $$select public.submit_review(current_setting('test.demo')::uuid, 5)$$,
  '55000', null, 'anonymous cannot submit a review');

-- 14. Trades have no function wrapper, so RLS is the only thing between an
-- anonymous session and a row it could never delete.
select throws_ok(
  $$insert into public.trades (asset_symbol, side, quantity, price, currency, traded_at)
    values ('BTC','buy',1,60000,'USDT',now())$$,
  '42501', null, 'anonymous cannot insert a trade');

-- 15
select throws_ok(
  $$insert into public.thesis_trades (thesis_id, trade_id)
    values (current_setting('test.demo')::uuid, gen_random_uuid())$$,
  '42501', null, 'anonymous cannot link a thesis to a trade');

-- ===== 3. The demo reads that must work (§5.10 #4, #5, #6) ===========
-- 16
select cmp_ok(
  (select count(*)::int from public.thesis_events
    where thesis_id = current_setting('test.demo')::uuid),
  '>=', 2, 'anonymous reads a demo thesis''s events (§5.10 #4)');

-- 17
select is(
  (select count(*)::int from public.reviews
    where thesis_id = current_setting('test.demo')::uuid),
  1, 'anonymous reads a demo thesis''s review (§5.10 #4)');

-- 18
select is(
  (select is_valid from public.verify_thesis(current_setting('test.demo')::uuid)),
  true, 'verify_thesis passes on a demo thesis (§5.10 #5)');

-- 19. §5.10 #6: the permission widens, the write does not.
select alike(
  public.demo_attempt_tamper(current_setting('test.demo')::uuid),
  'REJECTED%', 'tampering with a demo thesis is rejected by the trigger (§5.10 #6)');

-- 20. And the row is unchanged afterwards — the rejection is not cosmetic.
select is(
  (select is_valid from public.verify_thesis(current_setting('test.demo')::uuid)),
  true, 'the demo thesis still verifies after the tamper attempt');

-- ===== 4. A registered user stays locked out (§5.10 #7) ==============
reset role;
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

-- 21
select throws_ok(
  $$select public.verify_thesis(current_setting('test.demo')::uuid)$$,
  'P0002', null, 'verify_thesis on a demo thesis is not_found for a registered user (§5.10 #7)');

-- 22
select throws_ok(
  $$select public.demo_attempt_tamper(current_setting('test.demo')::uuid)$$,
  'P0002', null, 'demo_attempt_tamper on a demo thesis is not_found for a registered user');

-- 23. seed_thesis grants EXECUTE to nobody. `create function` grants to PUBLIC
-- by default, and Supabase's default privileges add anon/authenticated/
-- service_role — so this checks every principal, PUBLIC included, rather than
-- only the one role that happened to be named in the first version.
select is(
  (select count(*)::int from pg_proc p
   join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and p.proname = 'seed_thesis'
     and (has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('authenticated', p.oid, 'execute')
          or has_function_privilege('service_role', p.oid, 'execute')
          or exists (select 1 from aclexplode(coalesce(p.proacl, '{}'::aclitem[])) a
                     where a.grantee = 0 and a.privilege_type = 'EXECUTE'))),
  0, 'no role — PUBLIC, anon, authenticated or service_role — can execute seed_thesis');

-- 24
select throws_ok(
  $$select public.seed_thesis('BTC','CRYPTO','backdated',50,
      now() - interval '90 days', now() + interval '30 days','text')$$,
  '42501', null, 'calling seed_thesis as a registered user is refused');

-- ===== 5. The seed is a dataset, not decoration ======================
-- These assertions are about the fixture itself, so they run as the owner —
-- RLS would only hide the rows we are checking. The anonymous claim is kept,
-- though, because `verify_thesis` is one of the functions that now answers
-- through `can_read_thesis`, and as a registered user it would refuse to talk
-- about demo rows at all (test 21).
reset role;
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-4222-8222-222222222222","role":"authenticated","is_anonymous":true}',
  true);

-- 25. Every single seeded thesis must pass the hash check. A fixture that shows
-- up as "tampered" on the integrity screen would demonstrate the opposite of
-- what that screen exists for.
select is(
  (select count(*)::int
   from public.demo_theses d
   cross join lateral public.verify_thesis(d.thesis_id) v
   where not v.is_valid),
  0, 'every seeded demo thesis verifies');

-- 26. A thesis "submitted in March" whose timeline says "just now" reads as a
-- broken detail page, so the created event is stamped with submitted_at.
select is(
  (select count(*)::int
   from public.theses t
   join public.demo_theses d on d.thesis_id = t.id
   where (select min(e.created_at) from public.thesis_events e
           where e.thesis_id = t.id and e.event_type = 'created') <> t.submitted_at),
  0, 'the created event is stamped exactly at submitted_at');

-- 27
select is(
  (select count(*)::int
   from public.thesis_events e
   join public.theses t on t.id = e.thesis_id
   join public.demo_theses d on d.thesis_id = t.id
   where e.created_at < t.submitted_at),
  0, 'no event precedes its thesis');

-- 28. seq is what `thesis_current` uses to pick the latest update, and the
-- timestamps are what the detail page prints. They have to agree.
select is(
  (select count(*)::int from (
     select e.created_at,
            lag(e.created_at) over (partition by e.thesis_id order by e.seq) as prev
     from public.thesis_events e
     join public.demo_theses d on d.thesis_id = e.thesis_id
   ) s where s.prev > s.created_at),
  0, 'event timestamps increase in seq order');

-- 29
select cmp_ok(
  (select count(*)::int from public.thesis_current where status in ('resolved','reviewed')),
  '>=', 24, 'at least 24 theses are settled');

-- 30. Every branch of the status ladder is represented, otherwise the demo
-- cannot show what the product does with each state.
select is(
  (select count(distinct status)::int from public.thesis_current),
  5, 'the seed covers all five derived statuses');

-- 31. Nothing in the fixture may be mistakable for a real record.
select is(
  (select count(*)::int
   from public.theses t
   join public.demo_theses d on d.thesis_id = t.id
   where t.claim not like '[示例]%'),
  0, 'every seeded claim is marked as an example');

-- 32
select is(
  (select count(*)::int
   from public.theses t
   join public.demo_theses d on d.thesis_id = t.id
   where t.user_id <> public.demo_user_id()),
  0, 'every demo thesis is owned by the demo user');

-- 33. "提前结算" is a product-layer concept — resolve_thesis never compares
-- resolve_at — so the fixture is the only place it can be wrong. A later
-- resolved_at (a smaller "ago") would silently be a late settlement.
select cmp_ok(
  (select count(*)::int from public.thesis_current
    where resolved_at is not null and resolved_at < resolve_at),
  '>=', 3, 'the seed contains early settlements');

-- 34. The distribution is the point: a fixture that is comfortably right
-- teaches a visitor nothing about calibration.
select ok(
  exists (select 1 from public.thesis_current
           where initial_probability >= 85 and outcome = false),
  'the seed contains high-confidence misses');

-- 35
select ok(
  exists (select 1 from public.thesis_current
           where initial_probability <= 45 and outcome = true),
  'the seed contains low-confidence hits');

-- 36. A review only exists on a settled thesis, or the regret page counts rows
-- that were never decided.
select is(
  (select count(*)::int from public.thesis_current
    where status not in ('resolved','reviewed')
      and id in (select thesis_id from public.reviews)),
  0, 'reviews exist only on settled theses');

-- 37. Both halves of the trade counter: linked fills and orphan fills.
select ok(
  (select count(*) from public.thesis_trades) > 0
  and (select count(*) from public.trades
        where id not in (select trade_id from public.thesis_trades)) > 0,
  'the seed has both linked and unlinked trades');

select * from finish();
rollback;
