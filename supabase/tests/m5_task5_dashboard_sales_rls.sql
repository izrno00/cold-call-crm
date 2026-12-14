-- M5 task 5: checks for the sales in `dashboard_daily`, and `dashboard_earnings`.
-- Apply supabase/migrations/20261213120000_dashboard_sales.sql first.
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
--   C  admin, Pacific/Pago_Pago (UTC-11). B and C are 25 hours apart, so B's
--      sale of today is always in C's future.
--   D  deactivated caller, Europe/Zagreb
--   E  deactivated admin
--   N  caller without any sale
--
-- `fake_sales` and `fake_payments` repeat what is put in the real tables, so the
-- expected numbers are worked out from them and not from the functions. The real
-- rows count for "team" too, so team results are compared with a baseline taken
-- before the fake rows go in. If someone records a sale or a payment while this
-- runs, a team line can fail: run it again.

begin;

create temp table results (n int generated always as identity, test text, ok boolean, detail text);
grant all on results to public;
create temp table baseline (name text primary key, data jsonb);
grant all on baseline to public;
create temp table fake_sales (
  id uuid primary key default gen_random_uuid(), name text unique, seller text, day date, amount numeric, commission numeric);
grant all on fake_sales to public;
create temp table fake_payments (seller text, day date, amount numeric);
grant all on fake_payments to public;

-- ---- helpers (temp schema; they run as whoever calls them) -------------------
create function pg_temp.rec(p_test text, p_ok boolean, p_detail text default '')
returns void language sql as $$
  insert into results (test, ok, detail) values (p_test, coalesce(p_ok, false), left(p_detail, 300));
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

-- dashboard_earnings as { ok, count, earned_month, paid_month, owed_total, revenue_month }, or the error.
create function pg_temp.earnings(p_scope text)
returns jsonb language plpgsql as $$
begin
  return (
    select jsonb_build_object('ok', true, 'count', count(*)) || (jsonb_agg(to_jsonb(r)) -> 0)
    from public.dashboard_earnings(p_scope) r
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

create function pg_temp.on_day(r jsonb, p_day date, p_key text)
returns int language sql as $$
  select (x->>p_key)::int from jsonb_array_elements(r->'rows') x where (x->>'day')::date = p_day;
$$;

create function pg_temp.today(p_tz text)
returns date language sql as $$
  select (now() at time zone p_tz)::date;
$$;

-- The 1st of this month, or of the one `p_back` months ago.
create function pg_temp.month(p_tz text, p_back int default 0)
returns date language sql as $$
  select (date_trunc('month', now() at time zone p_tz) - p_back * interval '1 month')::date;
$$;

-- Days on which `r` doesn't have what the fake sales of these users add to
-- `p_base`. 0 = every single day is right.
create function pg_temp.wrong_days(r jsonb, p_base jsonb, p_sellers text[])
returns int language sql as $$
  select count(*)::int
  from jsonb_array_elements(r->'rows') x
  where (x->>'sales')::int is distinct from
    coalesce(pg_temp.on_day(p_base, (x->>'day')::date, 'sales'), 0)
      + (select count(*)::int from fake_sales s where s.day = (x->>'day')::date and s.seller = any (p_sellers));
$$;

-- The fake sale amounts in this month of a timezone.
create function pg_temp.fake_revenue(p_tz text, p_sellers text[])
returns numeric language sql as $$
  select coalesce(sum(s.amount), 0) from fake_sales s
  where s.seller = any (p_sellers) and s.day >= pg_temp.month(p_tz) and s.day < pg_temp.month(p_tz, -1);
$$;

create function pg_temp.fake_owed(p_sellers text[])
returns numeric language sql as $$
  select (select coalesce(sum(s.commission), 0) from fake_sales s where s.seller = any (p_sellers))
    - (select coalesce(sum(p.amount), 0) from fake_payments p where p.seller = any (p_sellers));
$$;

create function pg_temp.fake_earned(p_tz text, p_seller text)
returns numeric language sql as $$
  select coalesce(sum(s.commission), 0) from fake_sales s
  where s.seller = p_seller and s.day >= pg_temp.month(p_tz) and s.day < pg_temp.month(p_tz, -1);
$$;

-- ---- users, as postgres -------------------------------------------------------
insert into auth.users (id, aud, role, email)
select pg_temp.uid(u), 'authenticated', 'authenticated', 'rls-' || u || '@test.invalid'
from unnest(array['a', 'b', 'c', 'd', 'e', '9']) u;
update public.profiles set username = 'rls_a' where id = pg_temp.uid('a');
update public.profiles set username = 'rls_b', timezone = 'Pacific/Kiritimati' where id = pg_temp.uid('b');
update public.profiles set username = 'rls_c', role = 'admin', timezone = 'Pacific/Pago_Pago' where id = pg_temp.uid('c');
update public.profiles set username = 'rls_d', is_active = false, deactivated_at = now() where id = pg_temp.uid('d');
update public.profiles set username = 'rls_e', role = 'admin', is_active = false, deactivated_at = now()
  where id = pg_temp.uid('e');
update public.profiles set username = 'rls_n' where id = pg_temp.uid('9');

-- ---- the team's numbers before any fake row -----------------------------------
set local role authenticated;
select pg_temp.as_user('c');
insert into baseline values ('daily', pg_temp.daily('team')), ('earnings', pg_temp.earnings('team'));

do $$
declare r jsonb; begin
  r := pg_temp.daily('me');
  perform pg_temp.rec('A user without sales gets 0 on every day',
    r->>'ok' = 'true' and jsonb_array_length(r->'rows') >= 29 and pg_temp.total(r, 'sales') = 0, left(r::text, 200));
  r := pg_temp.earnings('me');
  perform pg_temp.rec('The admin without sales gets one row, with 0 revenue',
    (r->>'count')::int = 1 and (r->>'revenue_month')::numeric = 0, r::text);
end $$;
select pg_temp.as_user('9');
do $$
declare r jsonb; begin
  r := pg_temp.earnings('me');
  perform pg_temp.rec('A caller without sales gets one row of zeros, and no revenue',
    (r->>'count')::int = 1 and (r->>'earned_month')::numeric = 0 and (r->>'paid_month')::numeric = 0
      and (r->>'owed_total')::numeric = 0 and r->'revenue_month' = 'null'::jsonb, r::text);
end $$;
reset role;

-- ---- sales, commissions, payments and calls, as postgres -----------------------
-- A: 2 this month on one day (one with €0 commission) and 1 on the 1st; last
-- month's first and last day; and the day before the range starts.
insert into fake_sales (name, seller, day, amount, commission) values
  ('a first of month', 'a', pg_temp.month('Europe/Zagreb'), 100, 10),
  ('a today', 'a', pg_temp.today('Europe/Zagreb'), 200.50, 20.50),
  ('a today, no commission', 'a', pg_temp.today('Europe/Zagreb'), 300, 0),
  ('a end of last month', 'a', pg_temp.month('Europe/Zagreb') - 1, 400, 40),
  ('a first of last month', 'a', pg_temp.month('Europe/Zagreb', 1), 800, 80),
  ('a before the range', 'a', pg_temp.month('Europe/Zagreb', 1) - 1, 1600, 160),
  -- B's today, which is in C's future
  ('b today', 'b', pg_temp.today('Pacific/Kiritimati'), 3200, 320),
  -- the admin's own: no commission
  ('c today', 'c', pg_temp.today('Pacific/Pago_Pago'), 6400, null),
  -- the deactivated user's
  ('d first of month', 'd', pg_temp.month('Pacific/Pago_Pago'), 12800, 1280);

insert into public.sales (id, company, seller_id, sold_by, sale_amount, sold_on)
select s.id, 'RLS ' || s.name, pg_temp.uid(s.seller), pg_temp.uid('c'), s.amount, s.day from fake_sales s;
insert into public.commissions (sale_id, user_id, company, sold_on, amount)
select s.id, pg_temp.uid(s.seller), 'RLS ' || s.name, s.day, s.commission from fake_sales s where s.commission is not null;

-- A's payments: last month's sale in two parts, one in each month, and the
-- oldest sale paid today. D got a part.
create temp table part (sale text, day date, amount numeric);
insert into part values
  ('a end of last month', pg_temp.month('Europe/Zagreb') - 1, 10),
  ('a end of last month', pg_temp.month('Europe/Zagreb'), 15),
  ('a before the range', pg_temp.today('Europe/Zagreb'), 160),
  ('d first of month', pg_temp.today('Pacific/Pago_Pago'), 80);
insert into public.commission_payments (commission_id, user_id, amount, paid_on, created_by)
select c.id, c.user_id, p.amount, p.day, pg_temp.uid('c')
from part p join fake_sales s on s.name = p.sale join public.commissions c on c.sale_id = s.id;
insert into fake_payments select s.seller, p.day, p.amount from part p join fake_sales s on s.name = p.sale;

-- A's three calls today, next to A's sales of today.
insert into public.status_changes (company, actor_id, from_status, to_status, is_dial, previous, created_at)
select 'RLS call', pg_temp.uid('a'), 'new', s.status, true, '{}', now()
from unnest(array['no_answer', 'pending_payment', 'lost']::public.lead_status[]) s (status);

-- A lead that C sells below.
insert into public.lists (id, owner_id, name) values (pg_temp.uid('f'), pg_temp.uid('a'), 'RLS a');
insert into public.leads (id, list_id, owner_id, company, status, demo_channel, demo_contact, agreed_price)
values (pg_temp.uid('0'), pg_temp.uid('f'), pg_temp.uid('a'), 'RLS a lead', 'pending_payment', 'email', 'x@test.invalid', 500);

-- ============================================================================
-- As caller A
-- ============================================================================
set local role authenticated;
select pg_temp.as_user('a');

do $$
declare
  r jsonb; n int;
  tz constant text := 'Europe/Zagreb';
begin
  r := pg_temp.daily('me');
  perform pg_temp.rec('A: every day has exactly A''s sales of that day', pg_temp.wrong_days(r, '{}', array['a']) = 0,
    'wrong days ' || pg_temp.wrong_days(r, '{}', array['a']));
  perform pg_temp.rec('A: 5 sales in the range; the one the day before it isn''t counted',
    pg_temp.total(r, 'sales') = 5, 'sales ' || pg_temp.total(r, 'sales'));
  perform pg_temp.rec('A: several sales and calls on one day don''t multiply (3 dials, 1 positive)',
    pg_temp.on_day(r, pg_temp.today(tz), 'sales') >= 2 and pg_temp.on_day(r, pg_temp.today(tz), 'dials') = 3
      and pg_temp.on_day(r, pg_temp.today(tz), 'positives') = 1, (r->'rows'->-1)::text);
  perform pg_temp.rec('A: still one row per day, from the 1st of last month to today',
    jsonb_array_length(r->'rows') = pg_temp.today(tz) - pg_temp.month(tz, 1) + 1
      and (r->'rows'->0->>'day')::date = pg_temp.month(tz, 1) and (r->'rows'->-1->>'day')::date = pg_temp.today(tz),
    'rows ' || jsonb_array_length(r->'rows'));

  r := pg_temp.earnings('me');
  perform pg_temp.rec('A: earned this month is the commission on this month''s sales (30.50)',
    (r->>'earned_month')::numeric = 30.50, r::text);
  perform pg_temp.rec('A: paid this month goes by payment date, for older sales too (175)',
    (r->>'paid_month')::numeric = 175, r::text);
  perform pg_temp.rec('A: owed in total is over all sales (125.50)', (r->>'owed_total')::numeric = 125.50, r::text);
  perform pg_temp.rec('A: no revenue', (r->>'count')::int = 1 and r ? 'revenue_month' and r->'revenue_month' = 'null'::jsonb, r::text);
  select count(*) into n from public.dashboard_earnings() e where e.owed_total = 125.50;
  perform pg_temp.rec('A: without an argument the scope is me', n = 1, 'rows ' || n);
  select count(*) into n from public.sales;
  perform pg_temp.rec('A: the sales table itself stays empty for A', n = 0, 'rows ' || n);

  perform pg_temp.rec('A: team is refused (42501), so no one else''s sales or revenue',
    pg_temp.refused(pg_temp.earnings('team'), '42501') and pg_temp.refused(pg_temp.daily('team'), '42501'),
    pg_temp.earnings('team')::text);
  perform pg_temp.rec('A: an unknown or null scope is refused (22023)',
    pg_temp.refused(pg_temp.earnings('everyone'), '22023') and pg_temp.refused(pg_temp.earnings(null), '22023')
      and pg_temp.refused(pg_temp.daily('everyone'), '22023') and pg_temp.refused(pg_temp.daily(null), '22023'), '');
end $$;

-- ============================================================================
-- As caller B (UTC+14)
-- ============================================================================
select pg_temp.as_user('b');
do $$
declare r jsonb; begin
  r := pg_temp.daily('me');
  perform pg_temp.rec('B: only B''s sale, on B''s today',
    pg_temp.total(r, 'sales') = 1 and (r->'rows'->-1->>'sales')::int = 1, (r->'rows'->-1)::text);
  r := pg_temp.earnings('me');
  perform pg_temp.rec('B: 320 earned, nothing paid, 320 owed, no revenue',
    (r->>'earned_month')::numeric = 320 and (r->>'paid_month')::numeric = 0 and (r->>'owed_total')::numeric = 320
      and r->'revenue_month' = 'null'::jsonb, r::text);
end $$;

-- ============================================================================
-- As admin C (UTC-11)
-- ============================================================================
select pg_temp.as_user('c');
do $$
declare
  r jsonb; me jsonb; b jsonb; want numeric;
  everyone constant text[] := array['a', 'b', 'c', 'd'];
  tz constant text := 'Pacific/Pago_Pago';
begin
  r := pg_temp.daily('me');
  perform pg_temp.rec('C: me has only the admin''s own sale',
    pg_temp.total(r, 'sales') = 1 and (r->'rows'->-1->>'sales')::int = 1, (r->'rows'->-1)::text);

  r := pg_temp.daily('team');
  select data into b from baseline where name = 'daily';
  perform pg_temp.rec('C: team has everyone''s sales on every day, the deactivated user''s too',
    pg_temp.wrong_days(r, b, everyone) = 0
      and pg_temp.on_day(r, pg_temp.month(tz), 'sales') > pg_temp.on_day(b, pg_temp.month(tz), 'sales'),
    'wrong days ' || pg_temp.wrong_days(r, b, everyone));
  perform pg_temp.rec('C: a sale dated after the admin''s today adds no row',
    (r->'rows'->-1->>'day')::date = pg_temp.today(tz) and pg_temp.on_day(r, pg_temp.today('Pacific/Kiritimati'), 'sales') is null,
    (r->'rows'->-1)::text);

  select data into b from baseline where name = 'earnings';
  r := pg_temp.earnings('team');
  me := pg_temp.earnings('me');
  want := pg_temp.fake_revenue(tz, everyone);
  perform pg_temp.rec('C: team revenue grew by everyone''s sale amounts of this month',
    (r->>'revenue_month')::numeric - (b->>'revenue_month')::numeric = want and want >= 19200,
    '+' || ((r->>'revenue_month')::numeric - (b->>'revenue_month')::numeric) || ' of ' || want);
  perform pg_temp.rec('C: me revenue is the admin''s own (6400)', (me->>'revenue_month')::numeric = 6400, me::text);
  want := pg_temp.fake_owed(everyone);
  perform pg_temp.rec('C: owed is the whole team''s, the deactivated user''s too (+1645.50)',
    want = 1645.50 and (r->>'owed_total')::numeric - (b->>'owed_total')::numeric = want,
    '+' || ((r->>'owed_total')::numeric - (b->>'owed_total')::numeric) || ' of ' || want);
  perform pg_temp.rec('C: owed is the same in me and team', me->'owed_total' = r->'owed_total', me::text);
  perform pg_temp.rec('C: earned and paid are null for the admin, in both scopes',
    r->'earned_month' = 'null'::jsonb and r->'paid_month' = 'null'::jsonb
      and me->'earned_month' = 'null'::jsonb and me->'paid_month' = 'null'::jsonb, r::text);
  perform pg_temp.rec('C: an unknown scope is refused (22023)', pg_temp.refused(pg_temp.earnings('everyone'), '22023'), '');
end $$;

-- ============================================================================
-- Through the app's functions: sell A's lead, move the sale, pay, cancel
-- ============================================================================
create temp table steps (step text primary key, data jsonb);
grant all on steps to public;

-- What A and C see now.
create function pg_temp.snap(p_step text)
returns void language plpgsql as $$
begin
  perform pg_temp.as_user('a');
  insert into steps values (p_step, jsonb_build_object('daily', pg_temp.daily('me'), 'earnings', pg_temp.earnings('me')));
  perform pg_temp.as_user('c');
  update steps set data = data || jsonb_build_object('team_daily', pg_temp.daily('team'), 'team', pg_temp.earnings('team'))
    where step = p_step;
end $$;

do $$
declare
  v_sale uuid; s0 jsonb; s1 jsonb; s2 jsonb; s3 jsonb; b jsonb;
  everyone constant text[] := array['a', 'b', 'c', 'd'];
  -- A day both of them have had, in the month before C's, so it is never A's this month.
  moved constant date := pg_temp.month('Pacific/Pago_Pago') - 1;
begin
  select data into b from baseline where name = 'daily';
  perform pg_temp.snap('before');

  v_sale := (public.mark_sold(pg_temp.uid('0'), 500, 50, pg_temp.today('Pacific/Pago_Pago')) ->> 'sale_id')::uuid;
  insert into fake_sales values (v_sale, 'a sold now', 'a', pg_temp.today('Pacific/Pago_Pago'), 500, 50);
  perform pg_temp.snap('sold');
  select data into s0 from steps where step = 'before';
  select data into s1 from steps where step = 'sold';
  perform pg_temp.rec('Sold: one more sale for A and for the team, and no dial',
    pg_temp.total(s1->'daily', 'sales') = pg_temp.total(s0->'daily', 'sales') + 1
      and pg_temp.wrong_days(s1->'daily', '{}', array['a']) = 0 and pg_temp.wrong_days(s1->'team_daily', b, everyone) = 0
      and pg_temp.total(s1->'daily', 'dials') = pg_temp.total(s0->'daily', 'dials'), '');
  perform pg_temp.rec('Sold: A earned and is owed 50 more, and the admin sees both',
    (s1->'earnings'->>'earned_month')::numeric = pg_temp.fake_earned('Europe/Zagreb', 'a')
      and (s1->'earnings'->>'owed_total')::numeric = 175.50
      and (s1->'team'->>'owed_total')::numeric - (s0->'team'->>'owed_total')::numeric = 50
      and (s1->'team'->>'revenue_month')::numeric - (s0->'team'->>'revenue_month')::numeric = 500, (s1->'earnings')::text);

  perform public.update_sale(v_sale, 500, 50, moved);
  update fake_sales set day = moved where id = v_sale;
  perform pg_temp.snap('moved');
  select data into s2 from steps where step = 'moved';
  perform pg_temp.rec('Moved to last month: it counts there, not in this month, and is still owed',
    pg_temp.wrong_days(s2->'daily', '{}', array['a']) = 0 and pg_temp.wrong_days(s2->'team_daily', b, everyone) = 0
      and (s2->'earnings'->>'earned_month')::numeric = 30.50 and (s2->'earnings'->>'owed_total')::numeric = 175.50
      and s2->'team'->'revenue_month' = s0->'team'->'revenue_month', (s2->'earnings')::text);

  perform public.cancel_sale(v_sale);
  delete from fake_sales where id = v_sale;
  perform pg_temp.snap('cancelled');
  select data into s3 from steps where step = 'cancelled';
  perform pg_temp.rec('Cancelled: everything is as before the sale', s3 = s0, (s3->'earnings')::text);
end $$;

-- ============================================================================
-- Refused: deactivated users, no profile, anon
-- ============================================================================
select pg_temp.as_user('d');
do $$
begin
  perform pg_temp.rec('D (inactive caller): me and team are refused (42501)',
    pg_temp.refused(pg_temp.earnings('me'), '42501') and pg_temp.refused(pg_temp.earnings('team'), '42501')
      and pg_temp.refused(pg_temp.daily('me'), '42501'), pg_temp.earnings('me')::text);
end $$;
select pg_temp.as_user('e');
do $$
begin
  perform pg_temp.rec('E (inactive admin): me and team are refused (42501)',
    pg_temp.refused(pg_temp.earnings('me'), '42501') and pg_temp.refused(pg_temp.earnings('team'), '42501')
      and pg_temp.refused(pg_temp.daily('team'), '42501'), pg_temp.earnings('team')::text);
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ff","role":"authenticated"}', true);
do $$
begin
  perform pg_temp.rec('A user without a profile is refused (42501)',
    pg_temp.refused(pg_temp.earnings('me'), '42501'), pg_temp.earnings('me')::text);
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare r jsonb; begin
  r := pg_temp.earnings('me');
  perform pg_temp.rec('anon can''t execute dashboard_earnings (42501)',
    pg_temp.refused(r, '42501') and r->>'message' like 'permission denied%', r::text);
  r := pg_temp.daily('me');
  perform pg_temp.rec('anon still can''t execute dashboard_daily (42501)',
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
