-- M6 task 1: sending leads (PRD §8, DB.md §2.10, §6).
--   transfers                  one row per sending, with the numbers the receiver sees
--   send_preview(ids | list)   what the sender sees before sending
--   send_leads(to, ids | list, note)   locks the leads and makes the transfer
--   cancel_transfer(id)        the sender takes it back
--   release_transfer(id, status)       internal: ends a pending transfer, unlocks its leads
--   deactivate_user(...)       replaced: it also cancels the user's pending transfers
-- Accepting and declining come with M6 task 2 (respond_transfer).
--
-- While a transfer is pending, `leads.pending_transfer_id` says which leads are
-- in it. Those leads can't change, so the counts are stored when it is sent, and
-- the receiver reads only the transfer: the policies on `leads` stay as they are.
--
-- Every function that writes takes its locks in the same order, so they can't
-- deadlock: profiles, transfers, lists, leads, each by id.
--
-- Errors:
--   42501  not an active user
--   P0002  the receiver, list or transfer doesn't exist, or isn't yours
--   55000  nothing can be sent, or the transfer isn't pending any more
--          (message `transfer_cancelled` or `transfer_answered`)
--   22023  a bad value

-- ---------------------------------------------------------------------------
-- transfers
-- ---------------------------------------------------------------------------
create table public.transfers (
  id uuid primary key default gen_random_uuid(),
  from_user uuid not null references public.profiles (id) on delete cascade,
  to_user uuid not null references public.profiles (id) on delete cascade,
  status public.transfer_status not null default 'pending',
  note text,
  list_name text not null,
  source_list_id uuid references public.lists (id) on delete set null,
  lead_count int not null,
  status_counts jsonb not null,
  created_at timestamptz not null default now(),
  responded_at timestamptz,
  constraint transfers_two_people check (from_user <> to_user),
  constraint transfers_note_length check (note is null or char_length(note) <= 1000),
  constraint transfers_list_name_length check (char_length(btrim(list_name)) between 1 and 100),
  constraint transfers_has_leads check (lead_count > 0),
  constraint transfers_status_counts_object check (jsonb_typeof(status_counts) = 'object')
);

comment on table public.transfers is 'Leads sent from one user to another. Written only by send_leads, cancel_transfer, respond_transfer and deactivate_user.';
comment on column public.transfers.list_name is 'The name of the list the receiver gets.';
comment on column public.transfers.source_list_id is 'Set when a whole list was sent; null for selected leads or one lead.';
comment on column public.transfers.status_counts is 'How many of the leads had each status when sent: {"new": 80, "no_answer": 12}.';

create index transfers_to_pending_idx on public.transfers (to_user) where status = 'pending';
create index transfers_from_pending_idx on public.transfers (from_user) where status = 'pending';
create index transfers_source_list_idx on public.transfers (source_list_id);

-- The foreign keys left open since M2.
alter table public.leads
  add constraint leads_pending_transfer_id_fkey
  foreign key (pending_transfer_id) references public.transfers (id) on delete set null;
alter table public.lists
  add constraint lists_transfer_id_fkey
  foreign key (transfer_id) references public.transfers (id) on delete set null;

create index leads_pending_transfer_idx on public.leads (pending_transfer_id) where pending_transfer_id is not null;
create index lists_transfer_idx on public.lists (transfer_id) where transfer_id is not null;

-- ---------------------------------------------------------------------------
-- RLS: the two people of a transfer can read it. The admin can also read one
-- that holds a lead they may see, so the queue can say "Sending to ana".
-- ---------------------------------------------------------------------------
alter table public.transfers enable row level security;

revoke all on table public.transfers from anon, authenticated;
grant select on table public.transfers to authenticated;

create policy "transfers: sender, receiver, and admin for a visible lead"
  on public.transfers for select
  to authenticated
  using (
    from_user = (select auth.uid())
    or to_user = (select auth.uid())
    or (
      (select public.is_admin())
      -- The policies on `leads` decide which leads these are.
      and exists (select 1 from public.leads l where l.pending_transfer_id = transfers.id)
    )
  );

-- ---------------------------------------------------------------------------
-- send_preview(lead ids | list) →
--   { sendable, sold, sending, demo_awaiting, demo_sent, pending_payment, due }
--
-- sold and sending (already in a transfer) are left out of the sending; the last
-- four count among the sendable ones. `demo_sent` is every open follow-up, also
-- after a No answer, as in deactivation_preview. `due` is a callback or follow-up
-- due today or overdue, by the sender's calendar.
--
-- Security invoker, and filtered by owner: the admin can read callers' leads too.
-- ---------------------------------------------------------------------------
create function public.send_preview(p_lead_ids uuid[] default null, p_list_id uuid default null)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_timezone text;
  v_tomorrow timestamptz;
begin
  select p.timezone into v_timezone from public.profiles p where p.id = v_uid and p.is_active;
  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (p_lead_ids is null) = (p_list_id is null) then
    raise exception 'Choose leads or a list' using errcode = '22023';
  end if;
  if cardinality(p_lead_ids) not between 1 and 2000 then
    raise exception 'Select between 1 and 2000 leads' using errcode = '22023';
  end if;
  if p_list_id is not null and not exists (
    select 1 from public.lists l where l.id = p_list_id and l.owner_id = v_uid
  ) then
    raise exception 'List not found' using errcode = 'P0002';
  end if;

  v_tomorrow := ((now() at time zone v_timezone)::date + 1)::timestamp at time zone v_timezone;

  return (
    select jsonb_build_object(
      'sendable', count(*) filter (where s.sendable),
      'sold', count(*) filter (where d.status = 'sold'),
      'sending', count(*) filter (where d.status <> 'sold' and d.pending_transfer_id is not null),
      'demo_awaiting', count(*) filter (where s.sendable and d.status = 'demo_awaiting'),
      'demo_sent', count(*) filter (where s.sendable and d.follow_up_at is not null),
      'pending_payment', count(*) filter (where s.sendable and d.status = 'pending_payment'),
      'due', count(*) filter (
        where s.sendable
          and ((d.status = 'call_later' and d.callback_at < v_tomorrow) or d.follow_up_at < v_tomorrow)
      )
    )
    from public.leads d
    cross join lateral (select d.status <> 'sold' and d.pending_transfer_id is null as sendable) s
    where d.owner_id = v_uid
      and (d.list_id = p_list_id or d.id = any (p_lead_ids))
  );
end;
$$;

comment on function public.send_preview(uuid[], uuid) is 'What sending these leads, or this list, would send and leave out. Own leads only.';

-- ---------------------------------------------------------------------------
-- send_leads(receiver, lead ids | list, note) → { transfer_id, lead_count }
--
-- Leads that can't go are left out, not refused: other people's, sold ones, and
-- ones already in a transfer. Only when none is left is it an error.
-- ---------------------------------------------------------------------------
create function public.send_leads(
  p_to_user uuid,
  p_lead_ids uuid[] default null,
  p_list_id uuid default null,
  p_note text default null
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_username text;
  v_note text := nullif(btrim(coalesce(p_note, '')), '');
  v_list_name text;
  v_ids uuid[];
  v_counts jsonb;
  v_transfer uuid;
begin
  -- Both profiles first, so a deactivation can't slip in between: it waits for
  -- this, or this waits for it and then sees an inactive user.
  perform 1 from public.profiles p where p.id in (v_uid, p_to_user) order by p.id for share;

  select p.username::text into v_username from public.profiles p where p.id = v_uid and p.is_active;
  if v_username is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if (p_lead_ids is null) = (p_list_id is null) then
    raise exception 'Choose leads or a list' using errcode = '22023';
  end if;
  if cardinality(p_lead_ids) not between 1 and 2000 then
    raise exception 'Select between 1 and 2000 leads' using errcode = '22023';
  end if;
  if char_length(v_note) > 1000 then
    raise exception 'A note can have at most 1000 characters' using errcode = '22023';
  end if;
  if p_to_user = v_uid then
    raise exception 'You can''t send leads to yourself' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = p_to_user and p.is_active and p.username is not null
  ) then
    raise exception 'User not found' using errcode = 'P0002';
  end if;

  -- Wait for an import or a merge that is running, and keep new ones out.
  if p_list_id is not null then
    select btrim(l.name) into v_list_name from public.lists l
    where l.id = p_list_id and l.owner_id = v_uid
    for update;
    if not found then
      raise exception 'List not found' using errcode = 'P0002';
    end if;
  else
    v_list_name := 'Leads from ' || v_username;
    perform 1 from public.lists l
    where l.owner_id = v_uid
      and l.id in (select d.list_id from public.leads d where d.id = any (p_lead_ids) and d.owner_id = v_uid)
    order by l.id
    for update;
  end if;

  with mine as (
    select d.id from public.leads d
    where d.owner_id = v_uid
      and (d.list_id = p_list_id or d.id = any (p_lead_ids))
      and d.status <> 'sold'
      and d.pending_transfer_id is null
    order by d.id
    for update
  )
  select array_agg(m.id) into v_ids from mine m;
  if v_ids is null then
    raise exception 'None of these leads can be sent' using errcode = '55000';
  end if;

  select jsonb_object_agg(c.status, c.n) into v_counts
  from (select d.status, count(*) as n from public.leads d where d.id = any (v_ids) group by d.status) c;

  insert into public.transfers (from_user, to_user, note, list_name, source_list_id, lead_count, status_counts)
  values (v_uid, p_to_user, v_note, v_list_name, p_list_id, cardinality(v_ids), v_counts)
  returning id into v_transfer;

  update public.leads d set pending_transfer_id = v_transfer where d.id = any (v_ids);

  -- M7: notify the receiver here (`transfer_received`).

  return jsonb_build_object('transfer_id', v_transfer, 'lead_count', cardinality(v_ids));
end;
$$;

comment on function public.send_leads(uuid, uuid[], uuid, text) is 'Sends own leads, or a whole list, to another active user. The leads stay with the sender, locked, until the transfer is answered or cancelled.';

-- ---------------------------------------------------------------------------
-- release_transfer(transfer, status): ends a transfer without moving its leads.
-- Internal. The function that calls it has checked who may do this, and has
-- locked the transfer while it was pending.
-- ---------------------------------------------------------------------------
create function public.release_transfer(p_transfer_id uuid, p_status public.transfer_status)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
begin
  if p_status is null or p_status not in ('declined', 'cancelled') then
    raise exception 'A transfer is released as declined or cancelled' using errcode = '22023';
  end if;

  perform 1 from public.leads d where d.pending_transfer_id = p_transfer_id order by d.id for update;
  update public.leads d set pending_transfer_id = null where d.pending_transfer_id = p_transfer_id;
  update public.transfers t set status = p_status, responded_at = now() where t.id = p_transfer_id;
end;
$$;

comment on function public.release_transfer(uuid, public.transfer_status) is 'Internal: unlocks the leads of a pending transfer and closes it as declined or cancelled.';

-- ---------------------------------------------------------------------------
-- cancel_transfer(transfer): the sender, while it is pending.
-- ---------------------------------------------------------------------------
create function public.cancel_transfer(p_transfer_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_status public.transfer_status;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.is_active
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select t.status into v_status from public.transfers t
  where t.id = p_transfer_id and t.from_user = v_uid
  for update;
  if not found then
    raise exception 'Transfer not found' using errcode = 'P0002';
  end if;
  if v_status = 'cancelled' then
    raise exception 'transfer_cancelled' using errcode = '55000';
  end if;
  if v_status <> 'pending' then
    raise exception 'transfer_answered' using errcode = '55000';
  end if;

  perform public.release_transfer(p_transfer_id, 'cancelled');
end;
$$;

comment on function public.cancel_transfer(uuid) is 'The sender takes back a pending transfer; its leads are unlocked.';

-- ---------------------------------------------------------------------------
-- deactivate_user, as in 20261213140000_deactivate_user.sql, with the user's
-- pending transfers cancelled first. Same signature and grants.
-- ---------------------------------------------------------------------------
create or replace function public.deactivate_user(p_user uuid, p_leads_action text)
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
  v_transfers uuid[];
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

  -- Cancel the user's pending transfers, both ways, before their leads move or
  -- go. No new one can start: send_leads waits for the profile locked above.
  with waiting as (
    select t.id from public.transfers t
    where t.status = 'pending' and (t.from_user = p_user or t.to_user = p_user)
    order by t.id
    for update
  )
  select array_agg(w.id) into v_transfers from waiting w;
  perform public.release_transfer(t.id, 'cancelled') from unnest(v_transfers) as t (id);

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

comment on function public.deactivate_user(uuid, text) is 'Deactivates a caller, cancels their pending transfers, and moves their lists, leads and imports to the admin or deletes them. Calls, sales and commission stay theirs. Admin only.';

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke execute on function public.send_preview(uuid[], uuid) from public, anon;
revoke execute on function public.send_leads(uuid, uuid[], uuid, text) from public, anon;
revoke execute on function public.cancel_transfer(uuid) from public, anon;
revoke execute on function public.deactivate_user(uuid, text) from public, anon;
-- Internal: the functions above run it as their owner.
revoke execute on function public.release_transfer(uuid, public.transfer_status) from public, anon, authenticated, service_role;

grant execute on function public.send_preview(uuid[], uuid) to authenticated;
grant execute on function public.send_leads(uuid, uuid[], uuid, text) to authenticated;
grant execute on function public.cancel_transfer(uuid) to authenticated;
grant execute on function public.deactivate_user(uuid, text) to authenticated;

-- PostgREST has to learn the new foreign keys before the app can embed them.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- History row, so the migration shows up in `supabase migration list`.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('20261214100000', 'transfers')
on conflict do nothing;
