-- M7 task 2: the morning summary email (PRD §11.2, DB.md §6).
--   morning_email_recipients(now)   who gets an email now, and what is in it
--   mark_morning_email_sent(...)    notes that a user got the email of a day
--
-- Only the cron route (app/api/cron/morning-email) calls these, with the service
-- role. Both are SECURITY DEFINER, because that role can read neither auth.users
-- nor write to profiles. No other API role can call them: the first one returns
-- every user's address and leads.
--
-- This also installs pg_net, for the job that calls the route. The job itself is
-- made at go-live with supabase/setup/morning_email_cron.sql: until then there is
-- no address that Supabase could call.

create extension if not exists pg_net with schema extensions;

-- ---------------------------------------------------------------------------
-- morning_email_recipients
--
-- A user gets an email when they are active and onboarded, have the switch on,
-- their clock says 08:xx, they had none on that day of theirs, and there is
-- something to list. Going by the clock, daylight saving needs no care.
--
-- The sections follow DB.md §2.5 "Reminders", on the user's own leads only:
--   overdue     callbacks whose time has passed, also earlier today, and
--               follow-ups from the 3rd calendar day after their due day
--   callbacks   callbacks in the rest of today
--   follow_ups  due, but not overdue
-- Each has its total and its first 10 items, oldest first:
--   { lead_id, list_id, company, phone, kind: "callback" | "follow_up", at }
--
-- `queue_demo` and `queue_payment` are the leads that wait for the admin, the
-- same ones as the number next to Queue in the sidebar. Null for a caller. For an
-- admin they are reason enough for an email.
--
-- `p_now` is for the tests; the route leaves it out.
-- ---------------------------------------------------------------------------
create function public.morning_email_recipients(p_now timestamptz default now())
returns table (
  user_id uuid,
  email text,
  username text,
  timezone text,
  local_day date,
  overdue_total integer,
  overdue jsonb,
  callbacks_total integer,
  callbacks jsonb,
  follow_ups_total integer,
  follow_ups jsonb,
  queue_demo integer,
  queue_payment integer
)
language sql
stable
security definer
set search_path = ''
as $$
  with users as (
    select p.id, a.email::text as email, p.username::text as username, p.role, p.timezone as tz,
      (p_now at time zone p.timezone)::date as today
    from public.profiles p
    join auth.users a on a.id = p.id
    where p.is_active
      and p.username is not null
      and p.morning_email_enabled
      and a.email is not null
      and extract(hour from p_now at time zone p.timezone) = 8
      and p.last_morning_email_on is distinct from (p_now at time zone p.timezone)::date
  ),
  found as (
    select u.id as user_id, l.id, l.list_id, l.company, l.phone, 'callback' as kind, l.callback_at as due_at,
      case when l.callback_at < p_now then 'overdue' else 'callbacks' end as section
    from users u
    join public.leads l on l.owner_id = u.id
    where l.status = 'call_later'
      and l.callback_at < (u.today + 1)::timestamp at time zone u.tz
    union all
    select u.id, l.id, l.list_id, l.company, l.phone, 'follow_up', l.follow_up_at,
      case
        when p_now >= ((l.follow_up_at at time zone u.tz)::date + 3)::timestamp at time zone u.tz then 'overdue'
        else 'follow_ups'
      end
    from users u
    join public.leads l on l.owner_id = u.id
    where l.follow_up_at <= p_now
  ),
  ranked as (
    select f.*, row_number() over (partition by f.user_id, f.section order by f.due_at, f.id) as n
    from found f
  ),
  sections as (
    select r.user_id, r.section, count(*)::integer as total,
      jsonb_agg(
        jsonb_build_object(
          'lead_id', r.id,
          'list_id', r.list_id,
          'company', r.company,
          'phone', r.phone,
          'kind', r.kind,
          'at', r.due_at
        ) order by r.n
      ) filter (where r.n <= 10) as items
    from ranked r
    group by r.user_id, r.section
  ),
  queue as (
    select
      (count(*) filter (where l.status = 'demo_awaiting'))::integer as demo,
      (count(*) filter (where l.status = 'pending_payment'))::integer as payment
    from public.leads l
    where l.status in ('demo_awaiting', 'pending_payment')
  )
  select u.id, u.email, u.username, u.tz, u.today,
    coalesce(o.total, 0), coalesce(o.items, '[]'),
    coalesce(c.total, 0), coalesce(c.items, '[]'),
    coalesce(f.total, 0), coalesce(f.items, '[]'),
    case when u.role = 'admin' then q.demo end,
    case when u.role = 'admin' then q.payment end
  from users u
  cross join queue q
  left join sections o on o.user_id = u.id and o.section = 'overdue'
  left join sections c on c.user_id = u.id and c.section = 'callbacks'
  left join sections f on f.user_id = u.id and f.section = 'follow_ups'
  where o.total > 0 or c.total > 0 or f.total > 0
    or (u.role = 'admin' and q.demo + q.payment > 0)
  order by u.id;
$$;

comment on function public.morning_email_recipients(timestamptz) is 'Who gets the morning email now (their clock says 08:xx) and what it lists. Service role only: it returns addresses and leads of every user.';

-- ---------------------------------------------------------------------------
-- mark_morning_email_sent: after Resend took the email. `p_day` is the
-- `local_day` from above, so a run that ends after midnight can't mix days up.
-- ---------------------------------------------------------------------------
create function public.mark_morning_email_sent(p_user uuid, p_day date)
returns void
language sql
volatile
security definer
set search_path = ''
as $$
  update public.profiles p set last_morning_email_on = p_day where p.id = p_user;
$$;

comment on function public.mark_morning_email_sent(uuid, date) is 'Notes that a user got the morning email of a day, so no second one goes out. Service role only.';

revoke execute on function public.morning_email_recipients(timestamptz) from public, anon, authenticated;
revoke execute on function public.mark_morning_email_sent(uuid, date) from public, anon, authenticated;
grant execute on function public.morning_email_recipients(timestamptz) to service_role;
grant execute on function public.mark_morning_email_sent(uuid, date) to service_role;

-- PostgREST has to learn the two functions.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- History row, so the migration shows up in `supabase migration list`.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('20261214130000', 'morning_email')
on conflict do nothing;
