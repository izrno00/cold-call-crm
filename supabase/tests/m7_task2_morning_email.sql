-- M7 task 2: checks for the morning email: who gets one, when, and what is in it.
-- Apply supabase/migrations/20261214130000_morning_email.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved, and no email is sent. It
-- creates fake users, calls the functions with the role `service_role`, and
-- reports one PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.
--
-- The users:
--   A  caller in Zagreb, with leads in every section
--   B  caller in Auckland (13 hours ahead of UTC in December)
--   C  admin in Zagreb, with no leads of their own
--   D  caller in Los Angeles (8 hours behind UTC)
--   E  caller in Zagreb with nothing to do
--   F  caller in Kolkata (5:30 ahead of UTC)
--
-- Time is passed in, so the day it runs doesn't matter. Only these users are
-- checked, so the real data doesn't either.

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

-- One user's row at a time, as the service role sees it. Null: no email.
create function pg_temp.mail(p_user text, p_now timestamptz)
returns jsonb language plpgsql as $$
declare v jsonb; begin
  perform set_config('role', 'service_role', true);
  select to_jsonb(r) into v from public.morning_email_recipients(p_now) r where r.user_id = pg_temp.uid(p_user);
  perform set_config('role', 'none', true);
  return v;
end $$;

-- The companies of a section, in order: "One, Two".
create function pg_temp.names(p_mail jsonb, p_section text)
returns text language sql as $$
  select coalesce(string_agg(replace(i ->> 'company', 'RLS ', ''), ', ' order by n), '')
  from jsonb_array_elements(p_mail -> p_section) with ordinality x (i, n);
$$;

create function pg_temp.add_lead(p_user text, p_company text, p_status text, p_at timestamptz default null)
returns void language sql as $$
  insert into public.leads (list_id, owner_id, company, phone, status, callback_at, follow_up_at, demo_link,
    demo_channel, demo_contact, agreed_price)
  select l.id, l.owner_id, 'RLS ' || p_company, '099 1', p_status::public.lead_status,
    case when p_status = 'call_later' then p_at end,
    case when p_status in ('demo_sent', 'no_answer') then p_at end,
    case when p_status = 'demo_sent' then 'https://example.com' end,
    'email', 'x@test.invalid', case when p_status = 'pending_payment' then 100 end
  from public.lists l where l.owner_id = pg_temp.uid(p_user);
$$;

-- ---- users, as postgres -------------------------------------------------------
insert into auth.users (id, aud, role, email)
select pg_temp.uid(u), 'authenticated', 'authenticated', 'rls-' || u || '@test.invalid'
from unnest(array['a', 'b', 'c', 'd', 'e', 'f']) u;
update public.profiles p set username = 'rls_' || x.u, timezone = x.tz, role = x.role::public.user_role
from (values
  ('a', 'Europe/Zagreb', 'caller'), ('b', 'Pacific/Auckland', 'caller'), ('c', 'Europe/Zagreb', 'admin'),
  ('d', 'America/Los_Angeles', 'caller'), ('e', 'Europe/Zagreb', 'caller'), ('f', 'Asia/Kolkata', 'caller')
) x (u, tz, role)
where p.id = pg_temp.uid(x.u);
insert into public.lists (owner_id, name)
select pg_temp.uid(u), 'RLS' from unnest(array['a', 'b', 'c', 'd', 'e', 'f']) u;

-- ============================================================================
-- The hour
-- ============================================================================
do $$
declare v jsonb; begin
  -- Wednesday, 16 December 2026. Zagreb is UTC+1.
  perform pg_temp.add_lead('a', 'Today', 'call_later', '2026-12-16 14:30+01');
  perform pg_temp.rec('07:59: not yet', pg_temp.mail('a', '2026-12-16 07:59:59+01') is null);
  v := pg_temp.mail('a', '2026-12-16 08:00+01');
  perform pg_temp.rec('08:00: an email, with the address, the name, the timezone and the local day',
    v ->> 'email' = 'rls-a@test.invalid' and v ->> 'username' = 'rls_a' and v ->> 'timezone' = 'Europe/Zagreb'
      and v ->> 'local_day' = '2026-12-16', v::text);
  perform pg_temp.rec('08:59: still', pg_temp.mail('a', '2026-12-16 08:59:59+01') is not null);
  perform pg_temp.rec('09:00: too late', pg_temp.mail('a', '2026-12-16 09:00+01') is null);
  perform pg_temp.rec('20:00: not in the evening', pg_temp.mail('a', '2026-12-16 20:00+01') is null);

  perform pg_temp.add_lead('b', 'Today', 'call_later', '2026-12-16 14:30+13');
  perform pg_temp.add_lead('d', 'Today', 'call_later', '2026-12-16 14:30-08');
  perform pg_temp.add_lead('f', 'Today', 'call_later', '2026-12-16 14:30+05:30');
  v := pg_temp.mail('b', '2026-12-15 19:00+00');
  perform pg_temp.rec('Auckland: 08:00 there, and the day is already the 16th',
    v ->> 'local_day' = '2026-12-16' and pg_temp.names(v, 'callbacks') = 'Today', v::text);
  perform pg_temp.rec('... while Zagreb and Los Angeles get nothing',
    pg_temp.mail('a', '2026-12-15 19:00+00') is null and pg_temp.mail('d', '2026-12-15 19:00+00') is null);
  v := pg_temp.mail('d', '2026-12-16 16:00+00');
  perform pg_temp.rec('Los Angeles: 08:00 there, 21 hours later',
    v ->> 'local_day' = '2026-12-16' and pg_temp.names(v, 'callbacks') = 'Today', v::text);
  perform pg_temp.rec('Kolkata is half an hour off: not at 02:15 UTC (07:45), but at 03:00 (08:30)',
    pg_temp.mail('f', '2026-12-16 02:15+00') is null and pg_temp.mail('f', '2026-12-16 03:00+00') is not null);
end $$;

-- ============================================================================
-- Both daylight-saving days in Zagreb
-- ============================================================================
do $$
declare v jsonb; begin
  delete from public.leads where owner_id = pg_temp.uid('a');
  -- 28 March 2027, 23 hours long: UTC+1 until 02:00, then UTC+2.
  perform pg_temp.add_lead('a', 'Last minute', 'call_later', '2027-03-28 23:59+02');
  perform pg_temp.add_lead('a', 'Midnight', 'call_later', '2027-03-29 00:00+02');
  perform pg_temp.add_lead('a', 'Due Thursday', 'demo_sent', '2027-03-25 00:00+01');
  perform pg_temp.add_lead('a', 'Due Friday', 'demo_sent', '2027-03-26 00:00+01');
  perform pg_temp.rec('Clocks go forward: at 07:00 UTC it is already 09:00', pg_temp.mail('a', '2027-03-28 07:00+00') is null);
  v := pg_temp.mail('a', '2027-03-28 06:00+00');
  perform pg_temp.rec('... and the email goes at 06:00 UTC', v ->> 'local_day' = '2027-03-28', v::text);
  perform pg_temp.rec('... today ends at the new midnight', pg_temp.names(v, 'callbacks') = 'Last minute', v::text);
  perform pg_temp.rec('... and a follow-up is overdue from the 3rd calendar day',
    pg_temp.names(v, 'overdue') = 'Due Thursday' and pg_temp.names(v, 'follow_ups') = 'Due Friday', v::text);

  delete from public.leads where owner_id = pg_temp.uid('a');
  -- 31 October 2027, 25 hours long: UTC+2 until 03:00, then UTC+1.
  perform pg_temp.add_lead('a', 'Last minute', 'call_later', '2027-10-31 23:59+01');
  perform pg_temp.add_lead('a', 'Midnight', 'call_later', '2027-11-01 00:00+01');
  perform pg_temp.add_lead('a', 'Due Thursday', 'demo_sent', '2027-10-28 00:00+02');
  perform pg_temp.add_lead('a', 'Due Friday', 'demo_sent', '2027-10-29 00:00+02');
  perform pg_temp.rec('Clocks go back: at 06:00 UTC it is only 07:00', pg_temp.mail('a', '2027-10-31 06:00+00') is null);
  v := pg_temp.mail('a', '2027-10-31 07:00+00');
  perform pg_temp.rec('... and the email goes at 07:00 UTC', v ->> 'local_day' = '2027-10-31', v::text);
  perform pg_temp.rec('... today is 25 hours long', pg_temp.names(v, 'callbacks') = 'Last minute', v::text);
  perform pg_temp.rec('... and a follow-up is overdue from the 3rd calendar day',
    pg_temp.names(v, 'overdue') = 'Due Thursday' and pg_temp.names(v, 'follow_ups') = 'Due Friday', v::text);
end $$;

-- ============================================================================
-- The sections
-- ============================================================================
do $$
declare v jsonb; i jsonb; begin
  delete from public.leads where owner_id = pg_temp.uid('a');
  perform pg_temp.add_lead('a', 'Missed yesterday', 'call_later', '2026-12-15 16:00+01');
  perform pg_temp.add_lead('a', 'Missed today', 'call_later', '2026-12-16 07:30+01');
  perform pg_temp.add_lead('a', 'Just passed', 'call_later', '2026-12-16 07:59:59+01');
  perform pg_temp.add_lead('a', 'Right now', 'call_later', '2026-12-16 08:00+01');
  perform pg_temp.add_lead('a', 'Afternoon', 'call_later', '2026-12-16 14:30+01');
  perform pg_temp.add_lead('a', 'Tonight', 'call_later', '2026-12-16 23:59+01');
  perform pg_temp.add_lead('a', 'Tomorrow', 'call_later', '2026-12-17 00:00+01');
  perform pg_temp.add_lead('a', 'Due 13', 'demo_sent', '2026-12-13 00:00+01');
  perform pg_temp.add_lead('a', 'Due 14', 'demo_sent', '2026-12-14 00:00+01');
  perform pg_temp.add_lead('a', 'Due 15, no answer', 'no_answer', '2026-12-15 00:00+01');
  perform pg_temp.add_lead('a', 'Due 16', 'demo_sent', '2026-12-16 00:00+01');
  perform pg_temp.add_lead('a', 'Due 17', 'demo_sent', '2026-12-17 00:00+01');
  perform pg_temp.add_lead('a', 'New', 'new');
  perform pg_temp.add_lead('a', 'No answer', 'no_answer');
  perform pg_temp.add_lead('a', 'Lost', 'lost');
  perform pg_temp.add_lead('a', 'Waits for the admin', 'demo_awaiting');
  perform pg_temp.add_lead('e', 'New', 'new');
  perform pg_temp.add_lead('e', 'Tomorrow', 'call_later', '2026-12-17 00:00+01');
  perform pg_temp.add_lead('e', 'Due tomorrow', 'demo_sent', '2026-12-17 00:00+01');

  v := pg_temp.mail('a', '2026-12-16 08:00+01');
  perform pg_temp.rec('Overdue: callbacks that have passed and follow-ups from the 3rd day on, oldest first',
    pg_temp.names(v, 'overdue') = 'Due 13, Missed yesterday, Missed today, Just passed', pg_temp.names(v, 'overdue'));
  perform pg_temp.rec('Callbacks today: from now to midnight, by time',
    pg_temp.names(v, 'callbacks') = 'Right now, Afternoon, Tonight', pg_temp.names(v, 'callbacks'));
  perform pg_temp.rec('Follow-ups due: the due day and two more, also after a No answer',
    pg_temp.names(v, 'follow_ups') = 'Due 14, Due 15, no answer, Due 16', pg_temp.names(v, 'follow_ups'));
  perform pg_temp.rec('The totals are right',
    v ->> 'overdue_total' = '4' and v ->> 'callbacks_total' = '3' and v ->> 'follow_ups_total' = '3', v::text);

  i := v -> 'overdue' -> 0;
  perform pg_temp.rec('An item has exactly the lead, its list, the company, the phone, the kind and the time',
    (select string_agg(k, ',' order by k) from jsonb_object_keys(i) k) = 'at,company,kind,lead_id,list_id,phone'
      and i ->> 'kind' = 'follow_up' and i ->> 'phone' = '099 1' and (i ->> 'at')::timestamptz = '2026-12-13 00:00+01'
      and exists (select 1 from public.leads l where l.id = (i ->> 'lead_id')::uuid and l.list_id = (i ->> 'list_id')::uuid),
    i::text);
  perform pg_temp.rec('... and a callback says it is one', v -> 'overdue' -> 1 ->> 'kind' = 'callback', (v -> 'overdue' -> 1)::text);

  perform pg_temp.rec('Nothing to list: no email', pg_temp.mail('e', '2026-12-16 08:00+01') is null);
  v := pg_temp.mail('e', '2026-12-17 08:00+01');
  perform pg_temp.rec('... but the day after there is one',
    pg_temp.names(v, 'overdue') = 'Tomorrow' and pg_temp.names(v, 'follow_ups') = 'Due tomorrow', v::text);
  perform pg_temp.rec('... with empty sections as 0 and []', v ->> 'callbacks_total' = '0' and v -> 'callbacks' = '[]', v::text);

  for n in 1..12 loop
    perform pg_temp.add_lead('e', 'Many ' || n, 'call_later', '2026-12-16 10:00+01'::timestamptz + n * interval '1 minute');
  end loop;
  v := pg_temp.mail('e', '2026-12-16 08:00+01');
  perform pg_temp.rec('More than 10 in a section: the first 10, and the real total',
    v ->> 'callbacks_total' = '12'
      and pg_temp.names(v, 'callbacks') = 'Many 1, Many 2, Many 3, Many 4, Many 5, Many 6, Many 7, Many 8, Many 9, Many 10', v::text);
end $$;

-- ============================================================================
-- Who gets none
-- ============================================================================
do $$
declare v_at constant timestamptz := '2026-12-16 08:00+01'; n int; begin
  update public.profiles set morning_email_enabled = false where id = pg_temp.uid('a');
  perform pg_temp.rec('Switch off: none', pg_temp.mail('a', v_at) is null);
  update public.profiles set morning_email_enabled = true, is_active = false where id = pg_temp.uid('a');
  perform pg_temp.rec('Inactive: none', pg_temp.mail('a', v_at) is null);
  update public.profiles set is_active = true, username = null where id = pg_temp.uid('a');
  perform pg_temp.rec('Not onboarded: none', pg_temp.mail('a', v_at) is null);
  update public.profiles set username = 'rls_a' where id = pg_temp.uid('a');
  perform pg_temp.rec('All back to normal: one', pg_temp.mail('a', v_at) is not null);

  perform set_config('role', 'service_role', true);
  perform public.mark_morning_email_sent(pg_temp.uid('a'), '2026-12-16');
  perform set_config('role', 'none', true);
  select count(*) into n from public.profiles p where p.last_morning_email_on = '2026-12-16' and p.username::text like 'rls\__';
  perform pg_temp.rec('mark_morning_email_sent changes only that user', n = 1, n::text);
  perform pg_temp.rec('Already sent today: none', pg_temp.mail('a', v_at) is null and pg_temp.mail('a', v_at + interval '15 minutes') is null);
  perform pg_temp.rec('... but the others still get theirs', pg_temp.mail('e', v_at) is not null);
  perform pg_temp.rec('... and tomorrow there is a new one: overdue leads come back every day',
    pg_temp.names(pg_temp.mail('a', v_at + interval '1 day'), 'overdue') like 'Due 13, Due 14, Missed yesterday%');
end $$;

-- ============================================================================
-- The admin's queue
-- ============================================================================
do $$
declare v jsonb; v_demo int; v_payment int; v_at constant timestamptz := '2026-12-16 08:00+01'; begin
  perform pg_temp.add_lead('a', 'Wants to pay', 'pending_payment');
  perform pg_temp.add_lead('c', 'New', 'new');
  select count(*) filter (where l.status = 'demo_awaiting'), count(*) filter (where l.status = 'pending_payment')
    into v_demo, v_payment from public.leads l;

  v := pg_temp.mail('c', v_at);
  perform pg_temp.rec('An admin with nothing but the queue gets an email, with both counts',
    (v ->> 'queue_demo')::int = v_demo and (v ->> 'queue_payment')::int = v_payment and v_demo > 0 and v_payment > 0, v::text);
  perform pg_temp.rec('... without the callers'' callbacks and follow-ups',
    v ->> 'overdue_total' = '0' and v ->> 'callbacks_total' = '0' and v ->> 'follow_ups_total' = '0', v::text);
  perform pg_temp.add_lead('c', 'Own', 'call_later', '2026-12-16 12:00+01');
  perform pg_temp.rec('... and with their own ones', pg_temp.names(pg_temp.mail('c', v_at), 'callbacks') = 'Own');

  v := pg_temp.mail('e', v_at);
  perform pg_temp.rec('A caller never gets queue counts', v -> 'queue_demo' = 'null' and v -> 'queue_payment' = 'null', v::text);

  -- Back to the real queue, which the script never touches. Empty (as on a fresh
  -- database) it is 0 and 0, and then no reason for an email.
  delete from public.leads l
    where l.owner_id = pg_temp.uid('a') and l.status in ('demo_awaiting', 'pending_payment');
  select count(*) filter (where l.status = 'demo_awaiting'), count(*) filter (where l.status = 'pending_payment')
    into v_demo, v_payment from public.leads l;
  v := pg_temp.mail('c', v_at);
  perform pg_temp.rec('Leads that left the queue aren''t counted any more',
    (v ->> 'queue_demo')::int = v_demo and (v ->> 'queue_payment')::int = v_payment, v::text);
  delete from public.leads l where l.owner_id = pg_temp.uid('c');
  perform pg_temp.rec('An admin with no leads to call gets an email only if somebody waits in the queue',
    (pg_temp.mail('c', v_at) is null) = (v_demo + v_payment = 0), 'waiting: ' || (v_demo + v_payment));
end $$;

-- ============================================================================
-- Who may call the functions
-- ============================================================================
do $$
declare v_role text; v_sql text; v_user text; v_code text; begin
  foreach v_role in array array['authenticated', 'anon'] loop
    foreach v_sql in array array[
      'select count(*) from public.morning_email_recipients()',
      format('select public.mark_morning_email_sent(%L, %L)', pg_temp.uid('e'), '2026-12-16')
    ] loop
      -- As the admin: not even they can.
      v_user := case when v_role = 'anon' then '' else pg_temp.uid('c')::text end;
      perform set_config('request.jwt.claims', json_build_object('sub', v_user, 'role', v_role)::text, true);
      perform set_config('role', v_role, true);
      v_code := 'none';
      begin
        execute v_sql;
      exception when others then
        v_code := sqlstate;
      end;
      perform set_config('role', 'none', true);
      perform pg_temp.rec(v_role || ' can''t call ' || substring(v_sql from 'public\.(\w+)'), v_code = '42501', v_code);
    end loop;
  end loop;

  perform set_config('request.jwt.claims', json_build_object('sub', pg_temp.uid('a'), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_code := 'none';
  begin
    update public.profiles set last_morning_email_on = null where id = pg_temp.uid('a');
  exception when others then
    v_code := sqlstate;
  end;
  perform set_config('role', 'none', true);
  perform pg_temp.rec('A user can''t reset their own last_morning_email_on', v_code = '42501', v_code);
end $$;

-- ---- report -----------------------------------------------------------------
-- The SQL editor shows only the last statement, so the report is raised as an
-- error. That also aborts the transaction, so nothing is ever saved.
do $$
declare r text;
begin
  select string_agg(case when ok then 'PASS  ' else 'FAIL  ' end || test || '  [' || detail || ']', E'\n' order by n)
    into r from results;
  raise exception E'RLS RESULTS (rolled back):\n%', r;
end $$;
