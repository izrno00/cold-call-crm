-- M5 task 5: real sales on the dashboard, and the earnings row (PRD §6.1, DB.md §6).
--   dashboard_daily(scope)     as before, and now `sales` is filled in
--   dashboard_earnings(scope)  the money under the cards, one row
--
-- Both are SECURITY DEFINER and check auth.uid(), the role and the scope
-- themselves. A caller can't read `sales` (it holds the sale amount), so their
-- own number of sales is counted here, and only the number leaves the function.
--
-- Errors, as before:
--   42501  no active user, or "team" asked for by someone who isn't the admin
--   22023  the scope isn't "me" or "team"

-- ---------------------------------------------------------------------------
-- dashboard_daily(scope) → day, dials, positives, sales
--
-- As in 20261212150000, with the same signature and grants. Every day is there,
-- zeros included, in order (at most 62 rows). The last row is today, in the
-- viewer's timezone.
--
-- `sales` counts the sales of each `sold_on`, credited to the lead's owner
-- (`seller_id`). That is a plain day picked by the admin, so it isn't moved to
-- the viewer's timezone. Calls and sales are each added up per day before they
-- are joined, so neither can multiply the other.
-- ---------------------------------------------------------------------------
create or replace function public.dashboard_daily(p_scope text default 'me')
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

  -- Two queries, so that each scope uses its own indexes:
  -- status_changes_dial_idx and sales_sold_on_idx, or
  -- status_changes_actor_dial_idx and sales_seller_sold_on_idx.
  if p_scope = 'team' then
    return query
      select d.local_day::date, coalesce(c.n_dials, 0), coalesce(c.n_positives, 0), coalesce(o.n_sales, 0)
      from generate_series(v_first::timestamp, v_today::timestamp, interval '1 day') as d (local_day)
      left join (
        select (s.created_at at time zone v_tz)::date as local_day,
          count(*)::integer as n_dials,
          (count(*) filter (where s.to_status in ('demo_awaiting', 'pending_payment')))::integer as n_positives
        from public.status_changes s
        where s.is_dial and s.created_at >= v_from
        group by 1
      ) c on c.local_day = d.local_day::date
      left join (
        select s.sold_on, count(*)::integer as n_sales
        from public.sales s
        where s.sold_on between v_first and v_today
        group by s.sold_on
      ) o on o.sold_on = d.local_day::date
      order by d.local_day;
  else
    return query
      select d.local_day::date, coalesce(c.n_dials, 0), coalesce(c.n_positives, 0), coalesce(o.n_sales, 0)
      from generate_series(v_first::timestamp, v_today::timestamp, interval '1 day') as d (local_day)
      left join (
        select (s.created_at at time zone v_tz)::date as local_day,
          count(*)::integer as n_dials,
          (count(*) filter (where s.to_status in ('demo_awaiting', 'pending_payment')))::integer as n_positives
        from public.status_changes s
        where s.is_dial and s.actor_id = v_uid and s.created_at >= v_from
        group by 1
      ) c on c.local_day = d.local_day::date
      left join (
        select s.sold_on, count(*)::integer as n_sales
        from public.sales s
        where s.seller_id = v_uid and s.sold_on between v_first and v_today
        group by s.sold_on
      ) o on o.sold_on = d.local_day::date
      order by d.local_day;
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- dashboard_earnings(scope) → always one row
--
--                  a caller                         the admin
--   earned_month   commission on this month's       null
--                  sales (by sale date)
--   paid_month     payments dated this month, for   null
--                  sales of any month
--   owed_total     what they are still owed, over   what the whole team is
--                  all their sales                  owed, in both scopes
--   revenue_month  null: callers never see sale     this month's sale amounts,
--                  amounts                          the admin's own or everyone's
--
-- Null means "not for this role"; a sum of nothing is 0. The month is the whole
-- calendar month of today in the viewer's timezone, as on the Sales page.
-- ---------------------------------------------------------------------------
create function public.dashboard_earnings(p_scope text default 'me')
returns table (earned_month numeric, paid_month numeric, owed_total numeric, revenue_month numeric)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.user_role;
  v_tz text;
  v_from date;
  v_before date;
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

  v_from := date_trunc('month', now() at time zone v_tz)::date;
  v_before := (v_from + interval '1 month')::date;

  if v_role = 'admin' then
    return query
      select
        null::numeric,
        null::numeric,
        (select coalesce(sum(c.amount), 0) from public.commissions c)
          - (select coalesce(sum(p.amount), 0) from public.commission_payments p),
        case when p_scope = 'team' then (
          select coalesce(sum(s.sale_amount), 0) from public.sales s
          where s.sold_on >= v_from and s.sold_on < v_before
        ) else (
          select coalesce(sum(s.sale_amount), 0) from public.sales s
          where s.seller_id = v_uid and s.sold_on >= v_from and s.sold_on < v_before
        ) end;
  else
    return query
      select
        (select coalesce(sum(c.amount), 0) from public.commissions c
          where c.user_id = v_uid and c.sold_on >= v_from and c.sold_on < v_before),
        (select coalesce(sum(p.amount), 0) from public.commission_payments p
          where p.user_id = v_uid and p.paid_on >= v_from and p.paid_on < v_before),
        (select coalesce(sum(c.amount), 0) from public.commissions c where c.user_id = v_uid)
          - (select coalesce(sum(p.amount), 0) from public.commission_payments p where p.user_id = v_uid),
        null::numeric;
  end if;
end;
$$;

comment on function public.dashboard_earnings(text) is 'The money on the dashboard. A caller: commission earned and paid this month and owed in total. The admin: revenue this month (follows the scope) and the commission owed to the whole team. team = admin only.';

revoke execute on function public.dashboard_earnings(text) from public, anon;
grant execute on function public.dashboard_earnings(text) to authenticated;

-- ---------------------------------------------------------------------------
-- History row, so the migration shows up in `supabase migration list`.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('20261213120000', 'dashboard_sales')
on conflict do nothing;
