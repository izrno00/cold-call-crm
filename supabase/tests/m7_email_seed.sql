-- M7 task 2: leads for trying the morning email. Run by the owner in the Supabase
-- SQL editor, after m7_seed.sql and the morning_email migration. Everything here is
-- removed by m7_seed_cleanup.sql.
--
-- For the admin and for one caller (set the username below) it adds 19 leads to
-- the list "M7 test", all named "M7T Mail …":
--   * 12 overdue callbacks, 2 overdue follow-ups   → 14 overdue, so "and 4 more"
--   * 3 callbacks in the next hours, 2 follow-ups due
--   * one company with HTML in its name, one without a phone
-- It also clears the day of the last morning email for both, so they can get one
-- again today. (Resend still remembers an email for 24 hours: a second one on the
-- same local day isn't delivered twice.)
--
-- Every time is relative to now, so run it again for fresh data: it first removes
-- its own leads.

do $$
declare
  v_caller constant text := 'test.invite'; -- the test account of m7_seed.sql
  v_user record;
  v_list uuid;
  n integer := 0;
begin
  delete from public.leads where company like 'M7T Mail %';

  for v_user in
    select p.id, p.timezone as tz, (now() at time zone p.timezone)::date as today
    from public.profiles p
    where p.is_active and (p.role = 'admin' or p.username::text = v_caller)
  loop
    select l.id into v_list from public.lists l where l.owner_id = v_user.id and l.name = 'M7 test' limit 1;
    if v_list is null then
      raise exception 'Run m7_seed.sql first: there is no list "M7 test".';
    end if;
    n := n + 1;

    insert into public.leads
      (list_id, owner_id, company, phone, type, city, country, status, status_changed_at, callback_at, follow_up_at,
       demo_channel, demo_contact, demo_link, demo_sent_at, call_count, last_call_at, last_call_status)
    select v_list, v_user.id, 'M7T Mail ' || x.company, x.phone, 'Hair salon', 'Zagreb', 'Croatia',
      x.status::public.lead_status, now() - interval '1 day',
      case when x.status = 'call_later' then x.at end,
      case when x.status = 'demo_sent' then x.at end,
      'email', 'm7t@test.invalid',
      case when x.status = 'demo_sent' then 'https://example.com/m7t-mail' end,
      case when x.status = 'demo_sent' then x.at - interval '2 days' end,
      1, now() - interval '1 day', 'call_later'
    from (
      select 'missed ' || i, '099 000 21' || lpad(i::text, 2, '0'), 'call_later', now() - i * interval '7 hours'
      from generate_series(1, 10) i
      union all values
        ('<b>Bold</b> & "Sons"', '099 000 2111', 'call_later', now() - interval '4 days'),
        ('without a phone', null, 'call_later', now() - interval '5 days'),
        ('follow-up from last week', '099 000 2113', 'demo_sent', (v_user.today - 6)::timestamp at time zone v_user.tz),
        ('follow-up since 3 days', '099 000 2114', 'demo_sent', (v_user.today - 3)::timestamp at time zone v_user.tz),
        ('callback 1', '+385 99 000 2115', 'call_later', now() + interval '2 hours'),
        ('callback 2', '099 000 2116', 'call_later', now() + interval '3 hours 30 minutes'),
        ('callback 3 Čačić & Žužul', '099 000 2117', 'call_later', now() + interval '5 hours'),
        ('follow-up due yesterday', '099 000 2118', 'demo_sent', (v_user.today - 1)::timestamp at time zone v_user.tz),
        ('follow-up due today', '099 000 2119', 'demo_sent', v_user.today::timestamp at time zone v_user.tz)
    ) x (company, phone, status, at);

    update public.profiles set last_morning_email_on = null where id = v_user.id;
  end loop;
  if n < 2 then
    raise exception 'There is no active caller named %. Change v_caller at the top.', v_caller;
  end if;
end $$;

-- Two rows, 19 leads each.
select p.username, count(*) as leads
from public.leads l join public.profiles p on p.id = l.owner_id
where l.company like 'M7T Mail %'
group by p.username
order by p.username;
