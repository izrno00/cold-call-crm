-- M5 task 8: closing and reopening a caller's account (PRD §5, DB.md §6).
--   deactivation_preview(user)            what the admin sees before deciding
--   deactivate_user(user, leads action)   moves or deletes the leads, locks the user out
--   reactivate_user(user)                 lets the user in again, without the leads
--
-- All three are SECURITY DEFINER and refuse anyone but the active admin
-- (require_admin). They work only on callers who finished onboarding, so the
-- admin can't lock themselves out. The ban on the login itself is set by the
-- Server Action, through the Auth API; `is_active` already keeps the user out.
--
-- Dials, sales, commissions and payments are never touched: they belong to the
-- user, not to the leads.
--
-- Errors:
--   42501  not an active admin
--   P0002  the user doesn't exist, or hasn't finished onboarding
--   55000  the user is already inactive, or already active
--   22023  not a caller, or an unknown leads action

-- ---------------------------------------------------------------------------
-- deactivation_preview(user) →
--   { lists, leads, demo_awaiting, demo_sent, pending_payment, call_later, owed }
--
-- `demo_sent` is every open follow-up, also after a No answer, as in the queue.
-- ---------------------------------------------------------------------------
create function public.deactivation_preview(p_user uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_role public.user_role;
begin
  perform public.require_admin();

  select p.role into v_role from public.profiles p where p.id = p_user and p.username is not null;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  if v_role <> 'caller' then
    raise exception 'Only callers can be deactivated' using errcode = '22023';
  end if;

  return (
    select jsonb_build_object(
      'lists', (select count(*) from public.lists l where l.owner_id = p_user),
      'leads', count(*),
      'demo_awaiting', count(*) filter (where d.status = 'demo_awaiting'),
      'demo_sent', count(*) filter (where d.follow_up_at is not null),
      'pending_payment', count(*) filter (where d.status = 'pending_payment'),
      'call_later', count(*) filter (where d.status = 'call_later'),
      'owed', (select coalesce(sum(b.owed), 0) from public.commission_balances b where b.user_id = p_user)
    )
    from public.leads d
    where d.owner_id = p_user
  );
end;
$$;

comment on function public.deactivation_preview(uuid) is 'What deactivating a caller affects: lists, leads, open deals by status, callbacks and commission owed. Admin only.';

-- ---------------------------------------------------------------------------
-- deactivate_user(user, 'move' | 'delete')
--
--   move    the lists become the admin's, named "[username] – [list name]" (cut
--           to 100 characters), with their leads and imports
--   delete  the lists go, and their leads with them
-- ---------------------------------------------------------------------------
create function public.deactivate_user(p_user uuid, p_leads_action text)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_user public.profiles;
  v_timezone text;
begin
  perform public.require_admin();
  if p_leads_action is null or p_leads_action not in ('move', 'delete') then
    raise exception 'Choose what happens to the leads' using errcode = '22023';
  end if;

  -- One deactivation at a time. Not a plain `for update`: a call the user is
  -- saving right now holds its lead and needs to refer to this row.
  select * into v_user from public.profiles p
  where p.id = p_user and p.username is not null
  for no key update;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  if v_user.role <> 'caller' then
    raise exception 'Only callers can be deactivated' using errcode = '22023';
  end if;
  if not v_user.is_active then
    raise exception 'This user is already deactivated' using errcode = '55000';
  end if;

  -- M6: cancel the user's pending transfers here, both ways, before their leads
  -- move or go (`leads.pending_transfer_id`).

  -- Wait for an import or a merge that is running. In id order, like merge_lists.
  perform 1 from public.lists l where l.owner_id = p_user order by l.id for update;

  if p_leads_action = 'move' then
    select p.timezone into v_timezone from public.profiles p where p.id = v_uid;

    -- The lists first: leads_classify_guard gives a lead the owner of its list.
    update public.lists l set
      owner_id = v_uid,
      name = rtrim(left(v_user.username::text || ' – ' || btrim(l.name), 100))
    where l.owner_id = p_user;

    -- A follow-up is due from the start of a day in its owner's timezone, so it
    -- keeps its day, not its instant. A callback is an instant, and stays.
    update public.leads d set
      owner_id = v_uid,
      follow_up_at = (d.follow_up_at at time zone v_user.timezone)::date::timestamp at time zone v_timezone
    where d.owner_id = p_user;

    update public.imports i set owner_id = v_uid where i.owner_id = p_user;
  else
    -- The leads go with their list. Calls and sales stay, without their lead.
    delete from public.lists l where l.owner_id = p_user;
    -- An import outlives its list, with the rows it skipped, so it goes too.
    delete from public.imports i where i.owner_id = p_user;
  end if;

  update public.profiles p set is_active = false, deactivated_at = now() where p.id = p_user;
end;
$$;

comment on function public.deactivate_user(uuid, text) is 'Deactivates a caller, and moves their lists, leads and imports to the admin or deletes them. Calls, sales and commission stay theirs. Admin only.';

-- ---------------------------------------------------------------------------
-- reactivate_user(user): the login works again. Leads don't come back.
-- ---------------------------------------------------------------------------
create function public.reactivate_user(p_user uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_user public.profiles;
begin
  perform public.require_admin();

  select * into v_user from public.profiles p
  where p.id = p_user and p.username is not null
  for no key update;
  if not found then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  if v_user.role <> 'caller' then
    raise exception 'Only callers can be reactivated' using errcode = '22023';
  end if;
  if v_user.is_active then
    raise exception 'This user is already active' using errcode = '55000';
  end if;

  update public.profiles p set is_active = true, deactivated_at = null where p.id = p_user;
end;
$$;

comment on function public.reactivate_user(uuid) is 'Reactivates a deactivated caller. Their leads don''t come back. Admin only.';

revoke execute on function public.deactivation_preview(uuid) from public, anon;
revoke execute on function public.deactivate_user(uuid, text) from public, anon;
revoke execute on function public.reactivate_user(uuid) from public, anon;
grant execute on function public.deactivation_preview(uuid) to authenticated;
grant execute on function public.deactivate_user(uuid, text) to authenticated;
grant execute on function public.reactivate_user(uuid) to authenticated;

-- ---------------------------------------------------------------------------
-- History row, so the migration shows up in `supabase migration list`.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('20261213140000', 'deactivate_user')
on conflict do nothing;
