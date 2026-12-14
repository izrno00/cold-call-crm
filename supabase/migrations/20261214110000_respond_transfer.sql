-- M6 task 2: answering a transfer (PRD §8, DB.md §6).
--   respond_transfer(id, accept, target list)   the receiver accepts or declines
--
-- Accepting moves the leads as they are: status, notes, counters, callback and
-- `created_at` stay (so the list keeps its order), and a follow-up keeps its day.
-- The calls stay the sender's: `status_changes` isn't touched.
--
-- Locks are taken in the order every transfer function uses: profiles,
-- transfers, lists, leads, each by id.
--
-- Errors:
--   42501  not an active user
--   P0002  the transfer isn't sent to you ("Transfer not found"), or the chosen
--          list isn't yours ("List not found")
--   55000  it isn't pending any more (message `transfer_cancelled` or
--          `transfer_answered`)
--   22023  a bad value, or a chosen list for a whole-list transfer

-- ---------------------------------------------------------------------------
-- respond_transfer(transfer, accept, target list) → { list_id, lead_count }
--
-- Returns null for a decline. Without a target the leads go into a new list; a
-- target is only for selected leads, and that list gets no "Sent by" or note.
--
-- The sender can delete the list at the very moment they send it, and then the
-- transfer waits with fewer leads than it was sent with, or none. `lead_count`
-- is what really moved. With none left the transfer is closed as cancelled, and
-- `list_id` is null.
-- ---------------------------------------------------------------------------
create function public.respond_transfer(
  p_transfer_id uuid,
  p_accept boolean,
  p_target_list_id uuid default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_transfer public.transfers;
  v_from_timezone text;
  v_to_timezone text;
  v_ids uuid[];
  v_list uuid;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.is_active
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_accept is null then
    raise exception 'Accept or decline' using errcode = '22023';
  end if;

  -- Only to learn who the sender is; the row is read again once it is locked.
  select * into v_transfer from public.transfers t
  where t.id = p_transfer_id and t.to_user = v_uid;
  if not found then
    raise exception 'Transfer not found' using errcode = 'P0002';
  end if;

  -- Both profiles first, like send_leads. A deactivation of either one waits for
  -- this, or this waits for it and then finds the transfer cancelled.
  perform 1 from public.profiles p
  where p.id in (v_transfer.from_user, v_uid)
  order by p.id
  for share;

  select * into v_transfer from public.transfers t
  where t.id = p_transfer_id and t.to_user = v_uid
  for update;
  if not found then
    raise exception 'Transfer not found' using errcode = 'P0002';
  end if;
  if v_transfer.status = 'cancelled' then
    raise exception 'transfer_cancelled' using errcode = '55000';
  end if;
  if v_transfer.status <> 'pending' then
    raise exception 'transfer_answered' using errcode = '55000';
  end if;

  if not p_accept then
    perform public.release_transfer(p_transfer_id, 'declined');
    -- M7: notify the sender here (`transfer_declined`).
    return null;
  end if;

  if p_target_list_id is not null and v_transfer.source_list_id is not null then
    raise exception 'A whole list always becomes a new list' using errcode = '22023';
  end if;

  -- Wait for an import, a merge or a new lead that is being saved in the sent
  -- list or in the chosen one, and keep new ones out.
  perform 1 from public.lists l
  where l.id in (v_transfer.source_list_id, p_target_list_id)
  order by l.id
  for update;
  if p_target_list_id is not null and not exists (
    select 1 from public.lists l where l.id = p_target_list_id and l.owner_id = v_uid
  ) then
    raise exception 'List not found' using errcode = 'P0002';
  end if;

  with waiting as (
    select d.id from public.leads d
    where d.pending_transfer_id = p_transfer_id
    order by d.id
    for update
  )
  select array_agg(w.id) into v_ids from waiting w;
  if v_ids is null then
    perform public.release_transfer(p_transfer_id, 'cancelled');
    return jsonb_build_object('list_id', null, 'lead_count', 0);
  end if;

  if p_target_list_id is null then
    insert into public.lists (owner_id, name, note, source, sent_by, transfer_id)
    values (v_uid, v_transfer.list_name, v_transfer.note, 'transfer', v_transfer.from_user, p_transfer_id)
    returning id into v_list;
  else
    v_list := p_target_list_id;
  end if;

  select p.timezone into v_from_timezone from public.profiles p where p.id = v_transfer.from_user;
  select p.timezone into v_to_timezone from public.profiles p where p.id = v_uid;

  -- A follow-up is due from the start of a day in its owner's timezone, so it
  -- keeps its day, not its instant. A callback is an instant, and stays.
  update public.leads d set
    list_id = v_list,
    owner_id = v_uid,
    pending_transfer_id = null,
    follow_up_at = (d.follow_up_at at time zone v_from_timezone)::date::timestamp at time zone v_to_timezone
  where d.id = any (v_ids);

  -- M8: copy the sender's finished audits of these leads to the receiver here.

  -- A sent list that is empty now goes, and its import records (with the rows
  -- they skipped) move along. With a lead left, sold or added since, it stays.
  if v_transfer.source_list_id is not null and not exists (
    select 1 from public.leads d where d.list_id = v_transfer.source_list_id
  ) then
    update public.imports i set owner_id = v_uid, list_id = v_list
    where i.list_id = v_transfer.source_list_id;
    delete from public.lists l where l.id = v_transfer.source_list_id;
  end if;

  update public.transfers t set status = 'accepted', responded_at = now() where t.id = p_transfer_id;

  -- M7: notify the sender here (`transfer_accepted`).

  return jsonb_build_object('list_id', v_list, 'lead_count', cardinality(v_ids));
end;
$$;

comment on function public.respond_transfer(uuid, boolean, uuid) is 'The receiver accepts a pending transfer, into a new list or one of their own, or declines it.';

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function public.respond_transfer(uuid, boolean, uuid) from public, anon;
grant execute on function public.respond_transfer(uuid, boolean, uuid) to authenticated;

notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- History row, so the migration shows up in `supabase migration list`.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('20261214110000', 'respond_transfer')
on conflict do nothing;
