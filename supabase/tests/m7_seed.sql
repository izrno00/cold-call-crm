-- M7 test data for the notification bell. Run by the owner in the Supabase SQL
-- editor, after supabase/migrations/20261214120000_notifications.sql. Remove it
-- with m7_seed_cleanup.sql.
--
-- For the admin and for one caller (set the username below) it makes:
--   * a list "M7 test" with 120 new leads, all named "M7T Salon …": three pages
--   * a list "M7 small" with 4 leads, to send by hand
--   * 26 notifications (the admin 28) from a minute to 80 days old, the first 8
--     unread: every type a caller gets, one whose lead was deleted and one whose
--     lead belongs to somebody else. "Salon 110" is on page 3 of its list. The
--     admin never gets most of these types in real life, but this way the links
--     can be tried with either account. Only the admin gets "New in the queue".
-- And for the caller only:
--   * a list "M7 deals": 3 in Demo awaiting, 3 in Pending payment, 1 Demo sent,
--     for the admin to handle in the queue
--   * 2 sales with 200 € of commission in all that isn't paid, made with the
--     app's own function, so they also give 2 real notifications
--
-- Every seeded notification has the key "m7t" in `data`, which the app ignores.
-- Every time is relative to now, so run it again for fresh data: it first removes
-- its own rows, like the cleanup. The whole thing is one statement, so it either
-- all happens or nothing does.

do $$
declare
  v_caller constant text := 'test.invite'; -- the caller who gets test data
  v_admin uuid;
  v_caller_id uuid;
  v_user record;
  v_list uuid;
  v_small uuid;
  v_deals uuid;
  v_lead uuid;
begin
  select p.id into strict v_admin from public.profiles p where p.role = 'admin' and p.is_active;
  select p.id into v_caller_id from public.profiles p
  where p.username::text = v_caller and p.role = 'caller' and p.is_active;
  if v_caller_id is null then
    raise exception 'There is no active caller named %. Change v_caller at the top.', v_caller;
  end if;

  -- The same as m7_seed_cleanup.sql.
  delete from public.commission_payments
    where commission_id in (select c.id from public.commissions c where c.company like 'M7T %');
  delete from public.commissions where company like 'M7T %';
  delete from public.sales where company like 'M7T %';
  delete from public.status_changes where company like 'M7T %';
  delete from public.lists l
    where l.name in ('M7 test', 'M7 small', 'M7 deals') or l.name ~ ' – M7 (test|small|deals)$'
      or (l.source = 'transfer'
        and exists (select 1 from public.leads d where d.list_id = l.id)
        and not exists (select 1 from public.leads d where d.list_id = l.id and d.company not like 'M7T %'));
  delete from public.leads where company like 'M7T %';
  delete from public.transfers t
    where t.list_name in ('M7 test', 'M7 small', 'M7 deals') or v_caller_id in (t.from_user, t.to_user);
  delete from public.notifications n
    where n.user_id = v_caller_id or n.data ? 'm7t' or n.data->>'username' = v_caller or n.data->>'company' ~ '^M[4-7]T ';

  insert into public.lists (owner_id, name) values (v_caller_id, 'M7 deals') returning id into v_deals;
  insert into public.leads
    (list_id, owner_id, company, phone, phone_normalized, type, city, country, owner_name, notes, status, status_changed_at,
     demo_channel, demo_contact, demo_link, demo_sent_at, agreed_price, follow_up_at, call_count, last_call_at, last_call_status, created_at)
  select v_deals, v_caller_id, 'M7T ' || x.company, '099 000 13' || lpad(x.n::text, 2, '0'), '+3859900013' || lpad(x.n::text, 2, '0'),
    'Restaurant', 'Rijeka', 'Croatia', 'Ana Test', 'Prefers calls after 10.', x.status, now() - interval '1 day',
    'email', 'm7t-' || x.n || '@test.invalid',
    case when x.status = 'demo_sent' then 'https://example.com/m7t' end,
    case when x.status = 'demo_sent' then now() - interval '1 day' end,
    case when x.status = 'pending_payment' then 750 end,
    case when x.status = 'demo_sent'
      then ((now() at time zone p.timezone)::date + 1)::timestamp at time zone p.timezone end,
    1, now() - interval '1 day', case when x.status = 'demo_sent' then 'demo_awaiting' else x.status end,
    now() + x.n * interval '1 microsecond'
  from (values
    (1, 'Demo awaiting 1', 'demo_awaiting'::public.lead_status), (2, 'Demo awaiting 2', 'demo_awaiting'),
    (3, 'Demo awaiting 3', 'demo_awaiting'), (4, 'Pending payment 1', 'pending_payment'),
    (5, 'Pending payment 2', 'pending_payment'), (6, 'Pending payment 3', 'pending_payment'),
    (7, 'Demo sent', 'demo_sent'), (8, 'Sold 1', 'pending_payment'), (9, 'Sold 2', 'pending_payment')
  ) x (n, company, status)
  join public.profiles p on p.id = v_caller_id;

  for v_user in
    select p.id, p.timezone as tz, (p.id = v_admin) as is_admin
    from public.profiles p
    where p.id in (v_admin, v_caller_id)
    order by (p.id = v_admin) desc
  loop
    insert into public.lists (owner_id, name) values (v_user.id, 'M7 test') returning id into v_list;
    insert into public.lists (owner_id, name) values (v_user.id, 'M7 small') returning id into v_small;
    insert into public.leads (list_id, owner_id, company, phone, phone_normalized, type, city, country, created_at)
    select v_list, v_user.id, 'M7T Salon ' || lpad(n::text, 3, '0'), '099 000 ' || (1000 + n), '+38599000' || (1000 + n),
      'Hair salon', (array['Zagreb', 'Osijek', 'Split'])[1 + n % 3], 'Croatia', now() + n * interval '1 microsecond'
    from generate_series(1, 120) n
    union all
    select v_small, v_user.id, 'M7T Small ' || n, '099 000 120' || n, '+38599000120' || n, 'Dental clinic', 'Zadar', 'Croatia',
      now() + n * interval '1 microsecond'
    from generate_series(1, 4) n;

    -- A lead that isn't this user's: the other one's. The admin can even read it,
    -- because it is in the queue, but the notification must not open it.
    select l.id into v_lead from public.leads l
    where case when v_user.is_admin then l.company = 'M7T Demo awaiting 3' else l.owner_id = v_admin end
    limit 1;

    insert into public.notifications (user_id, type, data, lead_id, read_at, created_at)
    select v_user.id, x.type::public.notification_type, x.data || '{"m7t": true}',
      case when x.salon = 0 then v_lead
        else (select l.id from public.leads l where l.list_id = v_list and l.company = 'M7T Salon ' || lpad(x.salon::text, 3, '0')) end,
      case when row_number() over (order by x.age) > 8 then now() - x.age / 2 end,
      now() - x.age
    from (
      select * from (values
        -- `salon` is the lead it opens: its number, 0 for somebody else's, null for a deleted one.
        ('demo_sent', jsonb_build_object('company', 'M7T Salon 110', 'demo_link', 'https://example.com/m7t-110',
          'follow_up_at', ((now() at time zone v_user.tz)::date + 2)::timestamp at time zone v_user.tz), 110, interval '1 minute'),
        ('sold', '{"company": "M7T Salon 004", "commission": 200, "paid": true}', 4, interval '12 minutes'),
        ('transfer_received', '{"username": "test2", "list_name": "Frizeri Osijek", "whole_list": true, "lead_count": 95}', null, interval '40 minutes'),
        ('lead_lost', '{"company": "M7T Salon 060", "lost_reason": "too_expensive"}', 60, interval '2 hours'),
        ('payment_recorded', '{"amount": 450, "sales": 3}', null, interval '3 hours'),
        ('demo_sent', jsonb_build_object('company', 'M7T Deleted', 'demo_link', 'https://example.com/m7t-deleted',
          'follow_up_at', now()), null, interval '5 hours'),
        ('demo_sent', jsonb_build_object('company', 'M7T Sent on', 'demo_link', 'https://example.com/m7t-sent-on',
          'follow_up_at', now()), 0, interval '8 hours'),
        ('sale_cancelled', '{"company": "M7T Salon 051"}', 51, interval '20 hours'),
        ('transfer_accepted', '{"username": "test2", "list_name": "Frizeri Osijek", "whole_list": true, "lead_count": 95}', null, interval '1 day'),
        ('transfer_declined', '{"username": "test2", "list_name": "Leads from me", "whole_list": false, "lead_count": 5}', null, interval '2 days'),
        ('transfer_received', '{"username": "test2", "list_name": "Leads from test2", "whole_list": false, "lead_count": 1}', null, interval '3 days'),
        ('payment_recorded', '{"company": "M7T Salon 004", "amount": 1234.5, "sales": 1}', null, interval '4 days'),
        ('sold', '{"company": "M7T Salon 005", "commission": 0, "paid": false}', 5, interval '5 days'),
        ('sold', '{"company": "M7T Salon 006 with a name that is long enough to need a second line", "commission": 80, "paid": false}', 6, interval '6 days'),
        ('lead_lost', '{"company": "M7T Salon 007", "lost_reason": null}', 7, interval '7 days'),
        -- M8 writes these; until then they show the plain text.
        ('audit_finished', '{}', null, interval '8 days')
      ) v (type, data, salon, age)
      union all
      select 'demo_sent', jsonb_build_object('company', 'M7T Salon ' || lpad(n::text, 3, '0'), 'demo_link', 'https://example.com/m7t-' || n,
        'follow_up_at', now() - interval '20 days'), n, n * interval '1 day' + interval '1 hour'
      from generate_series(71, 80) n
      union all
      select 'queue_new', '{"company": "M7T Demo awaiting 1", "username": "test.invite", "status": "demo_awaiting", "agreed_price": null}', null, interval '13 minutes'
      where v_user.is_admin
      union all
      select 'queue_new', '{"company": "M7T Pending payment 1", "username": "test.invite", "status": "pending_payment", "agreed_price": 750}', null, interval '14 minutes'
      where v_user.is_admin
    ) x (type, data, salon, age);
  end loop;

  -- mark_sold checks who calls it. Only for this transaction.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);
  for v_lead in
    select l.id from public.leads l where l.list_id = v_deals and l.company in ('M7T Sold 1', 'M7T Sold 2')
  loop
    perform public.mark_sold(v_lead, 750, 100, (now() at time zone 'UTC')::date - 1);
  end loop;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- The admin has 28 (8 unread). The caller has 28 (10 unread): 26, and 2 sales.
select p.username, count(*) as notifications, count(*) filter (where n.read_at is null) as unread,
  count(*) filter (where n.lead_id is not null) as with_lead
from public.notifications n
join public.profiles p on p.id = n.user_id
group by p.username
order by p.username;
