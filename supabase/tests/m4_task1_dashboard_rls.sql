-- M4 task 1: checks for `dashboard_daily` and `dashboard_callbacks`.
-- Apply supabase/migrations/20261212150000_dashboard.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved. It creates fake users,
-- impersonates them with `set local role authenticated` + `request.jwt.claims`,
-- and reports one PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.
--
-- The users:
--   A  caller, Europe/Zagreb
--   B  caller, Pacific/Kiritimati (UTC+14)
--   C  admin, Pacific/Pago_Pago (UTC-11). B and C are 25 hours apart, so it is
--      never the same day for them: a count in the wrong timezone always shows.
--   D  deactivated caller, Europe/Zagreb
--
-- The real rows in the tables count for "team" too, so team results are
-- compared with a baseline taken before the fake rows go in. If someone records
-- a call while this runs, a team line can fail: run it again.

begin;

create temp table results (n int generated always as identity, test text, ok boolean, detail text);
grant all on results to public;
create temp table baseline (name text primary key, data jsonb);
grant all on baseline to public;

-- ---- helpers (temp schema; they run as whoever calls them) -------------------
create function pg_temp.rec(p_test text, p_ok boolean, p_detail text default '')
returns void language sql as $$
  insert into results (test, ok, detail) values (p_test, coalesce(p_ok, false), left(p_detail, 300));
$$;

-- dashboard_daily as { ok, rows: [{ day, dials, positives, sales }, …] } or { ok:false, code, message }.
create function pg_temp.daily(p_scope text)
returns jsonb language plpgsql as $$
begin
  return (
    select jsonb_build_object('ok', true, 'rows', jsonb_agg(to_jsonb(r) - 'ordinality' order by r.ordinality))
    from public.dashboard_daily(p_scope) with ordinality r
  );
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.callbacks(p_scope text)
returns jsonb language plpgsql as $$
begin
  return (
    select jsonb_build_object('ok', true, 'count', count(*), 'today', min(r.today), 'overdue', min(r.overdue))
    from public.dashboard_callbacks(p_scope) r
  );
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.refused(r jsonb, p_code text)
returns boolean language sql as $$
  select r->>'ok' = 'false' and r->>'code' = p_code;
$$;

create function pg_temp.total(r jsonb, p_key text)
returns int language sql as $$
  select sum((x->>p_key)::int)::int from jsonb_array_elements(r->'rows') x;
$$;

-- One day's value; null if the day isn't there.
create function pg_temp.on_day(r jsonb, p_day date, p_key text)
returns int language sql as $$
  select (x->>p_key)::int from jsonb_array_elements(r->'rows') x where (x->>'day')::date = p_day;
$$;

create function pg_temp.today(p_tz text)
returns date language sql as $$
  select (now() at time zone p_tz)::date;
$$;

create function pg_temp.first_day(p_tz text)
returns date language sql as $$
  select (date_trunc('month', now() at time zone p_tz) - interval '1 month')::date;
$$;

-- The instant a calendar day starts in a timezone.
create function pg_temp.starts(p_day date, p_tz text)
returns timestamptz language sql as $$
  select p_day::timestamp at time zone p_tz;
$$;

-- ---- users, as postgres -------------------------------------------------------
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', 'rls-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'authenticated', 'authenticated', 'rls-b@test.invalid'),
  ('00000000-0000-0000-0000-0000000000c1', 'authenticated', 'authenticated', 'rls-c@test.invalid'),
  ('00000000-0000-0000-0000-0000000000d1', 'authenticated', 'authenticated', 'rls-d@test.invalid');
update public.profiles set username = 'rls_a' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set username = 'rls_b', timezone = 'Pacific/Kiritimati'
  where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set username = 'rls_c', role = 'admin', timezone = 'Pacific/Pago_Pago'
  where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set username = 'rls_d', is_active = false, deactivated_at = now()
  where id = '00000000-0000-0000-0000-0000000000d1';

-- ---- the team's numbers before any fake row -----------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);
insert into baseline values
  ('daily', pg_temp.daily('team')),
  ('callbacks', pg_temp.callbacks('team'));

-- A new user: zeros for every day, not an empty result.
do $$
declare r jsonb; begin
  r := pg_temp.daily('me');
  perform pg_temp.rec('A user with no calls gets every day with zeros',
    r->>'ok' = 'true' and jsonb_array_length(r->'rows') >= 29
      and pg_temp.total(r, 'dials') = 0 and pg_temp.total(r, 'positives') = 0, left(r::text, 200));
  r := pg_temp.callbacks('me');
  perform pg_temp.rec('A user with no leads gets one row, 0 and 0',
    (r->>'count')::int = 1 and (r->>'today')::int = 0 and (r->>'overdue')::int = 0, r::text);
end $$;
reset role;

-- ---- leads and past calls, as postgres ----------------------------------------
insert into public.lists (id, owner_id, name) values
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A list'),
  ('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000b1', 'B list'),
  ('00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000c1', 'C list'),
  ('00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000d1', 'D list');

insert into public.leads (id, list_id, owner_id, company, status, callback_at, demo_channel, demo_contact) values
  -- A: called below through the RPC
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A one', 'new', null, null, null),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A deleted later', 'new', null, null, null),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A demo awaiting', 'demo_awaiting', null, 'email', 'a@test.invalid'),
  -- A's callbacks: today 2 (one already missed), overdue 2
  ('00000000-0000-0000-0000-00000000e011', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A missed today', 'call_later', pg_temp.starts(pg_temp.today('Europe/Zagreb'), 'Europe/Zagreb'), null, null),
  ('00000000-0000-0000-0000-00000000e012', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A later today', 'call_later', pg_temp.starts(pg_temp.today('Europe/Zagreb') + 1, 'Europe/Zagreb') - interval '1 microsecond', null, null),
  ('00000000-0000-0000-0000-00000000e013', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A tomorrow', 'call_later', pg_temp.starts(pg_temp.today('Europe/Zagreb') + 1, 'Europe/Zagreb'), null, null),
  ('00000000-0000-0000-0000-00000000e014', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A 3 days ago', 'call_later', now() - interval '3 days', null, null),
  -- B's callbacks, in UTC+14: today 2 (one already missed), overdue 2
  ('00000000-0000-0000-0000-00000000e021', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000b1', 'B missed today', 'call_later', pg_temp.starts(pg_temp.today('Pacific/Kiritimati'), 'Pacific/Kiritimati'), null, null),
  ('00000000-0000-0000-0000-00000000e022', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000b1', 'B later today', 'call_later', pg_temp.starts(pg_temp.today('Pacific/Kiritimati') + 1, 'Pacific/Kiritimati') - interval '1 microsecond', null, null),
  ('00000000-0000-0000-0000-00000000e023', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000b1', 'B tomorrow', 'call_later', pg_temp.starts(pg_temp.today('Pacific/Kiritimati') + 1, 'Pacific/Kiritimati'), null, null),
  ('00000000-0000-0000-0000-00000000e024', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000b1', 'B end of yesterday', 'call_later', pg_temp.starts(pg_temp.today('Pacific/Kiritimati'), 'Pacific/Kiritimati') - interval '1 microsecond', null, null),
  -- C's own
  ('00000000-0000-0000-0000-00000000e031', '00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000c1', 'C one', 'new', null, null, null),
  ('00000000-0000-0000-0000-00000000e032', '00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000c1', 'C later today', 'call_later', pg_temp.starts(pg_temp.today('Pacific/Pago_Pago') + 1, 'Pacific/Pago_Pago') - interval '1 microsecond', null, null),
  -- the deactivated user's
  ('00000000-0000-0000-0000-00000000e041', '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000d1', 'D 2 days ago', 'call_later', now() - interval '2 days', null, null),
  ('00000000-0000-0000-0000-00000000e042', '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000d1', 'D 4 days ago', 'call_later', now() - interval '4 days', null, null);

insert into public.status_changes (company, actor_id, from_status, to_status, is_dial, previous, created_at) values
  -- A, Zagreb: the first instant of the range (counts, positive), and just before it (doesn't)
  ('A first day', '00000000-0000-0000-0000-0000000000a1', 'new', 'pending_payment', true, '{}', pg_temp.starts(pg_temp.first_day('Europe/Zagreb'), 'Europe/Zagreb')),
  ('A before the range', '00000000-0000-0000-0000-0000000000a1', 'new', 'demo_awaiting', true, '{}', pg_temp.starts(pg_temp.first_day('Europe/Zagreb'), 'Europe/Zagreb') - interval '1 microsecond'),
  ('A end of yesterday', '00000000-0000-0000-0000-0000000000a1', 'new', 'call_later', true, '{}', pg_temp.starts(pg_temp.today('Europe/Zagreb'), 'Europe/Zagreb') - interval '1 microsecond'),
  -- B, UTC+14: the same borders, and the start of today
  ('B first day', '00000000-0000-0000-0000-0000000000b1', 'new', 'no_answer', true, '{}', pg_temp.starts(pg_temp.first_day('Pacific/Kiritimati'), 'Pacific/Kiritimati')),
  ('B before the range', '00000000-0000-0000-0000-0000000000b1', 'new', 'no_answer', true, '{}', pg_temp.starts(pg_temp.first_day('Pacific/Kiritimati'), 'Pacific/Kiritimati') - interval '1 microsecond'),
  ('B end of yesterday', '00000000-0000-0000-0000-0000000000b1', 'new', 'no_answer', true, '{}', pg_temp.starts(pg_temp.today('Pacific/Kiritimati'), 'Pacific/Kiritimati') - interval '1 microsecond'),
  ('B start of today', '00000000-0000-0000-0000-0000000000b1', 'new', 'demo_awaiting', true, '{}', pg_temp.starts(pg_temp.today('Pacific/Kiritimati'), 'Pacific/Kiritimati')),
  -- the deactivated user's two calls
  ('D call 1', '00000000-0000-0000-0000-0000000000d1', 'new', 'no_answer', true, '{}', now()),
  ('D call 2', '00000000-0000-0000-0000-0000000000d1', 'new', 'demo_awaiting', true, '{}', now());

-- ============================================================================
-- As caller A
-- ============================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

do $$
declare
  r jsonb; n int;
  tz constant text := 'Europe/Zagreb';
begin
  -- Three calls today through the app's own function, one on a lead that is then deleted.
  perform public.set_lead_status('00000000-0000-0000-0000-00000000e001', 'no_answer');
  perform public.set_lead_status('00000000-0000-0000-0000-00000000e001', 'demo_awaiting',
    '{"demo_channel":"email","demo_contact":"a@test.invalid"}');
  perform public.set_lead_status('00000000-0000-0000-0000-00000000e002', 'lost');

  r := pg_temp.daily('me');
  perform pg_temp.rec('A: today has exactly A''s 3 calls, 1 positive',
    pg_temp.on_day(r, pg_temp.today(tz), 'dials') = 3 and pg_temp.on_day(r, pg_temp.today(tz), 'positives') = 1,
    (r->'rows'->-1)::text);

  select cardinality(public.delete_leads(array['00000000-0000-0000-0000-00000000e002']::uuid[])) into n;
  r := pg_temp.daily('me');
  perform pg_temp.rec('A: a deleted lead''s call still counts',
    n = 1 and pg_temp.on_day(r, pg_temp.today(tz), 'dials') = 3, 'deleted ' || n);

  perform pg_temp.rec('A: the first row is the 1st of last month, the last row is today',
    (r->'rows'->0->>'day')::date = pg_temp.first_day(tz) and (r->'rows'->-1->>'day')::date = pg_temp.today(tz),
    (r->'rows'->0->>'day') || ' … ' || (r->'rows'->-1->>'day'));
  select count(*) into n
    from jsonb_array_elements(r->'rows') with ordinality x (v, i)
    where (x.v->>'day')::date = pg_temp.first_day(tz) + (x.i - 1)::int;
  perform pg_temp.rec('A: one row per day, in order, no gaps, at most 62',
    n = jsonb_array_length(r->'rows') and n = pg_temp.today(tz) - pg_temp.first_day(tz) + 1 and n <= 62, 'rows ' || n);
  perform pg_temp.rec('A: a call at the first instant of the range counts on the first day',
    pg_temp.on_day(r, pg_temp.first_day(tz), 'dials') = 1 and pg_temp.on_day(r, pg_temp.first_day(tz), 'positives') = 1, '');
  perform pg_temp.rec('A: a call just before midnight counts for yesterday',
    pg_temp.on_day(r, pg_temp.today(tz) - 1, 'dials') = 1, '');
  perform pg_temp.rec('A: the totals are A''s own calls only (5 dials, 2 positive)',
    pg_temp.total(r, 'dials') = 5 and pg_temp.total(r, 'positives') = 2,
    pg_temp.total(r, 'dials') || ' / ' || pg_temp.total(r, 'positives'));
  perform pg_temp.rec('A: sales are 0 for a user without any (m5_task5 checks the rest)', pg_temp.total(r, 'sales') = 0, '');
  select count(*) into n from public.dashboard_daily();
  perform pg_temp.rec('A: without an argument the scope is me',
    n = jsonb_array_length(r->'rows') and (select sum(d.dials) from public.dashboard_daily() d) = 5, 'rows ' || n);

  r := pg_temp.callbacks('me');
  perform pg_temp.rec('A: a callback missed earlier today is in both numbers (2 today, 2 overdue)',
    (r->>'today')::int = 2 and (r->>'overdue')::int = 2, r::text);
  -- Calling the missed one takes it out of both.
  perform public.set_lead_status('00000000-0000-0000-0000-00000000e011', 'no_answer');
  r := pg_temp.callbacks('me');
  perform pg_temp.rec('A: a callback that has been called leaves both numbers (1 today, 1 overdue)',
    (r->>'today')::int = 1 and (r->>'overdue')::int = 1, r::text);

  perform pg_temp.rec('A: team is refused for dashboard_daily (42501)',
    pg_temp.refused(pg_temp.daily('team'), '42501'), pg_temp.daily('team')::text);
  perform pg_temp.rec('A: team is refused for dashboard_callbacks (42501)',
    pg_temp.refused(pg_temp.callbacks('team'), '42501'), pg_temp.callbacks('team')::text);
  perform pg_temp.rec('A: an unknown scope is refused (22023)',
    pg_temp.refused(pg_temp.daily('everyone'), '22023') and pg_temp.refused(pg_temp.callbacks('everyone'), '22023'), '');
  perform pg_temp.rec('A: a null scope is refused (22023)',
    pg_temp.refused(pg_temp.daily(null), '22023') and pg_temp.refused(pg_temp.callbacks(null), '22023'), '');
end $$;

-- ============================================================================
-- As caller B (UTC+14)
-- ============================================================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

do $$
declare
  r jsonb;
  tz constant text := 'Pacific/Kiritimati';
begin
  r := pg_temp.daily('me');
  perform pg_temp.rec('B: today and the first day are B''s, in UTC+14',
    (r->'rows'->-1->>'day')::date = pg_temp.today(tz) and (r->'rows'->0->>'day')::date = pg_temp.first_day(tz)
      and pg_temp.today(tz) <> pg_temp.today('Pacific/Pago_Pago'), (r->'rows'->-1->>'day'));
  perform pg_temp.rec('B: calls on both sides of B''s midnight are on their own days',
    pg_temp.on_day(r, pg_temp.today(tz), 'dials') = 1 and pg_temp.on_day(r, pg_temp.today(tz), 'positives') = 1
      and pg_temp.on_day(r, pg_temp.today(tz) - 1, 'dials') = 1
      and pg_temp.on_day(r, pg_temp.today(tz) - 1, 'positives') = 0, '');
  perform pg_temp.rec('B: the range starts at B''s midnight (3 dials in total)',
    pg_temp.on_day(r, pg_temp.first_day(tz), 'dials') = 1 and pg_temp.total(r, 'dials') = 3, 'total ' || pg_temp.total(r, 'dials'));
  r := pg_temp.callbacks('me');
  perform pg_temp.rec('B: callbacks follow B''s day (2 today, 2 overdue)',
    (r->>'today')::int = 2 and (r->>'overdue')::int = 2, r::text);
end $$;

-- ============================================================================
-- As admin C (UTC-11)
-- ============================================================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);

do $$
declare
  r jsonb; b jsonb; n_dials int; n_positives int; n_today int;
  fake constant uuid[] := array['00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1',
    '00000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000d1']::uuid[];
  tz constant text := 'Pacific/Pago_Pago';
begin
  -- One call, and Demo sent on an own lead and on A's: those aren't calls.
  perform public.set_lead_status('00000000-0000-0000-0000-00000000e031', 'no_answer');
  perform public.set_lead_status('00000000-0000-0000-0000-00000000e031', 'demo_sent', '{"demo_link":"https://demo.test/c"}');
  perform public.set_lead_status('00000000-0000-0000-0000-00000000e003', 'demo_sent', '{"demo_link":"https://demo.test/a"}');

  r := pg_temp.daily('me');
  perform pg_temp.rec('C: me excludes the callers, and Demo sent isn''t a dial (1 dial, 0 positive)',
    pg_temp.total(r, 'dials') = 1 and pg_temp.total(r, 'positives') = 0 and pg_temp.on_day(r, pg_temp.today(tz), 'dials') = 1,
    pg_temp.total(r, 'dials') || ' / ' || pg_temp.total(r, 'positives'));
  r := pg_temp.callbacks('me');
  perform pg_temp.rec('C: me excludes the callers'' callbacks (1 today, 0 overdue)',
    (r->>'today')::int = 1 and (r->>'overdue')::int = 0, r::text);

  r := pg_temp.daily('team');
  select data into b from baseline where name = 'daily';
  perform pg_temp.rec('C: team is in C''s days', (r->'rows'->-1->>'day')::date = pg_temp.today(tz)
    and (r->'rows'->0->>'day')::date = pg_temp.first_day(tz), (r->'rows'->-1->>'day'));

  -- What the fake users should add, counted straight from the log (C may read it all).
  select count(*), count(*) filter (where to_status in ('demo_awaiting', 'pending_payment')),
      count(*) filter (where (created_at at time zone tz)::date = pg_temp.today(tz))
    into n_dials, n_positives, n_today
    from public.status_changes
    where actor_id = any (fake) and is_dial and created_at >= pg_temp.starts(pg_temp.first_day(tz), tz);
  perform pg_temp.rec('C: team grew by the calls of all four users',
    pg_temp.total(r, 'dials') - pg_temp.total(b, 'dials') = n_dials
      and pg_temp.total(r, 'positives') - pg_temp.total(b, 'positives') = n_positives,
    'dials +' || (pg_temp.total(r, 'dials') - pg_temp.total(b, 'dials')) || ' of ' || n_dials
      || ', positives +' || (pg_temp.total(r, 'positives') - pg_temp.total(b, 'positives')) || ' of ' || n_positives);
  -- Just now: A's 4 calls (one was the callback), C's 1 and D's 2. More only if
  -- another fake call happens to fall on C's today.
  perform pg_temp.rec('C: team includes the deactivated user''s calls (at least 7 today)',
    n_today >= 7 and pg_temp.on_day(r, pg_temp.today(tz), 'dials') - pg_temp.on_day(b, pg_temp.today(tz), 'dials') = n_today,
    'today +' || (pg_temp.on_day(r, pg_temp.today(tz), 'dials') - pg_temp.on_day(b, pg_temp.today(tz), 'dials')) || ' of ' || n_today);

  r := pg_temp.callbacks('team');
  select data into b from baseline where name = 'callbacks';
  -- today: A 1, B 2, C 1. overdue: A 1, B 2, D 2.
  perform pg_temp.rec('C: team callbacks use each owner''s day (+4 today, +5 overdue)',
    (r->>'count')::int = 1
      and (r->>'today')::int - (b->>'today')::int = 4 and (r->>'overdue')::int - (b->>'overdue')::int = 5,
    'before ' || b::text || ', after ' || r::text);
end $$;

-- ============================================================================
-- Refused: deactivated users, no profile, anon
-- ============================================================================
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);
do $$
begin
  perform pg_temp.rec('D (inactive): me is refused (42501)',
    pg_temp.refused(pg_temp.daily('me'), '42501') and pg_temp.refused(pg_temp.callbacks('me'), '42501'), pg_temp.daily('me')::text);
  perform pg_temp.rec('D (inactive): team is refused (42501)',
    pg_temp.refused(pg_temp.daily('team'), '42501') and pg_temp.refused(pg_temp.callbacks('team'), '42501'), pg_temp.daily('team')::text);
end $$;

-- A deactivated admin is refused too.
reset role;
update public.profiles set role = 'admin' where id = '00000000-0000-0000-0000-0000000000d1';
set local role authenticated;
do $$
begin
  perform pg_temp.rec('An inactive admin: team is refused (42501)',
    pg_temp.refused(pg_temp.daily('team'), '42501') and pg_temp.refused(pg_temp.callbacks('team'), '42501'), pg_temp.daily('team')::text);
end $$;

select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ff","role":"authenticated"}', true);
do $$
begin
  perform pg_temp.rec('A user without a profile is refused (42501)',
    pg_temp.refused(pg_temp.daily('me'), '42501') and pg_temp.refused(pg_temp.callbacks('me'), '42501'), pg_temp.daily('me')::text);
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare r jsonb; begin
  r := pg_temp.daily('me');
  perform pg_temp.rec('anon can''t execute dashboard_daily (42501)',
    pg_temp.refused(r, '42501') and r->>'message' like 'permission denied%', r::text);
  r := pg_temp.callbacks('me');
  perform pg_temp.rec('anon can''t execute dashboard_callbacks (42501)',
    pg_temp.refused(r, '42501') and r->>'message' like 'permission denied%', r::text);
end $$;

-- ---- report -----------------------------------------------------------------
-- The SQL editor shows only the last statement, so the report is raised as an
-- error. That also aborts the transaction, so nothing is ever saved.
reset role;
do $$
declare r text;
begin
  select string_agg(case when ok then 'PASS  ' else 'FAIL  ' end || test || '  [' || detail || ']', E'\n' order by n)
    into r from results;
  raise exception E'RLS RESULTS (rolled back):\n%', r;
end $$;
