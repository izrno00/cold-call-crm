-- M5 task 1: checks for `sales`, `commissions`, `commission_payments`, their
-- views and functions, and the new refusal in `undo_status_change`.
-- Apply supabase/migrations/20261213100000_sales.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved. It creates fake users,
-- impersonates them with `set local role authenticated` + `request.jwt.claims`,
-- and reports one PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.
--
-- The users:
--   A  caller
--   B  caller
--   C  admin, Pacific/Kiritimati (UTC+14): its "today" is ahead of UTC's for
--      most of the day, so a limit in the wrong timezone shows
--   D  deactivated caller
--   E  deactivated admin

begin;

create temp table results (n int generated always as identity, test text, ok boolean, detail text);
grant all on results to public;
-- Ids made along the way.
create temp table ids (name text primary key, id uuid);
grant all on ids to public;

-- ---- helpers (temp schema; they run as whoever calls them) -------------------
create function pg_temp.rec(p_test text, p_ok boolean, p_detail text default '')
returns void language sql as $$
  insert into results (test, ok, detail) values (p_test, coalesce(p_ok, false), left(p_detail, 300));
$$;

-- Runs one query that returns one value: { ok, value } or { ok:false, code, message }.
create function pg_temp.run(p_sql text)
returns jsonb language plpgsql as $$
declare v text; begin
  execute p_sql into v;
  return jsonb_build_object('ok', true, 'value', v);
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

-- mark_sold with defaults that are valid for a caller's lead.
create function pg_temp.sell(p_lead text, p_amount numeric default 500, p_commission numeric default 100,
  p_day date default '2026-01-15', p_paid boolean default false, p_note text default null)
returns jsonb language plpgsql as $$
declare r jsonb; begin
  r := public.mark_sold((select id from ids where name = p_lead), p_amount, p_commission, p_day, p_note, p_paid);
  insert into ids values ('sale ' || p_lead, (r->>'sale_id')::uuid)
    on conflict (name) do update set id = excluded.id;
  insert into ids select 'commission ' || p_lead, c.id from public.commissions c where c.sale_id = (r->>'sale_id')::uuid
    on conflict (name) do update set id = excluded.id;
  return jsonb_build_object('ok', true, 'value', r);
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.id(p_name text)
returns uuid language sql as $$ select id from ids where name = p_name; $$;

create function pg_temp.refused(r jsonb, p_code text)
returns boolean language sql as $$
  select r->>'ok' = 'false' and r->>'code' = p_code;
$$;

-- A lead as it is now, without updated_at (every write changes that).
create function pg_temp.lead(p_lead text)
returns jsonb language sql as $$
  select to_jsonb(l) - 'updated_at' from public.leads l where l.id = (select id from ids where name = p_lead);
$$;

create function pg_temp.as_user(p_digit text)
returns void language sql as $$
  select set_config('request.jwt.claims',
    format('{"sub":"00000000-0000-0000-0000-0000000000%s1","role":"authenticated"}', p_digit), true);
$$;

-- ---- users and leads, as postgres ----------------------------------------------
insert into auth.users (id, aud, role, email)
select ('00000000-0000-0000-0000-0000000000' || u || '1')::uuid, 'authenticated', 'authenticated', 'rls-' || u || '@test.invalid'
from unnest(array['a', 'b', 'c', 'd', 'e']) u;
update public.profiles set username = 'rls_a' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set username = 'rls_b' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set username = 'rls_c', role = 'admin', timezone = 'Pacific/Kiritimati'
  where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set username = 'rls_d', is_active = false, deactivated_at = now()
  where id = '00000000-0000-0000-0000-0000000000d1';
update public.profiles set username = 'rls_e', role = 'admin', is_active = false, deactivated_at = now()
  where id = '00000000-0000-0000-0000-0000000000e1';

insert into public.lists (id, owner_id, name)
select ('00000000-0000-0000-0000-0000000010' || u || '1')::uuid, ('00000000-0000-0000-0000-0000000000' || u || '1')::uuid, 'RLS ' || u
from unnest(array['a', 'b', 'c']) u;

-- The same leads for A, B and C: one in every status, one kept open by a No
-- answer, and one in a pending transfer. "a new", "c lost", …
insert into ids
select u || ' ' || k, gen_random_uuid()
from unnest(array['a', 'b', 'c']) u
cross join unnest(array['new', 'no_answer', 'call_later', 'demo_awaiting', 'demo_sent', 'pending_payment', 'lost',
  'follow_up', 'locked']) k;

-- What "in a pending transfer" refers to (a foreign key since M6).
insert into public.transfers (id, from_user, to_user, list_name, lead_count, status_counts) values
  ('00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'RLS transfer', 1, '{"new": 1}');

insert into public.leads
  (id, list_id, owner_id, company, status, status_changed_at, callback_at, demo_channel, demo_contact, demo_link,
   demo_note, demo_sent_at, agreed_price, lost_reason, follow_up_at, call_count, last_call_at, last_call_status,
   notes, pending_transfer_id)
select i.id, ('00000000-0000-0000-0000-0000000010' || u || '1')::uuid, ('00000000-0000-0000-0000-0000000000' || u || '1')::uuid,
  'RLS ' || i.name, s.status, now() - interval '1 day',
  case when s.status = 'call_later' then now() - interval '2 hours' end,
  case when k not in ('new', 'lost') then 'email'::public.demo_channel end,
  case when k not in ('new', 'lost') then 'x@test.invalid' end,
  case when k in ('demo_sent', 'follow_up') then 'https://demo.test/x' end,
  case when k in ('demo_sent', 'follow_up') then 'Look at the menu' end,
  case when k in ('demo_sent', 'follow_up') then now() - interval '3 days' end,
  case when k = 'pending_payment' then 1234.56 end,
  case when k = 'lost' then 'too_expensive'::public.lost_reason end,
  case when k in ('demo_sent', 'follow_up') then now() - interval '1 day' end,
  3, now() - interval '1 day', 'no_answer', 'A note',
  case when k = 'locked' then '00000000-0000-0000-0000-00000000fa01'::uuid end
from ids i
cross join lateral (select split_part(i.name, ' ', 1) as u, split_part(i.name, ' ', 2) as k) n
cross join lateral (
  select (case n.k when 'follow_up' then 'no_answer' when 'locked' then 'demo_awaiting' else n.k end)::public.lead_status as status
) s;

-- ============================================================================
-- As admin C: selling
-- ============================================================================
set local role authenticated;
select pg_temp.as_user('c');

do $$
declare
  r jsonb; before jsonb; after jsonb; k text; bad text := ''; n int;
  today constant date := (now() at time zone 'Pacific/Kiritimati')::date;
begin
  -- Own leads: any status, and Cancel sale puts every field back.
  foreach k in array array['new', 'no_answer', 'call_later', 'demo_awaiting', 'demo_sent', 'pending_payment', 'lost', 'follow_up'] loop
    before := pg_temp.lead('c ' || k);
    r := pg_temp.sell('c ' || k, 900, null);
    after := pg_temp.lead('c ' || k);
    if r->>'ok' = 'false' or after->>'status' <> 'sold' or after->>'callback_at' is not null
      or after->>'follow_up_at' is not null or after->>'lost_reason' is not null
      or after->'demo_contact' <> before->'demo_contact' or after->'demo_link' <> before->'demo_link'
      or after->'agreed_price' <> before->'agreed_price' or after->'call_count' <> before->'call_count' then
      bad := bad || k || ' sold: ' || r::text || '; ';
    end if;
    select count(*) into n from public.sales_overview o
      where o.id = pg_temp.id('sale c ' || k) and o.previous_status::text = before->>'status'
        and o.commission_id is null and o.commission is null and o.seller_username = 'rls_c';
    if n <> 1 then bad := bad || k || ' overview; '; end if;
    r := pg_temp.run(format('select public.cancel_sale(%L)', pg_temp.id('sale c ' || k)));
    if r->>'ok' = 'false' or pg_temp.lead('c ' || k) <> before then
      bad := bad || k || ' cancelled: ' || r::text || '; ';
    end if;
  end loop;
  perform pg_temp.rec('C: an own lead can be sold from every status, and Cancel sale restores every field', bad = '', bad);
  select count(*) into n from public.status_changes where company like 'RLS c %';
  perform pg_temp.rec('C: Cancel sale removes the Sold row from the log, and the sale',
    n = 0 and not exists (select 1 from public.sales where company like 'RLS c %'), 'rows ' || n);

  perform pg_temp.rec('C: no commission on an own lead (22023), and nothing changes',
    pg_temp.refused(pg_temp.sell('c new', 900, 100), '22023') and pg_temp.refused(pg_temp.sell('c new', 900, 0), '22023')
      and pg_temp.refused(pg_temp.sell('c new', 900, null, '2026-01-15', true), '22023')
      and pg_temp.lead('c new')->>'status' = 'new', pg_temp.sell('c new', 900, 100)::text);

  -- Callers' leads: only the ones the admin may act on.
  bad := '';
  foreach k in array array['new', 'no_answer', 'call_later', 'lost'] loop
    r := pg_temp.sell('a ' || k);
    if not pg_temp.refused(r, '55000') or r->>'message' <> 'The caller has changed this lead' then bad := bad || k || ' ' || r::text; end if;
  end loop;
  perform pg_temp.rec('C: a caller''s New, No answer, Call later or Lost lead is refused (55000)', bad = '', bad);
  perform pg_temp.rec('C: a lead in a pending transfer is refused, own or a caller''s (55000)',
    pg_temp.refused(pg_temp.sell('a locked'), '55000') and pg_temp.refused(pg_temp.sell('c locked', 900, null), '55000'), '');
  r := pg_temp.run(format('select public.mark_sold(%L, 1, 1, %L)', gen_random_uuid(), '2026-01-15'));
  perform pg_temp.rec('C: an unknown lead is refused (P0002)', pg_temp.refused(r, 'P0002'), r::text);

  -- Values.
  perform pg_temp.rec('C: a caller''s lead needs a commission of 0 or more (22023)',
    pg_temp.refused(pg_temp.sell('a demo_awaiting', 500, null), '22023')
      and pg_temp.refused(pg_temp.sell('a demo_awaiting', 500, -1), '22023')
      and pg_temp.refused(pg_temp.sell('a demo_awaiting', 500, 'NaN'), '22023'), pg_temp.sell('a demo_awaiting', 500, null)::text);
  perform pg_temp.rec('C: the sale amount must be above 0 and below the limit (22023)',
    pg_temp.refused(pg_temp.sell('a demo_awaiting', 0), '22023') and pg_temp.refused(pg_temp.sell('a demo_awaiting', -5), '22023')
      and pg_temp.refused(pg_temp.sell('a demo_awaiting', 0.004), '22023') and pg_temp.refused(pg_temp.sell('a demo_awaiting', null), '22023')
      and pg_temp.refused(pg_temp.sell('a demo_awaiting', 'NaN'), '22023')
      and pg_temp.refused(pg_temp.sell('a demo_awaiting', 10000000000), '22023'), pg_temp.sell('a demo_awaiting', 0)::text);
  perform pg_temp.rec('C: a sale date in the future, missing or absurd is refused (22023)',
    pg_temp.refused(pg_temp.sell('a demo_awaiting', 500, 100, today + 1), '22023')
      and pg_temp.refused(pg_temp.sell('a demo_awaiting', 500, 100, null), '22023')
      and pg_temp.refused(pg_temp.sell('a demo_awaiting', 500, 100, '0026-01-15'), '22023')
      and pg_temp.refused(pg_temp.sell('a demo_awaiting', 500, 100, '-infinity'), '22023'),
    pg_temp.sell('a demo_awaiting', 500, 100, today + 1)::text);
  perform pg_temp.rec('C: a note over 2000 characters is refused (22023)',
    pg_temp.refused(pg_temp.sell('a demo_awaiting', 500, 100, '2026-01-15', false, repeat('x', 2001)), '22023'), '');
  perform pg_temp.rec('C: the refused calls changed nothing',
    pg_temp.lead('a demo_awaiting')->>'status' = 'demo_awaiting' and not exists (select 1 from public.sales where company like 'RLS %'), '');

  -- Sold today, in the admin's timezone; commission paid at once.
  r := pg_temp.sell('a demo_awaiting', 500.555, 100, today, true, '  Cash  ');
  perform pg_temp.rec('C: Demo awaiting sold today (the admin''s day), amount rounded, note trimmed',
    r->>'ok' = 'true' and exists (select 1 from public.sales s where s.id = pg_temp.id('sale a demo_awaiting')
      and s.sale_amount = 500.56 and s.sold_on = today and s.note = 'Cash' and s.currency = 'EUR' and s.company = 'RLS a demo_awaiting'
      and s.seller_id = '00000000-0000-0000-0000-0000000000a1' and s.sold_by = '00000000-0000-0000-0000-0000000000c1'), r::text);
  perform pg_temp.rec('C: "already paid" records the full payment today',
    (select count(*) = 1 and min(p.amount) = 100 and min(p.paid_on) = today and min(p.user_id::text) = '00000000-0000-0000-0000-0000000000a1'
      from public.commission_payments p where p.commission_id = pg_temp.id('commission a demo_awaiting')), '');
  perform pg_temp.rec('C: the result has the lead''s fields, like set_lead_status',
    (select array_agg(x order by x) from jsonb_object_keys(r->'value'->'lead') x) =
      array['agreed_price','call_count','callback_at','demo_channel','demo_contact','demo_link','demo_note','demo_sent_at','email',
        'facebook_url','follow_up_at','instagram_url','last_call_at','last_call_status','lost_reason','notes','status','status_changed_at'],
    r::text);
  perform pg_temp.rec('C: Sold isn''t a dial, and the caller''s call count stays',
    (select count(*) = 1 and not bool_or(s.is_dial) and min(s.actor_id::text) = '00000000-0000-0000-0000-0000000000c1'
      from public.status_changes s where s.lead_id = pg_temp.id('a demo_awaiting'))
      and (pg_temp.lead('a demo_awaiting')->>'call_count')::int = 3, '');
  perform pg_temp.rec('C: a sold lead can''t be sold again (55000)', pg_temp.refused(pg_temp.sell('a demo_awaiting'), '55000'), '');

  r := pg_temp.sell('a demo_sent', 800, 0, '2026-01-15', true);
  perform pg_temp.rec('C: Demo sent sold with no commission: a 0 commission, no payment',
    r->>'ok' = 'true' and (select b.amount = 0 and b.paid = 0 and b.owed = 0 from public.commission_balances b
      where b.id = pg_temp.id('commission a demo_sent')), r::text);
  r := pg_temp.sell('a pending_payment', 1234.56, 300, '2026-02-28');
  perform pg_temp.rec('C: Pending payment sold, with the commission still owed',
    r->>'ok' = 'true' and (select b.amount = 300 and b.paid = 0 and b.owed = 300 and b.sold_on = '2026-02-28'
      from public.commission_balances b where b.id = pg_temp.id('commission a pending_payment')), r::text);
  r := pg_temp.sell('a follow_up', 700, 70);
  perform pg_temp.rec('C: a No answer with an open follow-up can be sold', r->>'ok' = 'true', r::text);
  r := pg_temp.sell('b pending_payment', 1000, 250, '2026-01-20');
  perform pg_temp.rec('C: B''s lead sold', r->>'ok' = 'true', r::text);

  -- Undo and the status menu can't touch a sale.
  select pg_temp.run(format('select public.undo_status_change(%s)', max(s.id))) into r
    from public.status_changes s where s.lead_id = pg_temp.id('a demo_sent');
  perform pg_temp.rec('C: Undo refuses a change to Sold (undo_sold)',
    pg_temp.refused(r, '55000') and r->>'message' = 'undo_sold', r::text);
  r := pg_temp.run(format('select public.set_lead_status(%L, %L)', pg_temp.id('c new'), 'sold'));
  perform pg_temp.rec('C: set_lead_status still refuses Sold (42501)', pg_temp.refused(r, '42501'), r::text);
  perform public.set_lead_status(pg_temp.id('c new'), 'no_answer');
  select pg_temp.run(format('select public.undo_status_change(%s)', max(s.id))) into r
    from public.status_changes s where s.lead_id = pg_temp.id('c new');
  perform pg_temp.rec('C: Undo of a call still works', r->>'ok' = 'true' and pg_temp.lead('c new')->>'status' = 'new', r::text);
end $$;

-- ============================================================================
-- As admin C: payments and edits
-- ============================================================================
do $$
declare
  r jsonb; before jsonb; n int; v_pay uuid;
  today constant date := (now() at time zone 'Pacific/Kiritimati')::date;
  com constant uuid := pg_temp.id('commission a pending_payment');  -- 300
  sale constant uuid := pg_temp.id('sale a pending_payment');
begin
  v_pay := public.record_commission_payment(com, 100, '2026-03-01', ' First part ');
  perform pg_temp.rec('C: a part payment leaves the rest owed',
    (select b.paid = 100 and b.owed = 200 from public.commission_balances b where b.id = com)
      and exists (select 1 from public.commission_payments p where p.id = v_pay and p.note = 'First part'
        and p.created_by = '00000000-0000-0000-0000-0000000000c1'), '');
  r := pg_temp.run(format('select public.record_commission_payment(%L, 200.01, %L)', com, '2026-03-01'));
  perform pg_temp.rec('C: paying more than is owed is refused (22023)', pg_temp.refused(r, '22023'), r::text);
  perform pg_temp.rec('C: a payment of 0, or in the future, is refused (22023)',
    pg_temp.refused(pg_temp.run(format('select public.record_commission_payment(%L, 0, %L)', com, '2026-03-01')), '22023')
      and pg_temp.refused(pg_temp.run(format('select public.record_commission_payment(%L, 1, %L)', com, today + 1)), '22023'), '');
  r := pg_temp.run(format('select public.record_commission_payment(%L, 1, %L)', gen_random_uuid(), '2026-03-01'));
  perform pg_temp.rec('C: a payment on an unknown commission is refused (P0002)', pg_temp.refused(r, 'P0002'), r::text);

  perform public.update_commission_payment(v_pay, 300, today, null);
  perform pg_temp.rec('C: a payment can be edited up to the whole commission',
    (select b.owed = 0 from public.commission_balances b where b.id = com)
      and exists (select 1 from public.commission_payments p where p.id = v_pay and p.paid_on = today and p.note is null), '');
  r := pg_temp.run(format('select public.update_commission_payment(%L, 300.01, %L)', v_pay, today));
  perform pg_temp.rec('C: but not above it (22023)', pg_temp.refused(r, '22023'), r::text);
  perform public.update_commission_payment(v_pay, 150, '2026-03-02', 'Half');

  -- Editing the sale.
  r := pg_temp.run(format('select public.update_sale(%L, 2000, 149.99, %L)', sale, '2026-01-31'));
  perform pg_temp.rec('C: the commission can''t go below what is paid (22023), and nothing changes',
    pg_temp.refused(r, '22023') and (select s.sale_amount = 1234.56 and s.sold_on = '2026-02-28' from public.sales s where s.id = sale), r::text);
  r := pg_temp.run(format('select public.update_sale(%L, 2000, 150, %L, %L)', sale, '2026-01-31', 'New note'));
  perform pg_temp.rec('C: an edit changes all four values, and the commission follows the sale''s date',
    r->>'ok' = 'true' and exists (select 1 from public.sales_overview o join public.commissions c on c.id = o.commission_id
      where o.id = sale and o.sale_amount = 2000 and o.commission = 150 and o.owed = 0 and o.sold_on = '2026-01-31'
        and c.sold_on = '2026-01-31' and o.note = 'New note'), r::text);
  perform pg_temp.rec('C: an edit needs a commission, a valid amount and a past date (22023)',
    pg_temp.refused(pg_temp.run(format('select public.update_sale(%L, 2000, null, %L)', sale, '2026-01-31')), '22023')
      and pg_temp.refused(pg_temp.run(format('select public.update_sale(%L, 0, 150, %L)', sale, '2026-01-31')), '22023')
      and pg_temp.refused(pg_temp.run(format('select public.update_sale(%L, 2000, 150, %L)', sale, today + 1)), '22023'), '');
  r := pg_temp.run(format('select public.update_sale(%L, 1, 1, %L)', gen_random_uuid(), '2026-01-31'));
  perform pg_temp.rec('C: an unknown sale is refused (P0002)', pg_temp.refused(r, 'P0002'), r::text);

  -- Cancelling.
  r := pg_temp.run(format('select public.cancel_sale(%L)', sale));
  perform pg_temp.rec('C: a sale with payments can''t be cancelled (55000)',
    pg_temp.refused(r, '55000') and exists (select 1 from public.sales where id = sale), r::text);
  perform public.delete_commission_payment(v_pay);
  r := pg_temp.run(format('select public.delete_commission_payment(%L)', v_pay));
  perform pg_temp.rec('C: a deleted payment is gone (P0002 the second time)',
    pg_temp.refused(r, 'P0002') and (select b.paid = 0 from public.commission_balances b where b.id = com), r::text);
  r := pg_temp.run(format('select public.cancel_sale(%L)', sale));
  select count(*) into n from public.commissions where id = com;
  perform pg_temp.rec('C: without payments it can: A''s lead is back in Pending payment, the commission is gone',
    r->>'ok' = 'true' and n = 0 and pg_temp.lead('a pending_payment')->>'status' = 'pending_payment'
      and (pg_temp.lead('a pending_payment')->>'agreed_price')::numeric = 1234.56, r::text);
  r := pg_temp.run(format('select public.cancel_sale(%L)', sale));
  perform pg_temp.rec('C: cancelling twice is refused (P0002)', pg_temp.refused(r, 'P0002'), r::text);
  r := pg_temp.sell('a pending_payment', 1200, 300, '2026-02-28');
  perform pg_temp.rec('C: a lead can be sold again after Cancel sale', r->>'ok' = 'true', r::text);

  -- An own sale has no commission to edit.
  perform pg_temp.sell('c demo_sent', 900, null);
  r := pg_temp.run(format('select public.update_sale(%L, 950, 10, %L)', pg_temp.id('sale c demo_sent'), '2026-01-31'));
  perform public.update_sale(pg_temp.id('sale c demo_sent'), 950, null, '2026-01-31');
  perform pg_temp.rec('C: an own sale can be edited, without a commission',
    pg_temp.refused(r, '22023')
      and (select s.sale_amount = 950 from public.sales s where s.id = pg_temp.id('sale c demo_sent')), r::text);
end $$;

-- ============================================================================
-- As admin C: Pay all owed, totals
-- ============================================================================
do $$
declare
  r jsonb; n int; t record; d record;
  a constant uuid := '00000000-0000-0000-0000-0000000000a1';
begin
  -- A is owed 300 (Pending payment) and 70 (follow-up). The rest is paid or 0.
  r := pg_temp.run(format('select public.pay_all_commissions(%L, %L, null, 300)', a, '2026-03-05'));
  select count(*) into n from public.commission_payments p where p.user_id = a;
  perform pg_temp.rec('C: Pay all with another total pays nothing (55000)',
    pg_temp.refused(r, '55000') and n = 1, r::text || ' payments ' || n);
  r := pg_temp.run(format('select public.pay_all_commissions(%L, %L, %L, 370)', a, '2026-03-05', 'March'));
  select count(*) into n from public.commission_payments p where p.user_id = a and p.paid_on = '2026-03-05' and p.note = 'March';
  perform pg_temp.rec('C: Pay all settles A''s 2 open commissions and nobody else''s',
    r->>'value' = '2' and n = 2 and (select sum(b.owed) = 0 from public.commission_balances b where b.user_id = a)
      and (select sum(b.owed) = 250 from public.commission_balances b where b.user_id = '00000000-0000-0000-0000-0000000000b1'),
    r::text || ' payments ' || n);
  r := pg_temp.run(format('select public.pay_all_commissions(%L, %L, null, 0)', a, '2026-03-05'));
  perform pg_temp.rec('C: Pay all with nothing owed is refused (55000)', pg_temp.refused(r, '55000'), r::text);

  select * into t from public.sales_totals('2026-01-20');
  select count(*) as sales, sum(o.sale_amount) as revenue, coalesce(sum(o.commission), 0) as commission, coalesce(sum(o.paid), 0) as paid, coalesce(sum(o.owed), 0) as owed
    into d from public.sales_overview o where o.sold_on between '2026-01-01' and '2026-01-31';
  perform pg_temp.rec('C: the totals of a month are that month''s sales, any day of it will do',
    t.sales = d.sales and t.sales >= 4 and t.revenue = d.revenue and t.commission = d.commission and t.paid = d.paid and t.owed = d.owed, t::text);
  select * into t from public.sales_totals();
  select count(*) as sales, sum(o.sale_amount) as revenue, sum(o.commission) as commission, sum(o.paid) as paid, sum(o.owed) as owed
    into d from public.sales_overview o;
  perform pg_temp.rec('C: without a month they are all sales',
    t.sales = d.sales and t.revenue = d.revenue and t.commission = d.commission and t.paid = d.paid and t.owed = d.owed
      and t.commission = t.paid + t.owed, t::text);
  select * into t from public.sales_totals('2001-05-01');
  perform pg_temp.rec('C: a month without sales is one row of zeros',
    t.sales = 0 and t.revenue = 0 and t.commission = 0 and t.paid = 0 and t.owed = 0, t::text);
end $$;

-- ============================================================================
-- As caller A
-- ============================================================================
select pg_temp.as_user('a');

-- Every function, with valid arguments, as whoever is signed in.
create function pg_temp.all_refused(p_code text)
returns text language plpgsql as $$
declare q text; r jsonb; bad text := ''; begin
  foreach q in array array[
    format('select public.mark_sold(%L, 500, 100, %L)', pg_temp.id('b demo_awaiting'), '2026-01-15'),
    format('select public.mark_sold(%L, 500, null, %L)', pg_temp.id('a new'), '2026-01-15'),
    format('select public.update_sale(%L, 1, 1, %L)', pg_temp.id('sale a follow_up'), '2026-01-15'),
    format('select public.cancel_sale(%L)', pg_temp.id('sale a demo_sent')),
    format('select public.record_commission_payment(%L, 1, %L)', pg_temp.id('commission b pending_payment'), '2026-01-15'),
    format('select public.update_commission_payment(%L, 1, %L)', pg_temp.id('payment a'), '2026-01-15'),
    format('select public.delete_commission_payment(%L)', pg_temp.id('payment a')),
    format('select public.pay_all_commissions(%L, %L, null, 250)', '00000000-0000-0000-0000-0000000000b1', '2026-01-15'),
    'select sales from public.sales_totals()',
    'select public.require_admin()',
    'select public.money_amount(1, ''x'')'
  ] loop
    r := pg_temp.run(q);
    if not pg_temp.refused(r, p_code) then bad := bad || q || ' → ' || r::text || '; '; end if;
  end loop;
  return bad;
end $$;

do $$
declare
  n int; m int; bad text := ''; q text; r jsonb;
begin
  select count(*) into n from public.sales;
  select count(*) into m from public.sales_overview;
  perform pg_temp.rec('A: reads no sales and no sale amounts, also not through the view', n = 0 and m = 0, n || ' / ' || m);
  select count(*), count(*) filter (where user_id <> '00000000-0000-0000-0000-0000000000a1') into n, m from public.commissions;
  perform pg_temp.rec('A: reads their own 4 commissions only', n = 4 and m = 0, n || ' / ' || m);
  select count(*), count(*) filter (where user_id <> '00000000-0000-0000-0000-0000000000a1') into n, m from public.commission_balances;
  perform pg_temp.rec('A: the same through the view, with what is paid',
    n = 4 and m = 0 and (select sum(b.paid) = 470 and sum(b.owed) = 0 from public.commission_balances b), n || ' / ' || m);
  select count(*), count(*) filter (where user_id <> '00000000-0000-0000-0000-0000000000a1') into n, m from public.commission_payments;
  perform pg_temp.rec('A: reads their own 3 payments only', n = 3 and m = 0, n || ' / ' || m);
  insert into ids select 'payment a', p.id from public.commission_payments p limit 1;

  bad := pg_temp.all_refused('42501');
  perform pg_temp.rec('A: every function is refused (42501)', bad = '', bad);

  bad := '';
  foreach q in array array[
    'insert into public.sales (company, seller_id, sold_by, sale_amount, sold_on) values (''x'', auth.uid(), auth.uid(), 1, current_date) returning id',
    'update public.sales set sale_amount = 1 returning id',
    'delete from public.sales returning id',
    format('insert into public.commissions (sale_id, user_id, company, sold_on, amount) values (%L, auth.uid(), ''x'', current_date, 1) returning id', pg_temp.id('sale a demo_sent')),
    'update public.commissions set amount = 9999 returning id',
    'delete from public.commissions returning id',
    format('insert into public.commission_payments (commission_id, user_id, amount, paid_on, created_by) values (%L, auth.uid(), 1, current_date, auth.uid()) returning id', pg_temp.id('commission a demo_sent')),
    'update public.commission_payments set amount = 1 returning id',
    'delete from public.commission_payments returning id',
    'truncate public.commission_payments'
  ] loop
    r := pg_temp.run(q);
    if not pg_temp.refused(r, '42501') then bad := bad || left(q, 40) || ' → ' || r::text || '; '; end if;
  end loop;
  perform pg_temp.rec('A: no direct insert, update or delete on the three tables (42501)', bad = '', bad);

  r := pg_temp.run(format('select public.set_lead_status(%L, %L)', pg_temp.id('a demo_sent'), 'no_answer'));
  perform pg_temp.rec('A: can''t change their sold lead (55000)', pg_temp.refused(r, '55000'), r::text);
  select cardinality(public.delete_leads(array[pg_temp.id('a demo_sent'), pg_temp.id('a follow_up')])) into n;
  perform pg_temp.rec('A: can delete sold leads, and the commissions stay',
    n = 2 and (select count(*) = 4 from public.commissions), 'deleted ' || n);
end $$;

-- ============================================================================
-- As admin C: sales whose lead is gone
-- ============================================================================
select pg_temp.as_user('c');
do $$
declare r jsonb; begin
  perform pg_temp.rec('C: the sale of a deleted lead stays, without a lead',
    (select count(*) = 2 and bool_and(o.lead_id is null and o.previous_status is null and o.sale_amount > 0)
      from public.sales_overview o where o.id in (pg_temp.id('sale a demo_sent'), pg_temp.id('sale a follow_up'))), '');
  r := pg_temp.run(format('select public.cancel_sale(%L)', pg_temp.id('sale a demo_sent')));
  perform pg_temp.rec('C: cancelling it removes the records',
    r->>'ok' = 'true' and not exists (select 1 from public.sales where id = pg_temp.id('sale a demo_sent'))
      and not exists (select 1 from public.commissions where id = pg_temp.id('commission a demo_sent')), r::text);
end $$;

-- ============================================================================
-- Refused: deactivated users, anon
-- ============================================================================
select pg_temp.as_user('d');
do $$
declare bad text := pg_temp.all_refused('42501'); begin
  perform pg_temp.rec('D (inactive caller): every function is refused (42501)', bad = '', bad);
end $$;
select pg_temp.as_user('e');
do $$
declare bad text := pg_temp.all_refused('42501'); begin
  perform pg_temp.rec('E (inactive admin): every function is refused (42501)', bad = '', bad);
  perform pg_temp.rec('E (inactive admin): reads nothing',
    not exists (select 1 from public.sales) and not exists (select 1 from public.commissions)
      and not exists (select 1 from public.commission_payments) and not exists (select 1 from public.sales_overview), '');
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare bad text := pg_temp.all_refused('42501'); t text; r jsonb; begin
  foreach t in array array['sales', 'commissions', 'commission_payments', 'commission_balances', 'sales_overview'] loop
    r := pg_temp.run(format('select count(*) from public.%I', t));
    if not pg_temp.refused(r, '42501') then bad := bad || t || ' → ' || r::text || '; '; end if;
  end loop;
  perform pg_temp.rec('anon: no table, view or function (42501)', bad = '', bad);
end $$;

-- ============================================================================
-- As postgres: the safety nets under the functions
-- ============================================================================
reset role;
do $$
declare r jsonb; v_com constant uuid := pg_temp.id('commission b pending_payment'); begin  -- 250, nothing paid
  r := pg_temp.run(format('insert into public.commission_payments (commission_id, user_id, amount, paid_on, created_by)
    values (%L, %L, 250.01, current_date, %L) returning id', v_com, '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c1'));
  perform pg_temp.rec('The trigger refuses payments above the commission (22023)', pg_temp.refused(r, '22023'), r::text);
  r := pg_temp.run(format('insert into public.commission_payments (commission_id, user_id, amount, paid_on, created_by)
    values (%L, %L, 10, current_date, %L) returning user_id', v_com, '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c1'));
  perform pg_temp.rec('The trigger gives a payment its commission''s user', r->>'value' = '00000000-0000-0000-0000-0000000000b1', r::text);
  r := pg_temp.run(format('insert into public.sales (lead_id, company, seller_id, sold_by, sale_amount, sold_on)
    select lead_id, company, seller_id, sold_by, 1, sold_on from public.sales where id = %L returning id', pg_temp.id('sale b pending_payment')));
  perform pg_temp.rec('A lead can''t have two sales (23505)', pg_temp.refused(r, '23505'), r::text);
  r := pg_temp.run('delete from public.profiles where id = ''00000000-0000-0000-0000-0000000000b1'' returning id');
  perform pg_temp.rec('A user with sales can''t be deleted', r->>'ok' = 'false' and r->>'code' in ('23001', '23503'), r::text);
  perform pg_temp.rec('RLS is on for the three tables',
    (select count(*) = 3 and bool_and(c.relrowsecurity) from pg_class c
      where c.oid in ('public.sales'::regclass, 'public.commissions'::regclass, 'public.commission_payments'::regclass)), '');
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
