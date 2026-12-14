-- M6 test data for sending leads. Run by the owner in the Supabase SQL editor,
-- after supabase/migrations/20261214100000_transfers.sql. Remove it with
-- m6_seed_cleanup.sql.
--
-- For the admin and for one caller (set the username below) it makes:
--   * a list "M6 test" with 74 leads, all named "M6T …": 60 new ones, one in each
--     other status, callbacks upcoming, due today and overdue, follow-ups
--     upcoming, due, overdue and overdue after a No answer, and 2 Sold
--   * its import record "m6t-….csv", with 4 skipped rows
--   * a list "M6 small" with 5 leads
--
-- Then it sends three transfers, which wait for an answer:
--   * the caller's whole list "M6 test" to the admin (the 2 sold leads stay)
--   * 3 selected leads from the caller's "M6 small" to the admin
--   * the admin's whole list "M6 small" to the caller
-- The admin's "M6 test" stays free, to send it by hand.
--
-- Sales and transfers go through the app's own functions, so they work like real
-- ones. Every time is relative to now, so run it again on another day for fresh
-- data: it first removes its own rows, like the cleanup. The whole thing is one
-- statement, so it either all happens or nothing does.

do $$
declare
  v_caller constant text := 'test.invite'; -- the caller who gets test data
  v_admin uuid;
  v_caller_id uuid;
  v_user record;
  v_list uuid;
  v_small uuid;
  v_caller_list uuid;
  v_caller_small uuid;
  v_admin_small uuid;
  v_today date;
  v_lead uuid;
begin
  select p.id into strict v_admin from public.profiles p where p.role = 'admin' and p.is_active;
  select p.id into v_caller_id from public.profiles p
  where p.username::text = v_caller and p.role = 'caller' and p.is_active;
  if v_caller_id is null then
    raise exception 'There is no active caller named %. Change v_caller at the top.', v_caller;
  end if;

  -- The same as m6_seed_cleanup.sql.
  delete from public.commission_payments
    where commission_id in (select c.id from public.commissions c where c.company like 'M6T %');
  delete from public.commissions where company like 'M6T %';
  delete from public.sales where company like 'M6T %';
  delete from public.status_changes where company like 'M6T %';
  delete from public.lists l
    where l.name in ('M6 test', 'M6 small') or l.name like '% – M6 test' or l.name like '% – M6 small'
      or (l.source = 'transfer'
        and exists (select 1 from public.leads d where d.list_id = l.id)
        and not exists (select 1 from public.leads d where d.list_id = l.id and d.company not like 'M6T %'));
  delete from public.leads where company like 'M6T %';
  delete from public.imports where file_name like 'm6t-%';
  delete from public.transfers t
    where t.list_name in ('M6 test', 'M6 small') or v_caller_id in (t.from_user, t.to_user);

  for v_user in
    select p.id, p.username::text as username, p.timezone as tz, (p.id = v_admin) as is_admin
    from public.profiles p
    where p.id in (v_admin, v_caller_id)
  loop
    v_today := (now() at time zone v_user.tz)::date;

    insert into public.lists (owner_id, name, source) values (v_user.id, 'M6 test', 'import') returning id into v_list;
    insert into public.lists (owner_id, name) values (v_user.id, 'M6 small') returning id into v_small;

    -- 60 new leads, more than a page.
    insert into public.leads (list_id, owner_id, company, phone, phone_normalized, type, city, country, created_at)
    select v_list, v_user.id, 'M6T Salon ' || lpad(n::text, 2, '0'), '099 000 10' || lpad(n::text, 2, '0'), '+3859900010' || lpad(n::text, 2, '0'),
      'Hair salon', (array['Zagreb', 'Osijek', 'Split'])[1 + n % 3], 'Croatia', now() + n * interval '1 microsecond'
    from generate_series(1, 60) n;

    -- One or more in every other status. `callback` and `due` are days from today;
    -- a follow-up is overdue from 3 days after its due day. The last two are sold below.
    insert into public.leads
      (list_id, owner_id, company, phone, phone_normalized, type, city, country, owner_name, email, notes, status, status_changed_at,
       callback_at, demo_channel, demo_contact, demo_link, demo_note, demo_sent_at, agreed_price, lost_reason, follow_up_at,
       call_count, last_call_at, last_call_status, created_at)
    select v_list, v_user.id, 'M6T ' || x.company, '099 000 11' || lpad(x.n::text, 2, '0'), '+3859900011' || lpad(x.n::text, 2, '0'),
      'Restaurant', 'Rijeka', 'Croatia', 'Ana Test', 'm6t-' || x.n || '@test.invalid', 'Prefers calls after 10.',
      x.status, now() - interval '1 day',
      case when x.callback = 0 then least(now() + interval '2 hours', (v_today + 1)::timestamp at time zone v_user.tz - interval '1 minute')
        else ((v_today + x.callback)::timestamp + interval '11 hours') at time zone v_user.tz end,
      case when x.demo then 'email'::public.demo_channel end,
      case when x.demo then 'm6t-' || x.n || '@test.invalid' end,
      case when x.due is not null then 'https://example.com/m6t-' || x.n end,
      case when x.due is not null then 'Test demo' end,
      case when x.due is not null then now() - interval '6 days' end,
      x.price, x.reason,
      (v_today + x.due)::timestamp at time zone v_user.tz,
      x.calls, now() - interval '1 day',
      (case when x.status = 'demo_sent' then 'demo_awaiting' else x.status end)::public.lead_status,
      now() + (100 + x.n) * interval '1 microsecond'
    from (values
      (1, 'No answer', 'no_answer'::public.lead_status, null::int, null::int, false, null::numeric, null::public.lost_reason, 2),
      (2, 'Callback upcoming', 'call_later', 3, null, false, null, null, 1),
      (3, 'Callback today', 'call_later', 0, null, false, null, null, 1),
      (4, 'Callback overdue', 'call_later', -1, null, false, null, null, 1),
      (5, 'Demo awaiting', 'demo_awaiting', null, null, true, null, null, 1),
      (6, 'Pending payment', 'pending_payment', null, null, true, 1250.50, null, 1),
      (7, 'Follow-up upcoming', 'demo_sent', null, 2, true, null, null, 1),
      (8, 'Follow-up due', 'demo_sent', null, 0, true, null, null, 1),
      (9, 'Follow-up overdue', 'demo_sent', null, -5, true, null, null, 1),
      (10, 'Follow-up after No answer', 'no_answer', null, -4, true, null, null, 2),
      (11, 'Lost', 'lost', null, null, false, null, 'too_expensive', 1),
      (12, 'Lost without a reason', 'lost', null, null, false, null, null, 1),
      (13, 'Sold', 'pending_payment', null, null, true, 900, null, 1),
      (14, 'Sold too', 'pending_payment', null, null, true, 600, null, 1)
    ) x (n, company, status, callback, due, demo, price, reason, calls);

    insert into public.leads
      (list_id, owner_id, company, phone, phone_normalized, type, city, country, status, callback_at, demo_channel, demo_contact,
       call_count, last_call_at, last_call_status, created_at)
    select v_small, v_user.id, 'M6T Small ' || x.n, '099 000 12' || lpad(x.n::text, 2, '0'), '+3859900012' || lpad(x.n::text, 2, '0'),
      'Dental clinic', 'Zadar', 'Croatia', x.status,
      case when x.status = 'call_later' then ((v_today + 1)::timestamp + interval '9 hours') at time zone v_user.tz end,
      case when x.status = 'demo_awaiting' then 'whatsapp'::public.demo_channel end,
      case when x.status = 'demo_awaiting' then '099 000 1205' end,
      case when x.status = 'new' then 0 else 1 end,
      case when x.status <> 'new' then now() - interval '2 days' end,
      case when x.status <> 'new' then x.status end,
      now() + x.n * interval '1 microsecond'
    from (values
      (1, 'new'::public.lead_status), (2, 'new'), (3, 'no_answer'), (4, 'call_later'), (5, 'demo_awaiting')
    ) x (n, status);

    -- The calls behind those leads, all the user's own.
    insert into public.status_changes (lead_id, company, actor_id, from_status, to_status, is_dial, lost_reason, previous, created_at)
    select l.id, l.company, v_user.id, 'new', l.last_call_status, true, l.lost_reason, '{}', l.last_call_at - (c.n - 1) * interval '1 hour'
    from public.leads l cross join lateral generate_series(1, l.call_count) c (n)
    where l.list_id in (v_list, v_small);

    insert into public.imports
      (owner_id, list_id, file_name, total_rows, imported_count, duplicate_count, invalid_count, skipped_rows)
    values (v_user.id, v_list, 'm6t-' || v_user.username || '.csv', 78, 74, 2, 2, '[
      {"row": 12, "reason": "duplicate", "match": {"row": 3}, "data": {"name": "M6T Skipped twice", "phone": "099 000 1001", "city": "Zagreb"}},
      {"row": 30, "reason": "duplicate", "match": {"row": 8}, "data": {"name": "M6T Skipped again", "phone": "099 000 1002", "city": "Osijek"}},
      {"row": 41, "reason": "no_phone", "data": {"name": "M6T Skipped, no phone", "city": "Split"}},
      {"row": 55, "reason": "closed", "data": {"name": "M6T Skipped, closed", "phone": "099 000 1003", "city": "Split"}}
    ]');

    -- The functions check who calls them. Only for this transaction.
    perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
    for v_lead in
      select l.id from public.leads l where l.list_id = v_list and l.company in ('M6T Sold', 'M6T Sold too')
    loop
      perform public.mark_sold(v_lead, 900, case when not v_user.is_admin then 120 end, (now() at time zone 'UTC')::date - 1);
    end loop;

    if v_user.is_admin then
      v_admin_small := v_small;
    else
      v_caller_list := v_list;
      v_caller_small := v_small;
    end if;
  end loop;

  perform public.send_leads(v_caller_id, p_list_id => v_admin_small, p_note => 'Start with the dental clinics.');
  perform set_config('request.jwt.claims', json_build_object('sub', v_caller_id, 'role', 'authenticated')::text, true);
  perform public.send_leads(v_admin, p_list_id => v_caller_list,
    p_note => 'I can''t call these this month. The restaurants in Rijeka asked about online booking, so start with them, and call back the ones with a time first.');
  perform public.send_leads(v_admin,
    p_lead_ids => array(select l.id from public.leads l where l.list_id = v_caller_small and l.company in ('M6T Small 1', 'M6T Small 3', 'M6T Small 5')));
  perform set_config('request.jwt.claims', '', true);
end $$;

-- What waits for an answer: 72 and 3 leads to the admin, 5 to the caller.
select f.username as sender, r.username as receiver, t.list_name, t.source_list_id is not null as whole_list,
  t.lead_count, t.status_counts, t.note
from public.transfers t
join public.profiles f on f.id = t.from_user
join public.profiles r on r.id = t.to_user
where t.status = 'pending'
order by sender, t.lead_count desc;
