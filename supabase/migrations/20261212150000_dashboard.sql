-- M4 task 1: the dashboard's numbers (PRD §6, DB.md §6).
--   dashboard_daily(scope)      one row per day, 1st of last month to today
--   dashboard_callbacks(scope)  callbacks for today and overdue ones, as counts
--
-- Both are SECURITY DEFINER, so they check auth.uid(), the role and the scope
-- themselves: "team" counts rows the caller's own RLS policies hide, and only
-- numbers leave the functions, never lead data.
--
-- Errors:
--   42501  no active user, or "team" asked for by someone who isn't the admin
--   22023  the scope isn't "me" or "team"

-- ---------------------------------------------------------------------------
-- dashboard_daily(scope) → day, dials, positives, sales
--
-- Every day is there, zeros included, in order (at most 62 rows). The last row
-- is today. Days are in the viewer's timezone, for "team" too, so the totals
-- of a day are the same 24 hours for everyone.
-- The range covers this and last month, and so this and last week as well.
-- ---------------------------------------------------------------------------
create function public.dashboard_daily(p_scope text default 'me')
returns table (day date, dials integer, positives integer, sales integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.user_role;
  v_tz text;
  v_today date;
  v_first date;
  v_from timestamptz;
begin
  select p.role, p.timezone into v_role, v_tz
  from public.profiles p
  where p.id = v_uid and p.is_active;
  if v_uid is null or v_role is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_scope is null or p_scope not in ('me', 'team') then
    raise exception 'Invalid scope' using errcode = '22023';
  end if;
  if p_scope = 'team' and v_role <> 'admin' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  v_today := (now() at time zone v_tz)::date;
  v_first := (date_trunc('month', v_today::timestamp) - interval '1 month')::date;
  -- An instant, so the indexes on created_at can be used.
  v_from := v_first::timestamp at time zone v_tz;

  -- Two queries, so that each scope uses its own partial index:
  -- status_changes_dial_idx and status_changes_actor_dial_idx.
  if p_scope = 'team' then
    return query
      select d.local_day::date, coalesce(c.n_dials, 0), coalesce(c.n_positives, 0),
        0 -- M5 fills sales from sales.sold_at and seller_id.
      from generate_series(v_first::timestamp, v_today::timestamp, interval '1 day') as d (local_day)
      left join (
        select (s.created_at at time zone v_tz)::date as local_day,
          count(*)::integer as n_dials,
          (count(*) filter (where s.to_status in ('demo_awaiting', 'pending_payment')))::integer as n_positives
        from public.status_changes s
        where s.is_dial and s.created_at >= v_from
        group by 1
      ) c on c.local_day = d.local_day::date
      order by d.local_day;
  else
    return query
      select d.local_day::date, coalesce(c.n_dials, 0), coalesce(c.n_positives, 0),
        0 -- M5 fills sales from sales.sold_at and seller_id.
      from generate_series(v_first::timestamp, v_today::timestamp, interval '1 day') as d (local_day)
      left join (
        select (s.created_at at time zone v_tz)::date as local_day,
          count(*)::integer as n_dials,
          (count(*) filter (where s.to_status in ('demo_awaiting', 'pending_payment')))::integer as n_positives
        from public.status_changes s
        where s.is_dial and s.actor_id = v_uid and s.created_at >= v_from
        group by 1
      ) c on c.local_day = d.local_day::date
      order by d.local_day;
  end if;
end;
$$;

comment on function public.dashboard_daily(text) is 'Dials, positive answers and sales per day, from the 1st of last month to today. team = admin only.';

revoke execute on function public.dashboard_daily(text) from public, anon;
grant execute on function public.dashboard_daily(text) to authenticated;

-- ---------------------------------------------------------------------------
-- dashboard_callbacks(scope) → today, overdue (always one row)
--
--   today    Call later leads whose callback is today, including the ones whose
--            time has already passed
--   overdue  Call later leads whose callback time has passed, on any day
-- A callback missed earlier today is in both. "Today" is in the lead owner's
-- timezone (DB.md §2.5 "Reminders"), so for "team" it can differ per owner.
-- ---------------------------------------------------------------------------
create function public.dashboard_callbacks(p_scope text default 'me')
returns table (today integer, overdue integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.user_role;
begin
  select p.role into v_role
  from public.profiles p
  where p.id = v_uid and p.is_active;
  if v_uid is null or v_role is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_scope is null or p_scope not in ('me', 'team') then
    raise exception 'Invalid scope' using errcode = '22023';
  end if;
  if p_scope = 'team' and v_role <> 'admin' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  return query
    select
      (count(*) filter (where l.callback_at >= b.day_start))::integer,
      (count(*) filter (where l.callback_at < now()))::integer
    from public.profiles p
    cross join lateral (
      select
        (now() at time zone p.timezone)::date::timestamp at time zone p.timezone as day_start,
        ((now() at time zone p.timezone)::date + 1)::timestamp at time zone p.timezone as day_end
    ) b
    join public.leads l
      on l.owner_id = p.id and l.status = 'call_later' and l.callback_at < b.day_end
    where p_scope = 'team' or p.id = v_uid;
end;
$$;

comment on function public.dashboard_callbacks(text) is 'How many callbacks are for today (times already passed included) and how many are overdue. Counts only. team = admin only.';

revoke execute on function public.dashboard_callbacks(text) from public, anon;
grant execute on function public.dashboard_callbacks(text) to authenticated;

-- ---------------------------------------------------------------------------
-- History row, so the migration shows up in `supabase migration list`.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('20261212150000', 'dashboard')
on conflict do nothing;
