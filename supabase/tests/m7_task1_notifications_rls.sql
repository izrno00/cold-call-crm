-- M7 task 1: checks for `notifications`: who gets one, when, and what they can do with it.
-- Apply supabase/migrations/20261214120000_notifications.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved. It creates fake users,
-- impersonates them with the role `authenticated` + `request.jwt.claims`,
-- and reports one PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.
--
-- The users:
--   A  caller: owns the leads, sends and sells
--   B  caller: the receiver
--   C  admin, who does everything an admin does here
--   D  a second admin, who does nothing
--   E  an inactive admin
--   F  caller, who gets deactivated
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

-- Runs a query that returns one value: { ok:true, data } or { ok:false, code, message }.
create function pg_temp.try(p_sql text)
returns jsonb language plpgsql as $$
declare v jsonb; begin
  execute 'select to_jsonb(x) from (' || p_sql || ') as t (x)' into v;
  return jsonb_build_object('ok', true, 'data', v);
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

-- The same for a statement: `data` is the number of rows it changed.
create function pg_temp.try_run(p_sql text)
returns jsonb language plpgsql as $$
declare n bigint; begin
  execute p_sql;
  get diagnostics n = row_count;
  return jsonb_build_object('ok', true, 'data', n);
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

-- Does one of the two as a user, and comes back as postgres.
create function pg_temp.act(p_user text, p_sql text, p_run boolean default false)
returns jsonb language plpgsql as $$
declare r jsonb; begin
  perform set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  if p_run then r := pg_temp.try_run(p_sql); else r := pg_temp.try(p_sql); end if;
  perform set_config('role', 'none', true);
  return r;
end $$;

create temp table ids (name text primary key, id uuid not null default gen_random_uuid());
grant all on ids to public;
create function pg_temp.id(p_name text)
returns uuid language sql as $$ select i.id from ids i where i.name = p_name; $$;

-- The notifications of the fake users since the last call, as
-- "a:demo_sent, c:queue_new", in order of user and type. "" when there are none.
create temp table seen (id uuid primary key);
create function pg_temp.fresh()
returns text language plpgsql as $$
declare v text; begin
  select coalesce(string_agg(substr(n.user_id::text, 35, 1) || ':' || n.type, ', ' order by n.user_id, n.type::text), '') into v
  from public.notifications n
  where n.user_id in (select pg_temp.uid(u) from unnest(array['a', 'b', 'c', 'd', 'e', 'f']) u)
    and not exists (select 1 from seen s where s.id = n.id);
  insert into seen select n.id from public.notifications n on conflict do nothing;
  return v;
end $$;

-- A check: the action worked, and these are the only new notifications.
create function pg_temp.expect(p_test text, r jsonb, p_want text)
returns void language plpgsql as $$
declare v text := pg_temp.fresh(); begin
  perform pg_temp.rec(p_test, r->>'ok' = 'true' and v = p_want,
    'got "' || v || '"' || case when r->>'ok' = 'true' then '' else ' ' || r::text end);
end $$;

-- The newest one of a user and type.
create function pg_temp.latest(p_user text, p_type text, p_company text default null)
returns public.notifications language sql as $$
  select n from public.notifications n
  where n.user_id = pg_temp.uid(p_user) and n.type::text = p_type and (p_company is null or n.data->>'company' = p_company)
  order by n.status_change_id desc nulls last, n.id limit 1;
$$;

create function pg_temp.set_status(p_lead text, p_status text, p_details text default '{}')
returns text language sql as $$
  select format('select public.set_lead_status(%L, %L, %L)', pg_temp.id(p_lead), p_status, p_details);
$$;

-- ---- users and their data, as postgres ----------------------------------------
insert into auth.users (id, aud, role, email)
select pg_temp.uid(u), 'authenticated', 'authenticated', 'rls-' || u || '@test.invalid'
from unnest(array['a', 'b', 'c', 'd', 'e', 'f']) u;
update public.profiles set username = 'rls_a' where id = pg_temp.uid('a');
update public.profiles set username = 'rls_b' where id = pg_temp.uid('b');
update public.profiles set username = 'rls_c', role = 'admin' where id = pg_temp.uid('c');
update public.profiles set username = 'rls_d', role = 'admin' where id = pg_temp.uid('d');
update public.profiles set username = 'rls_e', role = 'admin', is_active = false, deactivated_at = now() where id = pg_temp.uid('e');
update public.profiles set username = 'rls_f' where id = pg_temp.uid('f');

-- The first letter of a lead says which list it is in: W, X and Y are lists of A.
create temp table plan (letter text primary key, owner text, list text);
insert into plan values
  ('a', 'a', 'A own'), ('c', 'c', 'C own'), ('f', 'f', 'F own'),
  ('w', 'a', 'A whole'), ('x', 'a', 'A declined');
insert into ids (name) select 'list ' || p.letter from plan p;
insert into public.lists (id, owner_id, name)
select pg_temp.id('list ' || p.letter), pg_temp.uid(p.owner), p.list from plan p;

insert into ids (name)
select 'a ' || n from unnest(array['One', 'Two', 'Three', 'Sale 1', 'Sale 2', 'Sale 3', 'Sale 4', 'Sale 5']) n
union all select 'c ' || n from unnest(array['One', 'Two']) n
union all select 'w ' || n from unnest(array['One', 'Two']) n
union all select 'f One' union all select 'x One';
insert into public.leads (id, list_id, owner_id, company, phone)
select i.id, pg_temp.id('list ' || p.letter), pg_temp.uid(p.owner), 'RLS ' || i.name, '099 1'
from ids i join plan p on p.letter = left(i.name, 1)
where i.name not like 'list %';

select pg_temp.fresh();

-- ============================================================================
-- Status changes
-- ============================================================================
do $$
declare r jsonb; v public.notifications; n int; begin
  -- A caller asks for a demo.
  r := pg_temp.act('a', pg_temp.set_status('a One', 'demo_awaiting', '{"demo_channel": "email", "demo_contact": "x@test.invalid"}'));
  perform pg_temp.expect('Demo awaiting by a caller: each active admin gets one, the inactive one and the caller none', r, 'c:queue_new, d:queue_new');
  v := pg_temp.latest('c', 'queue_new');
  perform pg_temp.rec('... with the company, the caller, the status and no price; the lead and the log row',
    v.data = '{"company": "RLS a One", "username": "rls_a", "status": "demo_awaiting", "agreed_price": null}'
      and v.lead_id = pg_temp.id('a One') and v.status_change_id = (r->'data'->>'change_id')::bigint and v.read_at is null, to_jsonb(v)::text);

  r := pg_temp.act('a', pg_temp.set_status('a One', 'demo_awaiting'));
  perform pg_temp.expect('The same status again gives none', r, '');

  r := pg_temp.act('a', pg_temp.set_status('a One', 'pending_payment', '{"agreed_price": "450"}'));
  perform pg_temp.expect('Pending payment after it: one for each admin', r, 'c:queue_new, d:queue_new');
  v := pg_temp.latest('c', 'queue_new');
  perform pg_temp.rec('... with the agreed price', v.data->>'status' = 'pending_payment' and (v.data->>'agreed_price')::numeric = 450, v.data::text);

  r := pg_temp.act('a', format('select public.undo_status_change(%s)', r->'data'->>'change_id'));
  perform pg_temp.expect('Undo by the caller: works, nothing new', r, '');
  select count(*) into n from public.notifications x where x.lead_id = pg_temp.id('a One') and x.type = 'queue_new'
    and x.user_id in (pg_temp.uid('c'), pg_temp.uid('d')) and x.data->>'status' = 'demo_awaiting';
  perform pg_temp.rec('... and both admins lose that one, and keep the first', n = 2
    and not exists (select 1 from public.notifications x where x.data->>'status' = 'pending_payment' and x.lead_id = pg_temp.id('a One')), n::text);

  r := pg_temp.act('a', pg_temp.set_status('a Two', 'no_answer'));
  perform pg_temp.expect('No answer gives none', r, '');
  r := pg_temp.act('a', pg_temp.set_status('a Two', 'lost', '{"lost_reason": "too_expensive"}'));
  perform pg_temp.expect('Lost by the caller gives none', r, '');

  -- The admin sends the demo.
  r := pg_temp.act('c', pg_temp.set_status('a One', 'demo_sent', '{"demo_link": "https://demo.test/1"}'));
  perform pg_temp.expect('Demo sent by the admin: the caller gets one, nobody else', r, 'a:demo_sent');
  v := pg_temp.latest('a', 'demo_sent');
  perform pg_temp.rec('... with the company, the link, and the follow-up of the lead',
    v.data->>'company' = 'RLS a One' and v.data->>'demo_link' = 'https://demo.test/1'
      and (v.data->>'follow_up_at')::timestamptz = (select l.follow_up_at from public.leads l where l.id = pg_temp.id('a One')), v.data::text);
  r := pg_temp.act('c', pg_temp.set_status('a One', 'demo_sent', '{"demo_link": "https://demo.test/2"}'));
  perform pg_temp.expect('A demo sent again gives a new one', r, 'a:demo_sent');
  v := pg_temp.latest('a', 'demo_sent');
  perform pg_temp.rec('... with the new link', v.data->>'demo_link' = 'https://demo.test/2', v.data::text);
  r := pg_temp.act('c', format('select public.undo_status_change(%s)', r->'data'->>'change_id'));
  perform pg_temp.expect('Undo of Demo sent by the admin: works, nothing new', r, '');
  select count(*) into n from public.notifications x where x.user_id = pg_temp.uid('a') and x.type = 'demo_sent';
  perform pg_temp.rec('... and the caller has only the first one left', n = 1, n::text);

  -- The admin marks it lost.
  r := pg_temp.act('c', pg_temp.set_status('a One', 'lost', '{"lost_reason": "demo_not_bought"}'));
  perform pg_temp.expect('Lost by the admin: the caller gets one', r, 'a:lead_lost');
  v := pg_temp.latest('a', 'lead_lost');
  perform pg_temp.rec('... with the company and the reason', v.data = '{"company": "RLS a One", "lost_reason": "demo_not_bought"}', v.data::text);
  r := pg_temp.act('c', format('select public.undo_status_change(%s)', r->'data'->>'change_id'));
  perform pg_temp.expect('Undo of Lost by the admin: works, nothing new', r, '');
  select count(*) into n from public.notifications x where x.user_id = pg_temp.uid('a') and x.type = 'lead_lost';
  perform pg_temp.rec('... and it is gone', n = 0, n::text);

  -- The admin's own leads. Each step has to work, or "none" means nothing.
  r := pg_temp.act('c', pg_temp.set_status('c One', 'demo_awaiting', '{"demo_channel": "email", "demo_contact": "x@test.invalid"}'));
  perform pg_temp.expect('The admin''s own lead, Demo awaiting: none, also for the other admin', r, '');
  r := pg_temp.act('c', pg_temp.set_status('c One', 'demo_sent', '{"demo_link": "https://demo.test/3"}'));
  perform pg_temp.expect('... Demo sent: none', r, '');
  r := pg_temp.act('c', pg_temp.set_status('c One', 'pending_payment', '{"agreed_price": "450"}'));
  perform pg_temp.expect('... Pending payment: none', r, '');
  r := pg_temp.act('c', pg_temp.set_status('c One', 'lost'));
  perform pg_temp.expect('... Lost: none', r, '');
  r := pg_temp.act('c', format('select public.mark_sold(%L, 900, null, current_date - 1)', pg_temp.id('c Two')));
  perform pg_temp.expect('... Sold: none', r, '');
  r := pg_temp.act('c', format('select public.cancel_sale(%L)::text', r->'data'->>'sale_id'));
  perform pg_temp.expect('... and none when that sale is cancelled', r, '');
end $$;

-- ============================================================================
-- Transfers
-- ============================================================================
do $$
declare r jsonb; v public.notifications; t uuid; n int; begin
  r := pg_temp.act('a', format('select public.send_leads(%L, p_list_id => %L)', pg_temp.uid('b'), pg_temp.id('list w')));
  t := (r->'data'->>'transfer_id')::uuid;
  perform pg_temp.expect('A whole list sent: the receiver gets one', r, 'b:transfer_received');
  v := pg_temp.latest('b', 'transfer_received');
  perform pg_temp.rec('... with the sender, the list and the count',
    v.data = '{"username": "rls_a", "list_name": "A whole", "whole_list": true, "lead_count": 2}' and v.transfer_id = t, to_jsonb(v)::text);
  r := pg_temp.act('b', format('select public.respond_transfer(%L, true)', t));
  perform pg_temp.expect('Accepted: the sender gets one', r, 'a:transfer_accepted');
  v := pg_temp.latest('a', 'transfer_accepted');
  perform pg_temp.rec('... with the receiver, and still as a whole list, although the list is gone now',
    v.data = '{"username": "rls_b", "list_name": "A whole", "whole_list": true, "lead_count": 2}'
      and not exists (select 1 from public.lists l where l.id = pg_temp.id('list w')), v.data::text);
  select count(*) into n from public.notifications x where x.transfer_id = t and x.type = 'transfer_received' and x.read_at is not null;
  perform pg_temp.rec('... and the receiver''s "Leads received" is read', n = 1, n::text);

  r := pg_temp.act('a', format('select public.send_leads(%L, p_list_id => %L)', pg_temp.uid('b'), pg_temp.id('list x')));
  t := (r->'data'->>'transfer_id')::uuid;
  perform pg_temp.fresh();
  r := pg_temp.act('b', format('select public.respond_transfer(%L, false)', t));
  perform pg_temp.expect('Declined: the sender gets one', r, 'a:transfer_declined');
  select count(*) into n from public.notifications x where x.transfer_id = t and x.type = 'transfer_received' and x.read_at is not null;
  perform pg_temp.rec('... and the receiver''s is read', n = 1, n::text);

  r := pg_temp.act('a', format('select public.send_leads(%L, p_lead_ids => array[%L]::uuid[])', pg_temp.uid('b'), pg_temp.id('a Three')));
  t := (r->'data'->>'transfer_id')::uuid;
  perform pg_temp.expect('One lead sent: the receiver gets one', r, 'b:transfer_received');
  select * into v from public.notifications x where x.transfer_id = t;
  perform pg_temp.rec('... which isn''t a whole list', v.data->'whole_list' = 'false' and v.data->'lead_count' = '1', v.data::text);
  r := pg_temp.act('a', format('select public.cancel_transfer(%L)::text', t));
  perform pg_temp.expect('Cancelled by the sender: nothing new', r, '');
  select count(*) into n from public.notifications x where x.transfer_id = t;
  perform pg_temp.rec('... and the receiver''s "Leads received" is gone', n = 0, n::text);

  -- F has one transfer each way, and is deactivated.
  perform pg_temp.act('a', format('select public.send_leads(%L, p_lead_ids => array[%L]::uuid[])', pg_temp.uid('f'), pg_temp.id('a Three')));
  r := pg_temp.act('f', format('select public.send_leads(%L, p_lead_ids => array[%L]::uuid[])', pg_temp.uid('b'), pg_temp.id('f One')));
  perform pg_temp.expect('F gets leads and sends some: one for each receiver', r, 'b:transfer_received, f:transfer_received');
  r := pg_temp.act('c', format('select public.deactivate_user(%L, ''move'')::text', pg_temp.uid('f')));
  perform pg_temp.expect('F is deactivated: nothing new', r, '');
  select count(*) into n from public.notifications x join public.transfers s on s.id = x.transfer_id
  where pg_temp.uid('f') in (s.from_user, s.to_user);
  perform pg_temp.rec('... and both "Leads received" are gone', n = 0, n::text);
end $$;

-- ============================================================================
-- Money
-- ============================================================================
update public.leads set status = 'pending_payment', demo_channel = 'email', demo_contact = 'x@test.invalid', agreed_price = 900
where id in (select i.id from ids i where i.name like 'a Sale %' or i.name = 'w One');
do $$
declare r jsonb; v public.notifications; n int; v_sale uuid; v_unpaid uuid; v_com uuid; begin
  r := pg_temp.act('c', format('select public.mark_sold(%L, 900, 200, current_date - 1, null, true)', pg_temp.id('a Sale 1')));
  perform pg_temp.expect('Sold with "Commission already paid": exactly one, for the seller', r, 'a:sold');
  v := pg_temp.latest('a', 'sold', 'RLS a Sale 1');
  perform pg_temp.rec('... with the commission, paid, and the lead',
    v.data = '{"company": "RLS a Sale 1", "commission": 200, "paid": true}' and v.lead_id = pg_temp.id('a Sale 1') and v.status_change_id is null, to_jsonb(v)::text);
  r := pg_temp.act('c', format('select public.mark_sold(%L, 900, 0, current_date - 1, null, true)', pg_temp.id('a Sale 2')));
  v_unpaid := (r->'data'->>'sale_id')::uuid;
  perform pg_temp.expect('Sold without a commission: one', r, 'a:sold');
  v := pg_temp.latest('a', 'sold', 'RLS a Sale 2');
  perform pg_temp.rec('... with 0, not paid', v.data = '{"company": "RLS a Sale 2", "commission": 0, "paid": false}', v.data::text);

  r := pg_temp.act('c', format('select public.mark_sold(%L, 900, 100.5, current_date - 1)', pg_temp.id('a Sale 3')));
  v_sale := (r->'data'->>'sale_id')::uuid;
  perform pg_temp.expect('Sold, not paid: one', r, 'a:sold');
  r := pg_temp.act('c', format('select public.update_sale(%L, 950, 120.5, current_date - 1)::text', v_sale));
  perform pg_temp.expect('Changing a sale gives none', r, '');

  select c.id into v_com from public.commissions c where c.sale_id = v_sale;
  r := pg_temp.act('c', format('select public.record_commission_payment(%L, 20.5, current_date - 1)', v_com));
  perform pg_temp.expect('A payment: one, for the caller', r, 'a:payment_recorded');
  v := pg_temp.latest('a', 'payment_recorded');
  perform pg_temp.rec('... with the company and the amount', v.data = '{"company": "RLS a Sale 3", "amount": 20.5, "sales": 1}' and v.lead_id is null, v.data::text);
  v_com := (r->>'data')::uuid;
  r := pg_temp.act('c', format('select public.update_commission_payment(%L, 30, current_date - 1)::text', v_com));
  perform pg_temp.expect('Editing a payment gives none', r, '');
  r := pg_temp.act('c', format('select public.delete_commission_payment(%L)::text', v_com));
  perform pg_temp.expect('Deleting a payment gives none', r, '');

  r := pg_temp.act('c', format('select public.pay_all_commissions(%L, current_date - 1, null, 120.5)', pg_temp.uid('a')));
  perform pg_temp.expect('Pay all owed, one sale: one', r, 'a:payment_recorded');
  select count(*) into n from public.notifications x
  where x.user_id = pg_temp.uid('a') and x.data = '{"company": "RLS a Sale 3", "amount": 120.5, "sales": 1}';
  perform pg_temp.rec('... with its company', n = 1, n::text);

  perform pg_temp.act('c', format('select public.mark_sold(%L, 900, 50, current_date - 1)', pg_temp.id('a Sale 4')));
  perform pg_temp.act('c', format('select public.mark_sold(%L, 900, 70, current_date - 1)', pg_temp.id('a Sale 5')));
  perform pg_temp.fresh();
  r := pg_temp.act('c', format('select public.pay_all_commissions(%L, current_date - 1, null, 120)', pg_temp.uid('a')));
  perform pg_temp.expect('Pay all owed, two sales: exactly one', r, 'a:payment_recorded');
  select count(*) into n from public.notifications x where x.user_id = pg_temp.uid('a') and x.data = '{"amount": 120, "sales": 2}';
  perform pg_temp.rec('... with the total and no company', n = 1, n::text);

  r := pg_temp.act('c', format('select public.cancel_sale(%L)::text', v_unpaid));
  perform pg_temp.expect('Cancel sale: one, for the seller', r, 'a:sale_cancelled');
  v := pg_temp.latest('a', 'sale_cancelled');
  perform pg_temp.rec('... with the company and the lead', v.data = '{"company": "RLS a Sale 2"}' and v.lead_id = pg_temp.id('a Sale 2'), to_jsonb(v)::text);
  v := pg_temp.latest('a', 'sold', 'RLS a Sale 2');
  perform pg_temp.rec('... and "was marked Sold" stays', v.id is not null, to_jsonb(v)::text);

  -- A refused action leaves nothing behind.
  r := pg_temp.act('c', format('select public.pay_all_commissions(%L, current_date - 1, null, 5)', pg_temp.uid('a')));
  perform pg_temp.rec('A refused payment gives none', r->>'ok' = 'false' and pg_temp.fresh() = '', r::text);
end $$;

-- ============================================================================
-- Inactive users, deleted leads, old rows
-- ============================================================================
do $$
declare r jsonb; n int; begin
  update public.profiles set is_active = false, deactivated_at = now() where id = pg_temp.uid('b');
  r := pg_temp.act('c', format('select public.mark_sold(%L, 900, 60, current_date - 1)', pg_temp.id('w One')));
  perform pg_temp.expect('Sold on an inactive caller''s lead: none', r, '');
  r := pg_temp.act('c', format('select public.pay_all_commissions(%L, current_date - 1, null, 60)', pg_temp.uid('b')));
  perform pg_temp.expect('A payment to an inactive caller: none', r, '');
  update public.profiles set is_active = true, deactivated_at = null where id = pg_temp.uid('b');

  r := pg_temp.act('a', format('select public.delete_leads(array[%L]::uuid[])::text', pg_temp.id('a One')));
  select count(*) into n from public.notifications x
  where x.user_id = pg_temp.uid('a') and x.type = 'demo_sent' and x.lead_id is null and x.status_change_id is not null;
  perform pg_temp.rec('A deleted lead: its notification stays, without the lead', r->>'ok' = 'true' and n = 1, r::text || n);

  insert into public.notifications (user_id, type, data, created_at) values
    (pg_temp.uid('b'), 'payment_recorded', '{"old": 1}', now() - interval '91 days'),
    (pg_temp.uid('b'), 'payment_recorded', '{"old": 2}', now() - interval '89 days');
  execute (select j.command from cron.job j where j.jobname = 'notifications-cleanup');
  select count(*) into n from public.notifications x where x.user_id = pg_temp.uid('b') and x.data ? 'old';
  perform pg_temp.rec('The daily job deletes a row of 91 days and keeps one of 89', n = 1, n::text);
end $$;

-- ============================================================================
-- What a user can do with them
-- ============================================================================
do $$
declare r jsonb; n int; m int; v_mine uuid; v_other uuid; begin
  select count(*) into n from public.notifications x where x.user_id = pg_temp.uid('a');
  r := pg_temp.act('a', 'select count(*) from public.notifications');
  perform pg_temp.rec('A caller reads exactly their own', n > 5 and (r->>'data')::int = n, r::text || n);
  select count(*) into m from public.notifications x where x.user_id = pg_temp.uid('c');
  r := pg_temp.act('c', 'select count(*) from public.notifications');
  perform pg_temp.rec('So does an admin: no one else''s', m > 0 and (r->>'data')::int = m, r::text || m);

  select x.id into v_mine from public.notifications x where x.user_id = pg_temp.uid('a') and x.read_at is null limit 1;
  select x.id into v_other from public.notifications x where x.user_id = pg_temp.uid('c') and x.read_at is null limit 1;
  r := pg_temp.act('a', format('update public.notifications set read_at = now() where id = %L', v_mine), true);
  perform pg_temp.rec('A user marks their own as read', r->>'ok' = 'true' and r->>'data' = '1', r::text);
  r := pg_temp.act('a', format('update public.notifications set read_at = now() where id = %L', v_other), true);
  perform pg_temp.rec('... but not someone else''s', r->>'data' = '0', r::text);
  r := pg_temp.act('c', format('update public.notifications set read_at = null where id = %L', v_mine), true);
  perform pg_temp.rec('... and an admin not a caller''s', r->>'data' = '0', r::text);
  r := pg_temp.act('a', format('update public.notifications set data = ''{}'' where id = %L', v_mine), true);
  perform pg_temp.rec('Another column can''t be changed: data', r->>'code' = '42501', r::text);
  r := pg_temp.act('a', format('update public.notifications set user_id = %L where id = %L', pg_temp.uid('b'), v_mine), true);
  perform pg_temp.rec('... or user_id', r->>'code' = '42501', r::text);
  r := pg_temp.act('a', format('insert into public.notifications (user_id, type) values (%L, ''sold'')', pg_temp.uid('a')), true);
  perform pg_temp.rec('Nobody can insert one, not even for themselves', r->>'code' = '42501', r::text);
  r := pg_temp.act('a', format('delete from public.notifications where id = %L', v_mine), true);
  perform pg_temp.rec('Nobody can delete one', r->>'code' = '42501', r::text);
  r := pg_temp.act('c', format('select public.add_notification(%L, ''sold'', ''{}'')::text', pg_temp.uid('a')));
  perform pg_temp.rec('Not even an admin can call add_notification', r->>'code' = '42501' and r->>'message' like '%add_notification%', r::text);

  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  perform set_config('role', 'anon', true);
  r := pg_temp.try('select count(*) from public.notifications');
  perform set_config('role', 'none', true);
  perform pg_temp.rec('anon can''t read them', r->>'code' = '42501', r::text);

  select count(*) into n from pg_publication_tables p where p.pubname = 'supabase_realtime' and p.schemaname = 'public' and p.tablename = 'notifications';
  perform pg_temp.rec('The table is in the realtime publication', n = 1, n::text);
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
