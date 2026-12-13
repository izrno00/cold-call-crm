-- M4 test data for the dashboard. Run by the owner in the Supabase SQL editor.
-- Remove it with m4_seed_cleanup.sql.
--
-- For the admin and for one caller (set the username below) it makes a list
-- "M4 test" whose leads are all named "M4T …":
--   * 7 overdue callbacks: 2 from earlier today, 5 from earlier days
--   * 6 callbacks later today, the first one 5 minutes from now, and 1 tomorrow
--   * 7 follow-ups: 3 due, 3 overdue (one kept open by a No answer), 1 not due yet
--   * 12 called leads, with calls on every day from the 1st of last month to today
--
-- Every time is relative to now, so run it again on another day for fresh data:
-- it first removes its own rows, with the same two deletes as the cleanup. The
-- whole thing is one statement, so it either all happens or nothing does.
-- Run late in the evening, "later today" is squeezed in before midnight.

do $$
declare
  v_caller constant text := 'test.invite'; -- the caller who gets test data
  v_admin uuid;
  v_user record;
  v_list uuid;
  v_today date;
  v_month date; -- the 1st of this month, and of last month
  v_first date;
  v_start timestamptz; -- today, in the user's timezone
  v_end timestamptz;
begin
  select p.id into strict v_admin from public.profiles p where p.role = 'admin' and p.is_active;
  if not exists (
    select 1 from public.profiles p where p.username::text = v_caller and p.role = 'caller' and p.is_active
  ) then
    raise exception 'There is no active caller named %. Change v_caller at the top.', v_caller;
  end if;

  delete from public.status_changes where company like 'M4T %';
  delete from public.lists where name = 'M4 test';

  for v_user in
    select p.id, p.timezone as tz, (p.id = v_admin) as is_admin
    from public.profiles p
    where p.id = v_admin or p.username::text = v_caller
  loop
    v_today := (now() at time zone v_user.tz)::date;
    v_month := date_trunc('month', v_today::timestamp)::date;
    v_first := (v_month - interval '1 month')::date;
    v_start := v_today::timestamp at time zone v_user.tz;
    v_end := (v_today + 1)::timestamp at time zone v_user.tz;

    insert into public.lists (owner_id, name) values (v_user.id, 'M4 test') returning id into v_list;

    -- Callbacks. The call that set each of them is logged further down.
    insert into public.leads
      (list_id, owner_id, company, phone, phone_normalized, type, city, country, status, status_changed_at,
       callback_at, call_count, last_call_at, last_call_status)
    select v_list, v_user.id, c.company, '099 000 01' || lpad(c.n::text, 2, '0'), '+3859900001' || lpad(c.n::text, 2, '0'),
      'Hair salon', 'Zagreb', 'Croatia', 'call_later', c.called_at, c.callback_at, 1, c.called_at, 'call_later'
    from (
      -- Earlier today: a third and two thirds of the way from midnight to now.
      select i as n, 'M4T Overdue today ' || i as company, v_start + (now() - v_start) * i / 3.0 as callback_at,
        v_start - interval '10 hours' as called_at
      from generate_series(1, 2) i
      union all
      select 10 + i, 'M4T Overdue ' || i || case when i = 1 then ' day' else ' days' end,
        ((v_today - i)::timestamp + interval '11 hours') at time zone v_user.tz,
        ((v_today - i - 1)::timestamp + interval '14 hours') at time zone v_user.tz
      from generate_series(1, 5) i
      union all
      -- The first in 5 minutes (it turns overdue while you watch), the rest spread up to midnight.
      select 20 + i, 'M4T Later today ' || i,
        case when i = 1 then least(now() + interval '5 minutes', now() + (v_end - now()) / 7.0)
          else now() + (v_end - now()) * i / 7.0 end,
        v_start - interval '9 hours'
      from generate_series(1, 6) i
      union all
      select 30, 'M4T Tomorrow', v_end + interval '10 hours', v_start - interval '8 hours'
    ) c;

    -- Follow-ups. `due` is how many days from today the due day is: -2 to 0 is
    -- due, -3 and earlier is overdue. Demo sent is 2 days before the due day; a
    -- No answer moved one follow-up to the day after that call.
    insert into public.leads
      (list_id, owner_id, company, phone, phone_normalized, type, city, country, status, status_changed_at,
       demo_channel, demo_contact, demo_link, demo_note, demo_sent_at, follow_up_at, call_count, last_call_at, last_call_status)
    select v_list, v_user.id, f.company, '099 000 02' || lpad(f.n::text, 2, '0'), '+3859900002' || lpad(f.n::text, 2, '0'),
      'Restaurant', 'Split', 'Croatia', f.status, coalesce(f.no_answer_at, f.sent_at),
      'email', 'm4t' || f.n || '@test.invalid', 'https://example.com/m4t-' || f.n, 'Test demo', f.sent_at,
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
        (1, 'M4T Follow-up due today', 0, 'demo_sent'::public.lead_status),
        (2, 'M4T Follow-up due since yesterday', -1, 'demo_sent'),
        (3, 'M4T Follow-up due, last day', -2, 'demo_sent'),
        (4, 'M4T Follow-up overdue', -3, 'demo_sent'),
        (5, 'M4T Follow-up long overdue', -6, 'demo_sent'),
        (6, 'M4T Follow-up overdue after No answer', -4, 'no_answer'),
        (7, 'M4T Follow-up not due yet', 2, 'demo_sent')
      ) x (n, company, due, status)
    ) f;

    -- The log rows behind those leads: the callback, or Demo awaiting (the
    -- user's call), Demo sent (the admin's, not a call) and maybe No answer.
    insert into public.status_changes (lead_id, company, actor_id, from_status, to_status, is_dial, previous, created_at)
    select l.id, l.company, v_user.id, 'new'::public.lead_status, 'call_later'::public.lead_status, true, '{}'::jsonb, l.last_call_at
    from public.leads l where l.list_id = v_list and l.status = 'call_later'
    union all
    select l.id, l.company, v_user.id, 'new', 'demo_awaiting', true, '{}', l.demo_sent_at - interval '1 day'
    from public.leads l where l.list_id = v_list and l.demo_sent_at is not null
    union all
    select l.id, l.company, v_admin, 'demo_awaiting', 'demo_sent', false, '{}', l.demo_sent_at
    from public.leads l where l.list_id = v_list and l.demo_sent_at is not null
    union all
    select l.id, l.company, v_user.id, 'demo_sent', 'no_answer', true, '{}', l.last_call_at
    from public.leads l where l.list_id = v_list and l.demo_sent_at is not null and l.status = 'no_answer';

    -- 12 leads that take the everyday calls.
    insert into public.leads
      (list_id, owner_id, company, phone, phone_normalized, type, city, country, demo_channel, demo_contact, agreed_price)
    select v_list, v_user.id, 'M4T Called ' || i, '099 000 03' || lpad(i::text, 2, '0'), '+3859900003' || lpad(i::text, 2, '0'),
      'Dental clinic', 'Rijeka', 'Croatia', 'email', 'm4t-called-' || i || '@test.invalid', 500 + 50 * i
    from generate_series(1, 12) i;

    -- The everyday calls, from 10:10 on past days, and between midnight and now
    -- today. The admin makes 2 to 6 a day and one more this month; the caller
    -- makes 1 to 4 and one more last month. So the two have different totals, and
    -- the comparison with last month goes up for one and down for the other.
    with calls as (
      select row_number() over (order by d.day, c.i) as n,
        case when d.day = v_today then v_start + (now() - v_start) * c.i / 8.0
          else (d.day::timestamp + interval '9 hours' + c.i * interval '70 minutes') at time zone v_user.tz end as at
      from (select g, v_first + g as day from generate_series(0, v_today - v_first) g) d
      cross join lateral generate_series(1,
        case when v_user.is_admin then 2 + (d.g * 7) % 5 + case when d.day >= v_month then 1 else 0 end
          else 1 + (d.g * 7) % 4 + case when d.day < v_month then 1 else 0 end end) as c (i)
    ),
    picked as (
      select calls.at, 'M4T Called ' || (1 + calls.n % 12) as company,
        (array['no_answer', 'lost', 'no_answer', 'demo_awaiting', 'no_answer', 'lost', 'pending_payment'])[1 + calls.n % 7]::public.lead_status as status
      from calls
    )
    insert into public.status_changes (lead_id, company, actor_id, from_status, to_status, is_dial, previous, created_at)
    select l.id, l.company, v_user.id,
      coalesce(lag(p.status) over (partition by l.id order by p.at), 'new'), p.status, true, '{}', p.at
    from picked p
    join public.leads l on l.list_id = v_list and l.company = p.company
    order by p.at;

    -- Their status and call count follow from those calls.
    update public.leads l set
      status = s.last_status, status_changed_at = s.last_at,
      call_count = s.calls, last_call_at = s.last_at, last_call_status = s.last_status
    from (
      select c.lead_id, count(*)::integer as calls, max(c.created_at) as last_at,
        (array_agg(c.to_status order by c.created_at desc))[1] as last_status
      from public.status_changes c
      where c.actor_id = v_user.id and c.company like 'M4T Called %'
      group by c.lead_id
    ) s
    where l.id = s.lead_id;
  end loop;
end $$;

-- What the dashboard cards should show for each user (Me).
select p.username,
  count(*) filter (where c.is_dial and c.this_month) as dials_this_month,
  count(*) filter (where c.is_dial and c.this_month and c.to_status in ('demo_awaiting', 'pending_payment')) as positive_this_month,
  (select count(*) from public.leads l where l.owner_id = p.id and l.status = 'call_later'
    and (l.callback_at at time zone p.timezone)::date = (now() at time zone p.timezone)::date) as callbacks_today,
  (select count(*) from public.leads l where l.owner_id = p.id and l.status = 'call_later'
    and l.callback_at < now()) as callbacks_overdue
from public.profiles p
left join lateral (
  select s.is_dial, s.to_status,
    date_trunc('month', s.created_at at time zone p.timezone) = date_trunc('month', now() at time zone p.timezone) as this_month
  from public.status_changes s where s.actor_id = p.id
) c on true
group by p.id
order by p.username;
