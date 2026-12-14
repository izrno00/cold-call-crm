-- M5 task 6: the Users page (PRD §9.1, DB.md §6).
--   admin_user_stats(month, user)                 one row per user, for the list and the detail page
--   admin_update_user_settings(user, limit, ranking)  the audit settings (its screen comes in task 7)
--
-- Both are SECURITY DEFINER and refuse anyone but the active admin
-- (require_admin). The first one has to be: the email is in auth.users.
--
-- Errors:
--   42501  not an active admin
--   P0002  the user doesn't exist, or hasn't finished onboarding
--   22023  a value is missing or invalid; the message can be shown as it is

-- ---------------------------------------------------------------------------
-- admin_user_stats(any day of a month, one user or null for all)
--
-- One row per user who finished onboarding, active users first, then by name.
--   of that month   dials, positives, lost, lost_reasons: the user's own calls
--                   (is_dial), so what the admin sets on a caller's lead counts
--                   for nobody; sales by sale date, for the lead's owner; earned:
--                   the commission on those sales
--   all time        paid, owed
--   now             follow_ups_due: open follow-ups that are due or overdue
--
-- `lost_reasons` is { reason: number of calls }, without the zeros; "none" is a
-- call without a reason. The month is in the admin's timezone for everyone.
-- Each table is added up per user before it is joined, so none can multiply
-- another.
-- ---------------------------------------------------------------------------
create function public.admin_user_stats(p_month date, p_user uuid default null)
returns table (
  user_id uuid,
  username text,
  email text,
  role public.user_role,
  is_active boolean,
  deactivated_at timestamptz,
  audit_daily_limit integer,
  ranking_check_allowed boolean,
  dials integer,
  positives integer,
  sales integer,
  earned numeric,
  lost integer,
  lost_reasons jsonb,
  paid numeric,
  owed numeric,
  follow_ups_due integer
)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_tz text;
  v_first date;
  v_next date;
  v_from timestamptz;
  v_before timestamptz;
begin
  perform public.require_admin();
  if p_month is null then
    raise exception 'Pick a month' using errcode = '22023';
  end if;

  select p.timezone into v_tz from public.profiles p where p.id = (select auth.uid());
  v_first := date_trunc('month', p_month::timestamp)::date;
  v_next := (v_first + interval '1 month')::date;
  -- Instants, so the indexes on created_at can be used.
  v_from := v_first::timestamp at time zone v_tz;
  v_before := v_next::timestamp at time zone v_tz;

  return query
    select
      p.id,
      p.username::text,
      u.email::text,
      p.role,
      p.is_active,
      p.deactivated_at,
      p.audit_daily_limit,
      p.ranking_check_allowed,
      coalesce(c.n_dials, 0),
      coalesce(c.n_positives, 0),
      coalesce(s.n_sales, 0),
      coalesce(e.earned_month, 0),
      coalesce(l.n_lost, 0),
      coalesce(l.reasons, '{}'::jsonb),
      coalesce(y.paid_total, 0),
      coalesce(e.earned_total, 0) - coalesce(y.paid_total, 0),
      coalesce(f.n_due, 0)
    from public.profiles p
    join auth.users u on u.id = p.id
    left join (
      select x.actor_id,
        count(*)::integer as n_dials,
        (count(*) filter (where x.to_status in ('demo_awaiting', 'pending_payment')))::integer as n_positives
      from public.status_changes x
      where x.is_dial and x.created_at >= v_from and x.created_at < v_before
        and (p_user is null or x.actor_id = p_user)
      group by x.actor_id
    ) c on c.actor_id = p.id
    left join (
      select r.actor_id, sum(r.n)::integer as n_lost, jsonb_object_agg(r.reason, r.n) as reasons
      from (
        select x.actor_id, coalesce(x.lost_reason::text, 'none') as reason, count(*)::integer as n
        from public.status_changes x
        where x.is_dial and x.to_status = 'lost' and x.created_at >= v_from and x.created_at < v_before
          and (p_user is null or x.actor_id = p_user)
        group by 1, 2
      ) r
      group by r.actor_id
    ) l on l.actor_id = p.id
    left join (
      select x.seller_id, count(*)::integer as n_sales
      from public.sales x
      where x.sold_on >= v_first and x.sold_on < v_next and (p_user is null or x.seller_id = p_user)
      group by x.seller_id
    ) s on s.seller_id = p.id
    left join (
      select x.user_id as earner,
        sum(x.amount) as earned_total,
        sum(x.amount) filter (where x.sold_on >= v_first and x.sold_on < v_next) as earned_month
      from public.commissions x
      where p_user is null or x.user_id = p_user
      group by x.user_id
    ) e on e.earner = p.id
    left join (
      select x.user_id as payee, sum(x.amount) as paid_total
      from public.commission_payments x
      where p_user is null or x.user_id = p_user
      group by x.user_id
    ) y on y.payee = p.id
    left join (
      -- follow_up_at is already the start of the due day in the owner's timezone.
      select x.owner_id, count(*)::integer as n_due
      from public.leads x
      where x.follow_up_at <= now() and (p_user is null or x.owner_id = p_user)
      group by x.owner_id
    ) f on f.owner_id = p.id
    where p.username is not null and (p_user is null or p.id = p_user)
    order by p.is_active desc, lower(p.username::text);
end;
$$;

comment on function public.admin_user_stats(date, uuid) is 'The Users page: one row per onboarded user, or one user. Calls, sales, earned commission and Lost reasons of a month (admin''s timezone), all-time paid and owed, follow-ups due now. Admin only.';

-- ---------------------------------------------------------------------------
-- admin_update_user_settings: both audit settings are replaced. Callers can't
-- update these columns themselves (column grants on profiles).
-- ---------------------------------------------------------------------------
create function public.admin_update_user_settings(
  p_user uuid,
  p_audit_daily_limit integer,
  p_ranking_allowed boolean
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  perform public.require_admin();
  if p_audit_daily_limit is null or p_audit_daily_limit not between 0 and 1000 then
    raise exception 'Audits per day must be a number from 0 to 1000' using errcode = '22023';
  end if;
  if p_ranking_allowed is null then
    raise exception 'Choose if the ranking check is allowed' using errcode = '22023';
  end if;

  update public.profiles set
    audit_daily_limit = p_audit_daily_limit,
    ranking_check_allowed = p_ranking_allowed
  where id = p_user and username is not null;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
end;
$$;

comment on function public.admin_update_user_settings(uuid, integer, boolean) is 'Sets a user''s audits per day (0 to 1000) and whether the ranking check is allowed. Admin only.';

revoke execute on function public.admin_user_stats(date, uuid) from public, anon;
revoke execute on function public.admin_update_user_settings(uuid, integer, boolean) from public, anon;
grant execute on function public.admin_user_stats(date, uuid) to authenticated;
grant execute on function public.admin_update_user_settings(uuid, integer, boolean) to authenticated;

-- ---------------------------------------------------------------------------
-- History row, so the migration shows up in `supabase migration list`.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('20261213130000', 'admin_users')
on conflict do nothing;
