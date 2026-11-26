-- Run with: supabase test db   (requires Docker + local Supabase)
begin;
select plan(11);

-- act as user A
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true);
set local role authenticated;

-- 1. submit through the function works
select set_config('test.tid',
  public.submit_thesis(
    'BTC', 'CRYPTO',
    'BTC closes above 80000 USD at the resolve date', 65,
    now() + interval '30 days', 'test thesis')::text,
  true);
select ok(current_setting('test.tid')::uuid is not null, 'submit_thesis returns an id');

-- 2. hash verifies
select is(
  (select is_valid from public.verify_thesis(current_setting('test.tid')::uuid)),
  true, 'content hash verifies');

-- 3-5. application role cannot UPDATE / DELETE / INSERT directly
select throws_ok(
  $$update public.theses set probability = 99 where id = current_setting('test.tid')::uuid$$,
  '42501', null, 'authenticated cannot UPDATE theses');
select throws_ok(
  $$delete from public.theses where id = current_setting('test.tid')::uuid$$,
  '42501', null, 'authenticated cannot DELETE theses');
select throws_ok(
  $$insert into public.theses (id) values (gen_random_uuid())$$,
  '42501', null, 'authenticated cannot INSERT theses directly');

-- 6-7. append an update; event log grows, original stays
select lives_ok(
  $$select public.append_update(current_setting('test.tid')::uuid, 'new info', 55, 'reason')$$,
  'append_update works');
select is(
  (select count(*)::int from public.thesis_events
    where thesis_id = current_setting('test.tid')::uuid),
  2, 'created + updated events exist');

-- 8. review before resolution is refused
select throws_ok(
  $$select public.submit_review(current_setting('test.tid')::uuid, 3)$$,
  '55000', null, 'review requires a resolved thesis');

-- 9-10. even a privileged role is stopped by the trigger
reset role;
select throws_ok(
  $$update public.theses set claim = 'x' where id = current_setting('test.tid')::uuid$$,
  '23000', null, 'trigger blocks UPDATE even for superuser');
select throws_ok(
  $$delete from public.theses where id = current_setting('test.tid')::uuid$$,
  '23000', null, 'trigger blocks DELETE even for superuser');

-- 11. another user cannot see user A's data (RLS)
select set_config('request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222222","role":"authenticated"}', true);
set local role authenticated;
select is((select count(*)::int from public.theses), 0, 'user B sees no theses of user A');

select * from finish();
rollback;
