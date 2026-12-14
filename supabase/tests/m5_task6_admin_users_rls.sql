-- M5 task 6: checks for `admin_user_stats`, `admin_update_user_settings`, and
-- `pay_all_commissions` as the user's page uses it.
-- Apply supabase/migrations/20261213130000_admin_users.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved. It creates fake users,
-- impersonates them with `set local role authenticated` + `request.jwt.claims`,
-- and reports one PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.
--
-- The users:
--   A  caller, Europe/Zagreb, with calls, sales, payments and follow-ups
--   B  caller, Pacific/Kiritimati (UTC+14), with one of each, so a row that is
--      counted for the wrong user shows
--   C  admin, Pacific/Pago_Pago (UTC-11): the months are C's, for everyone
--   D  deactivated caller with a call, a sale and commission owed
--   E  deactivated admin
--   F  invited, but hasn't picked a username yet
--
-- Only the rows of these users are checked, so the real data doesn't matter.

begin;

create temp table results (n int generated always as identity, test text, ok boolean, detail text);
grant all on results to public;

-- ---- helpers (temp schema; they run as whoever calls them) -------------------
create function pg_temp.rec(p_test text, p_ok boolean, p_detail text default '')
returns void language sql as $$
  insert into results (test, ok, detail) values (p_test, coalesce(p_ok, false), left(p_detail, 400));
$$;

create function pg_temp.uid(p_user text)
returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-0000000000' || p_user || '1')::uuid;
$$;

create function pg_temp.as_user(p_user text)
returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
$$;

-- { ok, rows: { "<user id>": { …the row… } }, ids: [in order] } or { ok:false, code, message }.
create function pg_temp.stats(p_month date, p_user uuid default null)
returns jsonb language plpgsql as $$
begin
  return (
    select jsonb_build_object('ok', true, 'count', count(*),
      'rows', coalesce(jsonb_object_agg(r.user_id, to_jsonb(r) - 'ordinality'), '{}'),
      'ids', coalesce(jsonb_agg(r.user_id order by r.ordinality), '[]'))
    from public.admin_user_stats(p_month, p_user) with ordinality r
  );
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.settings(p_user uuid, p_limit int, p_ranking boolean)
returns jsonb language plpgsql as $$
begin
  perform public.admin_update_user_settings(p_user, p_limit, p_ranking);
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.pay_all(p_user uuid, p_day date, p_total numeric)
returns jsonb language plpgsql as $$
begin
  return jsonb_build_object('ok', true, 'count', public.pay_all_commissions(p_user, p_day, 'All of it', p_total));
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.refused(r jsonb, p_code text)
returns boolean language sql as $$
  select r->>'ok' = 'false' and r->>'code' = p_code;
$$;

create function pg_temp.today(p_tz text)
returns date language sql as $$
  select (now() at time zone p_tz)::date;
$$;

-- The 1st of C's month, or of the one `p_back` months ago.
create function pg_temp.month(p_back int default 0)
returns date language sql as $$
  select (date_trunc('month', now() at time zone 'Pacific/Pago_Pago') - p_back * interval '1 month')::date;
$$;

-- The instant a calendar day starts in C's timezone.
create function pg_temp.starts(p_day date)
returns timestamptz language sql as $$
  select p_day::timestamp at time zone 'Pacific/Pago_Pago';
$$;

-- ---- users, as postgres -------------------------------------------------------
insert into auth.users (id, aud, role, email)
select pg_temp.uid(u), 'authenticated', 'authenticated', 'rls-' || u || '@test.invalid'
from unnest(array['a', 'b', 'c', 'd', 'e', 'f']) u;
update public.profiles set username = 'rls_a' where id = pg_temp.uid('a');
update public.profiles set username = 'RLS_b', timezone = 'Pacific/Kiritimati' where id = pg_temp.uid('b');
update public.profiles set username = 'rls_c', role = 'admin', timezone = 'Pacific/Pago_Pago' where id = pg_temp.uid('c');
update public.profiles set username = 'rls_d', is_active = false, deactivated_at = now() where id = pg_temp.uid('d');
update public.profiles set username = 'rls_e', role = 'admin', is_active = false, deactivated_at = now()
  where id = pg_temp.uid('e');

-- ---- calls --------------------------------------------------------------------
-- Last month is checked too, because all of it has passed, so both its borders
-- can be tested whatever day it is.
insert into public.status_changes (company, actor_id, from_status, to_status, is_dial, lost_reason, previous, created_at)
select 'RLS call', pg_temp.uid(x.actor), 'new', x.status::public.lead_status, x.is_dial, x.reason::public.lost_reason, '{}', x.at
from (values
  -- A, last month: 7 dials, 2 positive, 4 lost
  ('a', 'no_answer', true, null, pg_temp.starts(pg_temp.month(1))),
  ('a', 'demo_awaiting', true, null, pg_temp.starts(pg_temp.month(1) + 5)),
  ('a', 'pending_payment', true, null, pg_temp.starts(pg_temp.month(1) + 6)),
  ('a', 'lost', true, 'not_interested', pg_temp.starts(pg_temp.month(1) + 7)),
  ('a', 'lost', true, 'not_interested', pg_temp.starts(pg_temp.month(1) + 8)),
  ('a', 'lost', true, 'too_expensive', pg_temp.starts(pg_temp.month(1) + 9)),
  ('a', 'lost', true, null, pg_temp.starts(pg_temp.month()) - interval '1 microsecond'),
  -- just outside last month, on both sides
  ('a', 'lost', true, 'wrong_number', pg_temp.starts(pg_temp.month(1)) - interval '1 microsecond'),
  ('a', 'lost', true, 'business_closed', pg_temp.starts(pg_temp.month())),
  -- the admin's, on callers' leads: not calls
  ('c', 'lost', false, 'has_someone', pg_temp.starts(pg_temp.month(1) + 10)),
  ('c', 'demo_sent', false, null, pg_temp.starts(pg_temp.month(1) + 10)),
  ('c', 'sold', false, null, pg_temp.starts(pg_temp.month(1) + 10)),
  -- the admin's own call
  ('c', 'lost', true, 'demo_not_bought', pg_temp.starts(pg_temp.month(1) + 11)),
  ('b', 'call_later', true, null, pg_temp.starts(pg_temp.month(1) + 5)),
  ('d', 'demo_awaiting', true, null, pg_temp.starts(pg_temp.month(1) + 5))
) x (actor, status, is_dial, reason, at);

-- ---- sales and payments ---------------------------------------------------------
create temp table fake_sales (
  id uuid primary key default gen_random_uuid(), name text unique, seller text, day date, amount numeric, commission numeric);
grant all on fake_sales to public;
insert into fake_sales (name, seller, day, amount, commission) values
  ('a first day', 'a', pg_temp.month(1), 1000, 100.10),
  ('a last day', 'a', pg_temp.month() - 1, 2000, 200.20),
  ('a no commission', 'a', pg_temp.month(1) + 3, 3000, 0),
  ('a before', 'a', pg_temp.month(1) - 1, 4000, 400),
  ('a this month', 'a', pg_temp.month(), 5000, 500),
  ('b sale', 'b', pg_temp.month(1) + 3, 6000, 60),
  ('c own', 'c', pg_temp.month(1) + 3, 7000, null),
  ('d sale', 'd', pg_temp.month(1) + 3, 8000, 80);
insert into public.sales (id, company, seller_id, sold_by, sale_amount, sold_on)
select s.id, 'RLS ' || s.name, pg_temp.uid(s.seller), pg_temp.uid('c'), s.amount, s.day from fake_sales s;
insert into public.commissions (sale_id, user_id, company, sold_on, amount)
select s.id, pg_temp.uid(s.seller), 'RLS ' || s.name, s.day, s.commission from fake_sales s where s.commission is not null;
-- A: one sale paid in two parts this month, one partly paid. So 400 + 50.10 paid, 750.20 owed.
insert into public.commission_payments (commission_id, user_id, amount, paid_on, created_by)
select c.id, c.user_id, p.amount, pg_temp.month(), pg_temp.uid('c')
from (values ('a before', 150::numeric), ('a before', 250), ('a first day', 50.10)) p (sale, amount)
join fake_sales s on s.name = p.sale join public.commissions c on c.sale_id = s.id;

-- ---- follow-ups -----------------------------------------------------------------
insert into public.lists (id, owner_id, name)
select pg_temp.uid(x.list), pg_temp.uid(x.owner), 'RLS list'
from (values ('7', 'a'), ('8', 'b')) x (list, owner);
insert into public.leads (list_id, owner_id, company, status, demo_link, demo_sent_at, follow_up_at)
select pg_temp.uid(x.list), pg_temp.uid(x.owner), 'RLS lead', x.status::public.lead_status, 'https://demo.test/x',
  now() - interval '9 days', x.due::timestamp at time zone x.tz
from (values
  -- A: due today, overdue, kept open by a No answer; and one that is due tomorrow
  ('7', 'a', 'demo_sent', pg_temp.today('Europe/Zagreb'), 'Europe/Zagreb'),
  ('7', 'a', 'demo_sent', pg_temp.today('Europe/Zagreb') - 7, 'Europe/Zagreb'),
  ('7', 'a', 'no_answer', pg_temp.today('Europe/Zagreb') - 1, 'Europe/Zagreb'),
  ('7', 'a', 'demo_sent', pg_temp.today('Europe/Zagreb') + 1, 'Europe/Zagreb'),
  -- B: due on B's today, which is C's tomorrow; and B's tomorrow
  ('8', 'b', 'demo_sent', pg_temp.today('Pacific/Kiritimati'), 'Pacific/Kiritimati'),
  ('8', 'b', 'demo_sent', pg_temp.today('Pacific/Kiritimati') + 1, 'Pacific/Kiritimati')
) x (list, owner, status, due, tz);

-- ============================================================================
-- As admin C
-- ============================================================================
set local role authenticated;
select pg_temp.as_user('c');

do $$
declare
  r jsonb; one jsonb; u jsonb; n int;
begin
  -- Any day of the month gives that month.
  r := pg_temp.stats(pg_temp.month(1) + 12);
  perform pg_temp.rec('C: every onboarded user is there, the deactivated ones too',
    r->'rows' ?& array[pg_temp.uid('a')::text, pg_temp.uid('b')::text, pg_temp.uid('c')::text, pg_temp.uid('d')::text, pg_temp.uid('e')::text],
    left(r::text, 300));
  perform pg_temp.rec('C: a user without a username isn''t',
    r->>'ok' = 'true' and not r->'rows' ? pg_temp.uid('f')::text and (pg_temp.stats(pg_temp.month(), pg_temp.uid('f'))->>'count')::int = 0, '');
  select count(*) into n from public.profiles p where p.username is not null;
  perform pg_temp.rec('C: one row per user', (r->>'count')::int = n and jsonb_array_length(r->'ids') = n, r->>'count' || ' of ' || n);
  perform pg_temp.rec('C: active users first, then by username whatever its case',
    (select array_agg(x.id order by x.i) from jsonb_array_elements_text(r->'ids') with ordinality x (id, i))
      = (select array_agg(p.id::text order by p.is_active desc, lower(p.username::text)) from public.profiles p where p.username is not null),
    (r->'ids')::text);

  u := r->'rows'->(pg_temp.uid('a')::text);
  perform pg_temp.rec('A: name, email, role, state and settings',
    u->>'username' = 'rls_a' and u->>'email' = 'rls-a@test.invalid' and u->>'role' = 'caller'
      and (u->>'is_active')::boolean and u->'deactivated_at' = 'null'::jsonb
      and (u->>'audit_daily_limit')::int = 10 and not (u->>'ranking_check_allowed')::boolean, u::text);
  perform pg_temp.rec('A: last month has 7 dials and 2 positive, from its first to its last instant in C''s timezone',
    (u->>'dials')::int = 7 and (u->>'positives')::int = 2, u->>'dials' || ' / ' || (u->>'positives'));
  perform pg_temp.rec('A: 4 lost, by reason, the one without a reason as "none"',
    (u->>'lost')::int = 4 and u->'lost_reasons' = '{"not_interested": 2, "too_expensive": 1, "none": 1}'::jsonb,
    (u->'lost_reasons')::text);
  perform pg_temp.rec('A: 3 sales, from the first to the last day of the month; calls don''t multiply them',
    (u->>'sales')::int = 3, u->>'sales');
  perform pg_temp.rec('A: earned is the commission on that month''s sales (300.30)', (u->>'earned')::numeric = 300.30, u->>'earned');
  perform pg_temp.rec('A: paid (450.10) and owed (750.20) are all-time',
    (u->>'paid')::numeric = 450.10 and (u->>'owed')::numeric = 750.20, u->>'paid' || ' / ' || (u->>'owed'));
  perform pg_temp.rec('A: 3 follow-ups due or overdue, also the one after a No answer; tomorrow''s isn''t',
    (u->>'follow_ups_due')::int = 3, u->>'follow_ups_due');

  u := r->'rows'->(pg_temp.uid('b')::text);
  perform pg_temp.rec('B: only B''s own numbers',
    (u->>'dials')::int = 1 and (u->>'positives')::int = 0 and (u->>'sales')::int = 1 and (u->>'earned')::numeric = 60
      and (u->>'lost')::int = 0 and u->'lost_reasons' = '{}'::jsonb
      and (u->>'paid')::numeric = 0 and (u->>'owed')::numeric = 60, u::text);
  perform pg_temp.rec('B: a follow-up is due by B''s calendar, not the admin''s', (u->>'follow_ups_due')::int = 1, u->>'follow_ups_due');

  u := r->'rows'->(pg_temp.uid('c')::text);
  perform pg_temp.rec('C: Lost, Demo sent and Sold on callers'' leads don''t count; the own call does',
    (u->>'dials')::int = 1 and (u->>'lost')::int = 1 and u->'lost_reasons' = '{"demo_not_bought": 1}'::jsonb, u::text);
  perform pg_temp.rec('C: the own sale counts, without commission',
    (u->>'sales')::int = 1 and (u->>'earned')::numeric = 0 and (u->>'paid')::numeric = 0 and (u->>'owed')::numeric = 0, u::text);

  u := r->'rows'->(pg_temp.uid('d')::text);
  perform pg_temp.rec('D (deactivated): stats and owed commission stay',
    not (u->>'is_active')::boolean and u->>'deactivated_at' is not null and (u->>'dials')::int = 1
      and (u->>'sales')::int = 1 and (u->>'owed')::numeric = 80, u::text);
  perform pg_temp.rec('E: nothing is 0, not missing',
    (r->'rows'->(pg_temp.uid('e')::text)) @> '{"dials":0,"positives":0,"sales":0,"lost":0,"lost_reasons":{},"follow_ups_due":0,"earned":0,"paid":0,"owed":0}',
    (r->'rows'->(pg_temp.uid('e')::text))::text);

  one := pg_temp.stats(pg_temp.month(1), pg_temp.uid('a'));
  perform pg_temp.rec('C: one user gives one row, the same as in the list',
    (one->>'count')::int = 1 and one->'rows'->(pg_temp.uid('a')::text) = r->'rows'->(pg_temp.uid('a')::text), left(one::text, 300));
  perform pg_temp.rec('C: an unknown user gives no row',
    (pg_temp.stats(pg_temp.month(), '00000000-0000-0000-0000-0000000000ff')->>'count')::int = 0, '');

  one := pg_temp.stats(pg_temp.month(), pg_temp.uid('a'));
  u := one->'rows'->(pg_temp.uid('a')::text);
  perform pg_temp.rec('A: this month has its own call, sale and commission, and the same paid and owed',
    (u->>'dials')::int = 1 and u->'lost_reasons' = '{"business_closed": 1}'::jsonb and (u->>'sales')::int = 1
      and (u->>'earned')::numeric = 500 and (u->>'paid')::numeric = 450.10 and (u->>'owed')::numeric = 750.20, u::text);
  one := pg_temp.stats(pg_temp.month(2), pg_temp.uid('a'));
  u := one->'rows'->(pg_temp.uid('a')::text);
  perform pg_temp.rec('A: so does the month before last',
    (u->>'dials')::int = 1 and u->'lost_reasons' = '{"wrong_number": 1}'::jsonb and (u->>'sales')::int = 1
      and (u->>'earned')::numeric = 400, u::text);
  perform pg_temp.rec('C: no month is refused (22023)', pg_temp.refused(pg_temp.stats(null), '22023'), pg_temp.stats(null)::text);
end $$;

-- ---- settings --------------------------------------------------------------------
do $$
declare r jsonb; u jsonb; begin
  r := pg_temp.settings(pg_temp.uid('a'), 25, true);
  select to_jsonb(p) into u from public.profiles p where p.id = pg_temp.uid('a');
  perform pg_temp.rec('C: sets both settings, and nothing else',
    r->>'ok' = 'true' and (u->>'audit_daily_limit')::int = 25 and (u->>'ranking_check_allowed')::boolean
      and u->>'username' = 'rls_a' and u->>'role' = 'caller' and (u->>'is_active')::boolean, r::text);
  select to_jsonb(p) into u from public.profiles p where p.id = pg_temp.uid('b');
  perform pg_temp.rec('C: other users keep theirs',
    (u->>'audit_daily_limit')::int = 10 and not (u->>'ranking_check_allowed')::boolean, '');
  perform pg_temp.rec('C: 0 and 1000 are allowed, also for the admin',
    pg_temp.settings(pg_temp.uid('c'), 0, false)->>'ok' = 'true' and pg_temp.settings(pg_temp.uid('c'), 1000, true)->>'ok' = 'true', '');
  perform pg_temp.rec('C: -1, 1001 and nothing are refused (22023)',
    pg_temp.refused(pg_temp.settings(pg_temp.uid('a'), -1, true), '22023')
      and pg_temp.refused(pg_temp.settings(pg_temp.uid('a'), 1001, true), '22023')
      and pg_temp.refused(pg_temp.settings(pg_temp.uid('a'), null, true), '22023')
      and pg_temp.refused(pg_temp.settings(pg_temp.uid('a'), 5, null), '22023'),
    pg_temp.settings(pg_temp.uid('a'), -1, true)::text);
  perform pg_temp.rec('C: an unknown user, or one without a username, is refused (P0002)',
    pg_temp.refused(pg_temp.settings('00000000-0000-0000-0000-0000000000ff', 5, true), 'P0002')
      and pg_temp.refused(pg_temp.settings(pg_temp.uid('f'), 5, true), 'P0002'), '');
end $$;

-- ---- Pay all owed ------------------------------------------------------------------
do $$
declare r jsonb; u jsonb; n int; n_notes int; begin
  r := pg_temp.pay_all(pg_temp.uid('a'), pg_temp.month(), 700);
  select count(*) into n from public.commission_payments p where p.user_id = pg_temp.uid('a');
  perform pg_temp.rec('Pay all: another total than the one owed is refused (55000), and nothing is paid',
    pg_temp.refused(r, '55000') and n = 3, r::text);
  r := pg_temp.pay_all(pg_temp.uid('a'), pg_temp.month(), 750.20);
  select count(*), count(*) filter (where p.note = 'All of it' and p.paid_on = pg_temp.month()) into n, n_notes
    from public.commission_payments p where p.user_id = pg_temp.uid('a');
  perform pg_temp.rec('Pay all: one payment per open commission, with the same date and note',
    (r->>'count')::int = 3 and n = 6 and n_notes = 3, r::text);
  u := pg_temp.stats(pg_temp.month(), pg_temp.uid('a'))->'rows'->(pg_temp.uid('a')::text);
  perform pg_temp.rec('Pay all: the stats show it, nothing is owed',
    (u->>'paid')::numeric = 1200.30 and (u->>'owed')::numeric = 0, u::text);
  perform pg_temp.rec('Pay all: a second time is refused (55000)',
    pg_temp.refused(pg_temp.pay_all(pg_temp.uid('a'), pg_temp.month(), 0), '55000')
      and pg_temp.refused(pg_temp.pay_all(pg_temp.uid('a'), pg_temp.month(), 750.20), '55000'), '');
  r := pg_temp.pay_all(pg_temp.uid('d'), pg_temp.month(), 80);
  perform pg_temp.rec('Pay all: works for a deactivated user', (r->>'count')::int = 1, r::text);
  u := pg_temp.stats(pg_temp.month(), pg_temp.uid('b'))->'rows'->(pg_temp.uid('b')::text);
  perform pg_temp.rec('Pay all: other users are still owed theirs', (u->>'owed')::numeric = 60, u->>'owed');
end $$;

-- ============================================================================
-- As caller A
-- ============================================================================
select pg_temp.as_user('a');
do $$
declare r jsonb; n int; n_own int; u jsonb; begin
  r := pg_temp.stats(pg_temp.month());
  perform pg_temp.rec('A: the list is refused (42501)', pg_temp.refused(r, '42501'), r::text);
  perform pg_temp.rec('A: the own row is refused too (42501)', pg_temp.refused(pg_temp.stats(pg_temp.month(), pg_temp.uid('a')), '42501'), '');
  perform pg_temp.rec('A: can''t change settings, not even the own (42501)',
    pg_temp.refused(pg_temp.settings(pg_temp.uid('a'), 1000, true), '42501'), pg_temp.settings(pg_temp.uid('a'), 1000, true)::text);
  perform pg_temp.rec('A: can''t pay (42501)', pg_temp.refused(pg_temp.pay_all(pg_temp.uid('b'), pg_temp.month(), 60), '42501'), '');
  begin
    update public.profiles set audit_daily_limit = 1000 where id = pg_temp.uid('a');
    perform pg_temp.rec('A: a direct update of the audit limit is refused (42501)', false, 'it worked');
  exception when others then
    perform pg_temp.rec('A: a direct update of the audit limit is refused (42501)', sqlstate = '42501', sqlerrm);
  end;
  begin
    update public.profiles set ranking_check_allowed = true where id = pg_temp.uid('a');
    perform pg_temp.rec('A: so is one of the ranking permission', false, 'it worked');
  exception when others then
    perform pg_temp.rec('A: so is one of the ranking permission', sqlstate = '42501', sqlerrm);
  end;
  select count(*), count(*) filter (where p.user_id = pg_temp.uid('a')) into n, n_own from public.commission_payments p;
  perform pg_temp.rec('A: sees all the own payments, and nobody else''s', n = 6 and n_own = 6, n_own || ' of ' || n);
end $$;

-- ============================================================================
-- Refused: deactivated users, no profile, anon
-- ============================================================================
do $$
declare v_user text; begin
  foreach v_user in array array['d', 'e'] loop
    perform pg_temp.as_user(v_user);
    perform pg_temp.rec(upper(v_user) || ' (inactive ' || case v_user when 'd' then 'caller' else 'admin' end || '): both are refused (42501)',
      pg_temp.refused(pg_temp.stats(pg_temp.month()), '42501') and pg_temp.refused(pg_temp.settings(pg_temp.uid('a'), 5, true), '42501'),
      pg_temp.stats(pg_temp.month())::text);
  end loop;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ff","role":"authenticated"}', true);
do $$
begin
  perform pg_temp.rec('A user without a profile is refused (42501)',
    pg_temp.refused(pg_temp.stats(pg_temp.month()), '42501') and pg_temp.refused(pg_temp.settings(pg_temp.uid('a'), 5, true), '42501'), '');
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare r jsonb; begin
  r := pg_temp.stats(current_date);
  perform pg_temp.rec('anon can''t execute admin_user_stats (42501)',
    pg_temp.refused(r, '42501') and r->>'message' like 'permission denied%', r::text);
  r := pg_temp.settings(pg_temp.uid('a'), 5, true);
  perform pg_temp.rec('anon can''t execute admin_update_user_settings (42501)',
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
