-- M5 test data for the admin pages, sales and payments. Run by the owner in the
-- Supabase SQL editor. Remove it with m5_seed_cleanup.sql.
--
-- For the admin and for one caller (set the username below) it makes a list
-- "M5 test" whose leads are all named "M5T …":
--   * 2 in Demo awaiting and 2 in Pending payment
--   * 4 follow-ups: upcoming, due, overdue, and an overdue one kept open by a No answer
--   * 7 Lost calls with reasons, this month and last
--   * sales this month and last. The caller's 7 have a commission that is unpaid,
--     partly paid, paid at once, paid in two parts, or €0; the admin's 3 have none.
--     One sale of each belongs to a lead that was deleted.
--
-- The sales and payments go through the app's own functions, so Cancel sale and
-- the payment actions work on them as on real ones.
--
-- Every time is relative to now, so run it again on another day for fresh data:
-- it first removes its own rows, like the cleanup. The whole thing is one
-- statement, so it either all happens or nothing does.

do $$
declare
  v_caller constant text := 'test.invite'; -- the caller who gets test data
  v_admin uuid;
  v_user record;
  v_sale record;
  v_list uuid;
  v_lead uuid;
  v_sale_id uuid;
  v_commission uuid;
  v_today date;
  v_month date; -- the 1st of this month
  v_day date;
begin
  select p.id into strict v_admin from public.profiles p where p.role = 'admin' and p.is_active;
  if not exists (
    select 1 from public.profiles p where p.username::text = v_caller and p.role = 'caller' and p.is_active
  ) then
    raise exception 'There is no active caller named %. Change v_caller at the top.', v_caller;
  end if;

  delete from public.commission_payments
    where commission_id in (select c.id from public.commissions c where c.company like 'M5T %');
  delete from public.commissions where company like 'M5T %';
  delete from public.sales where company like 'M5T %';
  delete from public.status_changes where company like 'M5T %';
  -- Also one that Deactivate moved to the admin ("[username] – M5 test").
  delete from public.lists where name = 'M5 test' or name like '% – M5 test';
  delete from public.imports where file_name like 'm5t-%';

  -- The sales functions check who calls them. Only for this transaction.
  perform set_config('request.jwt.claims', json_build_object('sub', v_admin, 'role', 'authenticated')::text, true);

  for v_user in
    select p.id, p.timezone as tz, (p.id = v_admin) as is_admin
    from public.profiles p
    where p.id = v_admin or p.username::text = v_caller
  loop
    v_today := (now() at time zone v_user.tz)::date;
    v_month := date_trunc('month', v_today::timestamp)::date;

    insert into public.lists (owner_id, name) values (v_user.id, 'M5 test') returning id into v_list;

    -- Waiting for the admin. `ago` is how many days they have been waiting.
    insert into public.leads
      (list_id, owner_id, company, phone, phone_normalized, type, city, country, website_kind, website_url, website_domain,
       owner_name, notes, status, status_changed_at, demo_channel, demo_contact, agreed_price,
       call_count, last_call_at, last_call_status)
    select v_list, v_user.id, w.company, '099 000 05' || lpad(w.n::text, 2, '0'), '+3859900005' || lpad(w.n::text, 2, '0'),
      'Hair salon', 'Zagreb', 'Croatia', w.kind, w.url, w.domain, w.owner_name, w.notes, w.status, w.called_at,
      w.channel, w.contact, w.price, 1, w.called_at, w.status
    from (
      select x.*, now() - x.ago * interval '1 day' as called_at
      from (values
        (1, 'M5T Demo awaiting, email', 'demo_awaiting'::public.lead_status, 5, 'none'::public.website_kind, null, null,
          'Ana Test', 'Wants online booking.', 'email'::public.demo_channel, 'm5t1@test.invalid', null::numeric),
        (2, 'M5T Demo awaiting, WhatsApp', 'demo_awaiting', 1, 'web', 'https://example.com/', 'example.com',
          null, null, 'whatsapp', '099 000 0502', null),
        (3, 'M5T Pending payment', 'pending_payment', 3, 'web', 'https://example.org/', 'example.org',
          'Ivo Test', 'Sends the logo on Monday.', 'email', 'm5t3@test.invalid', 1250.50),
        (4, 'M5T Pending payment, Instagram', 'pending_payment', 2, 'social', 'https://www.instagram.com/example', null,
          null, null, 'instagram', 'https://www.instagram.com/example', 600)
      ) x (n, company, status, ago, kind, url, domain, owner_name, notes, channel, contact, price)
    ) w;

    -- Follow-ups. `due` is how many days from today the due day is: -2 to 0 is
    -- due, -3 and earlier is overdue. Demo sent is 2 days before the due day; a
    -- No answer moved one follow-up to the day after that call.
    insert into public.leads
      (list_id, owner_id, company, phone, phone_normalized, type, city, country, notes, status, status_changed_at,
       demo_channel, demo_contact, demo_link, demo_note, demo_sent_at, follow_up_at, call_count, last_call_at, last_call_status)
    select v_list, v_user.id, f.company, '099 000 06' || lpad(f.n::text, 2, '0'), '+3859900006' || lpad(f.n::text, 2, '0'),
      'Restaurant', 'Split', 'Croatia', 'Prefers calls after 10.', f.status, coalesce(f.no_answer_at, f.sent_at),
      'email', 'm5t-f' || f.n || '@test.invalid', 'https://example.com/m5t-' || f.n, 'Test demo', f.sent_at,
      (v_today + f.due)::timestamp at time zone v_user.tz,
      case when f.no_answer_at is null then 1 else 2 end,
      coalesce(f.no_answer_at, f.sent_at - interval '1 day'),
      (case when f.no_answer_at is null then 'demo_awaiting' else 'no_answer' end)::public.lead_status
    from (
      select x.n, x.company, x.due, x.status,
        case when x.status = 'no_answer' then ((v_today + x.due - 4)::timestamp + interval '12 hours') at time zone v_user.tz
          when x.due = 2 then now()
          else ((v_today + x.due - 2)::timestamp + interval '12 hours') at time zone v_user.tz end as sent_at,
        case when x.status = 'no_answer'
          then ((v_today + x.due - 1)::timestamp + interval '13 hours') at time zone v_user.tz end as no_answer_at
      from (values
        (1, 'M5T Follow-up upcoming', 2, 'demo_sent'::public.lead_status),
        (2, 'M5T Follow-up due', -1, 'demo_sent'),
        (3, 'M5T Follow-up overdue', -5, 'demo_sent'),
        (4, 'M5T Follow-up overdue after No answer', -4, 'no_answer')
      ) x (n, company, due, status)
    ) f;

    -- Lost calls: `ago` days back this month (not before the 1st), or that many
    -- days before the 1st. One was skipped, so it has no reason.
    insert into public.leads
      (list_id, owner_id, company, phone, phone_normalized, type, city, country, status, status_changed_at, lost_reason,
       call_count, last_call_at, last_call_status)
    select v_list, v_user.id, 'M5T Lost ' || l.n, '099 000 07' || lpad(l.n::text, 2, '0'), '+3859900007' || lpad(l.n::text, 2, '0'),
      'Dental clinic', 'Rijeka', 'Croatia', 'lost', l.called_at, l.reason, 1, l.called_at, 'lost'
    from (
      select x.n, x.reason,
        least(((case when x.this_month then greatest(v_today - x.ago, v_month) else v_month - x.ago end)::timestamp
          + interval '11 hours') at time zone v_user.tz, now()) as called_at
      from (values
        (1, true, 0, 'not_interested'::public.lost_reason),
        (2, true, 1, 'not_interested'),
        (3, true, 2, 'too_expensive'),
        (4, true, 4, null),
        (5, false, 3, 'has_someone'),
        (6, false, 8, 'wrong_number'),
        (7, false, 12, 'demo_not_bought')
      ) x (n, this_month, ago, reason)
    ) l;

    -- The log rows behind those leads: the user's call, then Demo sent (the
    -- admin's, not a call) and maybe No answer.
    insert into public.status_changes (lead_id, company, actor_id, from_status, to_status, is_dial, lost_reason, previous, created_at)
    select l.id, l.company, v_user.id, 'new'::public.lead_status, l.status, true, l.lost_reason, '{}'::jsonb, l.last_call_at
    from public.leads l where l.list_id = v_list and l.demo_sent_at is null
    union all
    select l.id, l.company, v_user.id, 'new', 'demo_awaiting', true, null, '{}', l.demo_sent_at - interval '1 day'
    from public.leads l where l.list_id = v_list and l.demo_sent_at is not null
    union all
    select l.id, l.company, v_admin, 'demo_awaiting', 'demo_sent', false, null, '{}', l.demo_sent_at
    from public.leads l where l.list_id = v_list and l.demo_sent_at is not null
    union all
    select l.id, l.company, v_user.id, 'demo_sent', 'no_answer', true, null, '{}', l.last_call_at
    from public.leads l where l.list_id = v_list and l.demo_sent_at is not null and l.status = 'no_answer';

    -- Sales. `paid` is paid when the sale is marked; `parts` are paid later.
    for v_sale in
      select * from (values
        (1, false, 'M5T Sold, commission unpaid', true, 0, 1200, 200, false, array[]::numeric[], 'Paid by bank transfer', false),
        (2, false, 'M5T Sold, partly paid', true, 2, 950.50, 150, false, array[60], null, false),
        (3, false, 'M5T Sold, paid at once', true, 3, 1500, 250, true, array[]::numeric[], null, false),
        (4, false, 'M5T Sold, no commission', true, 5, 400, 0, false, array[]::numeric[], 'A favour for a friend', false),
        (5, false, 'M5T Sold last month, unpaid', false, 4, 800, 120, false, array[]::numeric[], null, false),
        (6, false, 'M5T Sold last month, paid in two parts', false, 10, 2100, 300, false, array[100, 200], null, false),
        (7, false, 'M5T Sold last month, lead deleted', false, 15, 650, 90, false, array[]::numeric[], null, true),
        (1, true, 'M5T Own sale', true, 1, 1000, null, false, array[]::numeric[], 'Met at the fair', false),
        (2, true, 'M5T Own sale last month', false, 6, 750, null, false, array[]::numeric[], null, false),
        (3, true, 'M5T Own sale last month, lead deleted', false, 11, 500, null, false, array[]::numeric[], null, true)
      ) x (n, is_admin, company, this_month, ago, amount, commission, paid, parts, note, lead_deleted)
      where x.is_admin = v_user.is_admin
    loop
      v_day := case when v_sale.this_month then greatest(v_today - v_sale.ago, v_month) else v_month - v_sale.ago end;

      insert into public.leads
        (list_id, owner_id, company, phone, phone_normalized, type, city, country, status, status_changed_at,
         demo_channel, demo_contact, agreed_price, call_count, last_call_at, last_call_status)
      values
        (v_list, v_user.id, v_sale.company, '099 000 08' || lpad(v_sale.n::text, 2, '0'), '+3859900008' || lpad(v_sale.n::text, 2, '0'),
         'Car repair', 'Osijek', 'Croatia', 'pending_payment', (v_day - 2)::timestamp at time zone v_user.tz,
         'email', 'm5t-s' || v_sale.n || '@test.invalid', v_sale.amount, 1, (v_day - 2)::timestamp at time zone v_user.tz, 'pending_payment')
      returning id into v_lead;
      insert into public.status_changes (lead_id, company, actor_id, from_status, to_status, is_dial, previous, created_at)
      values (v_lead, v_sale.company, v_user.id, 'new', 'pending_payment', true, '{}', (v_day - 2)::timestamp at time zone v_user.tz);

      v_sale_id := (public.mark_sold(v_lead, v_sale.amount, v_sale.commission, v_day, v_sale.note, v_sale.paid) ->> 'sale_id')::uuid;
      select c.id into v_commission from public.commissions c where c.sale_id = v_sale_id;
      for i in 1 .. cardinality(v_sale.parts) loop
        -- A week apart, the first one a day after the sale.
        perform public.record_commission_payment(v_commission, v_sale.parts[i], least(v_day + 7 * i - 6, v_today), 'Part ' || i);
      end loop;

      if v_sale.lead_deleted then
        delete from public.leads where id = v_lead;
      end if;
    end loop;
  end loop;

  perform set_config('request.jwt.claims', '', true);
end $$;

-- What the app should show for each user.
select p.username,
  (select count(*) from public.leads l where l.owner_id = p.id and l.status = 'demo_awaiting') as demo_awaiting,
  (select count(*) from public.leads l where l.owner_id = p.id and l.status = 'pending_payment') as pending_payment,
  (select count(*) from public.leads l where l.owner_id = p.id and l.follow_up_at is not null) as follow_ups,
  count(s.id) filter (where s.this_month) as sales_this_month,
  coalesce(sum(s.sale_amount) filter (where s.this_month), 0) as revenue_this_month,
  count(s.id) filter (where not s.this_month) as sales_before,
  coalesce(sum(s.sale_amount) filter (where not s.this_month), 0) as revenue_before,
  sum(s.commission) as commission, sum(s.paid) as paid, sum(s.owed) as owed
from public.profiles p
left join lateral (
  select o.*, o.sold_on >= date_trunc('month', now() at time zone p.timezone)::date as this_month
  from public.sales_overview o where o.seller_id = p.id
) s on true
where p.username is not null
group by p.id
order by p.username;
