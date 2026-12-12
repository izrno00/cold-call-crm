-- M3 task 3: the call log. `status_changes` (DB.md §2.6), `set_lead_status`
-- and `undo_status_change` (DB.md §6).
--
-- Picking a status is logging the call (PRD §4.2), so the status columns of
-- `leads` change only through set_lead_status. Both functions are SECURITY
-- DEFINER and check auth.uid(), the role and the lead's state themselves.
--
-- Errors (the Server Action maps them to plain messages):
--   42501  not allowed (role, ownership, or an admin-only / mark_sold status)
--   P0002  the lead (or the change) doesn't exist, or isn't visible to the caller
--   55000  the lead is sold or in a pending transfer
--   22023  a required detail is missing or invalid
--   undo_* (55000 / P0002)  see undo_status_change

-- ---------------------------------------------------------------------------
-- status_changes
-- Rows survive the deletion of the lead or its list (lead_id is set to null,
-- `company` is a snapshot), and a transfer.
-- ---------------------------------------------------------------------------
create table public.status_changes (
  id bigint generated always as identity primary key,
  lead_id uuid references public.leads (id) on delete set null,
  company text not null,
  actor_id uuid not null references public.profiles (id) on delete cascade,
  from_status public.lead_status not null,
  to_status public.lead_status not null,
  is_dial boolean not null,
  lost_reason public.lost_reason,
  -- The lead's status, follow-up and counter fields before the change, for undo.
  previous jsonb not null,
  created_at timestamptz not null default now()
);

comment on table public.status_changes is 'The call log: every status change. Dials are the rows with is_dial. Written only by set_lead_status.';

create index status_changes_actor_dial_idx on public.status_changes (actor_id, created_at desc) where is_dial;
create index status_changes_lead_idx on public.status_changes (lead_id, created_at desc);
create index status_changes_dial_idx on public.status_changes (created_at) where is_dial;

alter table public.status_changes enable row level security;

-- Select only. Inserts and deletes happen inside the two functions below.
revoke all on table public.status_changes from anon, authenticated;
grant select on table public.status_changes to authenticated;
revoke all on sequence public.status_changes_id_seq from anon, authenticated;

create policy "status_changes: actor or admin can read"
  on public.status_changes for select
  to authenticated
  using (actor_id = (select auth.uid()) or (select public.is_admin()));

-- ---------------------------------------------------------------------------
-- set_lead_status(lead, status, details) → { change_id, lead }
--
-- p_details keys (all optional here, the status decides what is required):
--   call_later       callback_at (future timestamptz)
--   demo_awaiting    demo_channel, demo_contact
--   pending_payment  demo_channel, demo_contact, agreed_price (> 0)
--   demo_sent        demo_link (http/https), demo_note
--   lost             lost_reason
--   any status       notes (replaces the note), and email / facebook_url /
--                    instagram_url, which are written only if the lead's
--                    field is empty
-- Demo contact, link and price are kept from before when not sent.
-- ---------------------------------------------------------------------------
create function public.set_lead_status(
  p_lead_id uuid,
  p_status public.lead_status,
  p_details jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role public.user_role;
  v_details jsonb := coalesce(p_details, '{}'::jsonb);
  v_now timestamptz := now();
  v_lead public.leads;
  v_new public.leads;
  v_tz text;
  v_is_owner boolean;
  v_is_dial boolean;
  v_previous jsonb;
  v_callback timestamptz;
  v_channel public.demo_channel;
  v_contact text;
  v_link text;
  v_note text;
  v_price numeric;
  v_reason public.lost_reason;
  v_follow_up timestamptz;
  v_notes_set boolean;
  v_notes text;
  v_email text;
  v_facebook text;
  v_instagram text;
  v_change_id bigint;
begin
  select p.role into v_role
  from public.profiles p
  where p.id = v_uid and p.is_active;
  if v_uid is null or v_role is null then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_lead_id is null or p_status is null or jsonb_typeof(v_details) <> 'object' then
    raise exception 'Invalid arguments' using errcode = '22023';
  end if;

  -- One change at a time per lead.
  select * into v_lead from public.leads where id = p_lead_id for update;
  if not found then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;
  v_is_owner := v_lead.owner_id = v_uid;
  -- A lead that isn't yours reads as missing, unless you are the admin.
  if not v_is_owner and v_role <> 'admin' then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;

  if p_status = 'sold' then
    raise exception 'Sold is set with mark_sold' using errcode = '42501';
  end if;
  if p_status = 'demo_sent' and v_role <> 'admin' then
    raise exception 'Only the admin can set Demo sent' using errcode = '42501';
  end if;
  -- The admin can touch someone else's lead only to set Demo sent (M5).
  if not v_is_owner and p_status <> 'demo_sent' then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_lead.status = 'sold' then
    raise exception 'This lead is sold and can''t be changed' using errcode = '55000';
  end if;
  if v_lead.pending_transfer_id is not null then
    raise exception 'This lead is in a pending transfer' using errcode = '55000';
  end if;

  select p.timezone into v_tz from public.profiles p where p.id = v_lead.owner_id;
  v_tz := coalesce(v_tz, 'Europe/Zagreb');

  v_previous := jsonb_build_object(
    'status', v_lead.status,
    'status_changed_at', v_lead.status_changed_at,
    'callback_at', v_lead.callback_at,
    'demo_channel', v_lead.demo_channel,
    'demo_contact', v_lead.demo_contact,
    'demo_link', v_lead.demo_link,
    'demo_note', v_lead.demo_note,
    'demo_sent_at', v_lead.demo_sent_at,
    'agreed_price', v_lead.agreed_price,
    'lost_reason', v_lead.lost_reason,
    'follow_up_at', v_lead.follow_up_at,
    'call_count', v_lead.call_count,
    'last_call_at', v_lead.last_call_at,
    'last_call_status', v_lead.last_call_status
  );

  -- Start from what the lead has; the callback and the lost reason are only
  -- kept by the status they belong to.
  v_channel := v_lead.demo_channel;
  v_contact := v_lead.demo_contact;
  v_link := v_lead.demo_link;
  v_note := v_lead.demo_note;
  v_price := v_lead.agreed_price;

  if p_status = 'call_later' then
    begin
      v_callback := nullif(v_details ->> 'callback_at', '')::timestamptz;
    exception when others then
      raise exception 'Enter a valid callback time' using errcode = '22023';
    end;
    if v_callback is null or v_callback <= v_now then
      raise exception 'Pick a callback time in the future' using errcode = '22023';
    end if;

  elsif p_status in ('demo_awaiting', 'pending_payment') then
    if nullif(v_details ->> 'demo_channel', '') is not null then
      begin
        v_channel := (v_details ->> 'demo_channel')::public.demo_channel;
      exception when others then
        raise exception 'Choose a valid channel' using errcode = '22023';
      end;
    end if;
    if nullif(btrim(coalesce(v_details ->> 'demo_contact', '')), '') is not null then
      v_contact := btrim(v_details ->> 'demo_contact');
    end if;
    if v_channel is null or v_contact is null then
      raise exception 'Enter the demo channel and contact' using errcode = '22023';
    end if;
    if char_length(v_contact) > 500 then
      raise exception 'The contact is too long' using errcode = '22023';
    end if;

    if p_status = 'pending_payment' then
      if nullif(btrim(coalesce(v_details ->> 'agreed_price', '')), '') is not null then
        begin
          v_price := round((v_details ->> 'agreed_price')::numeric, 2);
        exception when others then
          raise exception 'Enter a valid price' using errcode = '22023';
        end;
      end if;
      -- NaN and Infinity compare as larger than the limit.
      if v_price is null or v_price <= 0 or v_price >= 10000000000 then
        raise exception 'Enter a price greater than 0' using errcode = '22023';
      end if;
    end if;

  elsif p_status = 'demo_sent' then
    v_link := coalesce(nullif(btrim(coalesce(v_details ->> 'demo_link', '')), ''), v_lead.demo_link);
    if v_link is null or v_link !~* '^https?://[^[:space:]]+$' or char_length(v_link) > 2000 then
      raise exception 'Enter a valid demo link' using errcode = '22023';
    end if;
    v_note := nullif(btrim(coalesce(v_details ->> 'demo_note', '')), '');
    if char_length(v_note) > 2000 then
      raise exception 'The note is too long' using errcode = '22023';
    end if;

  elsif p_status = 'lost' then
    if nullif(v_details ->> 'lost_reason', '') is not null then
      begin
        v_reason := (v_details ->> 'lost_reason')::public.lost_reason;
      exception when others then
        raise exception 'Choose a valid reason' using errcode = '22023';
      end;
    end if;
  end if;

  -- The note typed in the pop-up replaces the lead's note.
  v_notes_set := jsonb_typeof(v_details -> 'notes') = 'string';
  if v_notes_set then
    v_notes := nullif(btrim(v_details ->> 'notes'), '');
    if char_length(v_notes) > 5000 then
      raise exception 'A note can have at most 5000 characters' using errcode = '22023';
    end if;
  end if;

  -- A contact detail typed in the pop-up is kept only if the field was empty.
  v_email := v_lead.email;
  if nullif(btrim(coalesce(v_email, '')), '') is null then
    v_email := nullif(btrim(coalesce(v_details ->> 'email', '')), '');
  end if;
  v_facebook := v_lead.facebook_url;
  if nullif(btrim(coalesce(v_facebook, '')), '') is null then
    v_facebook := nullif(btrim(coalesce(v_details ->> 'facebook_url', '')), '');
  end if;
  v_instagram := v_lead.instagram_url;
  if nullif(btrim(coalesce(v_instagram, '')), '') is null then
    v_instagram := nullif(btrim(coalesce(v_details ->> 'instagram_url', '')), '');
  end if;
  if char_length(v_email) > 500 or char_length(v_facebook) > 2000 or char_length(v_instagram) > 2000 then
    raise exception 'A contact detail is too long' using errcode = '22023';
  end if;

  -- Follow-up (PRD §4.4), stored as the start of the due day in the owner's
  -- timezone. Demo sent: due on the 2nd day after. No answer on an open
  -- follow-up: tomorrow, unless it is already later. Anything else clears it.
  if p_status = 'demo_sent' then
    v_follow_up := ((v_now at time zone v_tz)::date + 2)::timestamp at time zone v_tz;
  elsif p_status = 'no_answer' and v_lead.follow_up_at is not null then
    v_follow_up := greatest(
      v_lead.follow_up_at,
      ((v_now at time zone v_tz)::date + 1)::timestamp at time zone v_tz
    );
  end if;

  -- A dial is a caller's pick on their own lead; Demo sent never is one.
  v_is_dial := v_is_owner and p_status not in ('demo_sent', 'sold');

  update public.leads l set
    status = p_status,
    status_changed_at = v_now,
    callback_at = v_callback,
    demo_channel = v_channel,
    demo_contact = v_contact,
    demo_link = v_link,
    demo_note = v_note,
    demo_sent_at = case when p_status = 'demo_sent' then v_now else l.demo_sent_at end,
    agreed_price = v_price,
    lost_reason = v_reason,
    follow_up_at = v_follow_up,
    call_count = case when v_is_dial then l.call_count + 1 else l.call_count end,
    last_call_at = case when v_is_dial then v_now else l.last_call_at end,
    last_call_status = case when v_is_dial then p_status else l.last_call_status end,
    notes = case when v_notes_set then v_notes else l.notes end,
    email = v_email,
    facebook_url = v_facebook,
    instagram_url = v_instagram
  where l.id = p_lead_id
  returning l.* into v_new;

  insert into public.status_changes
    (lead_id, company, actor_id, from_status, to_status, is_dial, lost_reason, previous)
  values
    (p_lead_id, v_lead.company, v_uid, v_lead.status, p_status, v_is_dial, v_reason, v_previous)
  returning id into v_change_id;

  return jsonb_build_object(
    'change_id', v_change_id,
    'lead', jsonb_build_object(
      'status', v_new.status,
      'status_changed_at', v_new.status_changed_at,
      'callback_at', v_new.callback_at,
      'demo_channel', v_new.demo_channel,
      'demo_contact', v_new.demo_contact,
      'demo_link', v_new.demo_link,
      'demo_note', v_new.demo_note,
      'demo_sent_at', v_new.demo_sent_at,
      'agreed_price', v_new.agreed_price,
      'lost_reason', v_new.lost_reason,
      'follow_up_at', v_new.follow_up_at,
      'call_count', v_new.call_count,
      'last_call_at', v_new.last_call_at,
      'last_call_status', v_new.last_call_status,
      'notes', v_new.notes,
      'email', v_new.email,
      'facebook_url', v_new.facebook_url,
      'instagram_url', v_new.instagram_url
    )
  );
end;
$$;

revoke execute on function public.set_lead_status(uuid, public.lead_status, jsonb) from public, anon;
grant execute on function public.set_lead_status(uuid, public.lead_status, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- undo_status_change(change) → the lead's fields, as in set_lead_status
--
-- Allowed for the actor's own change, if it is the latest one on that lead and
-- at most 15 seconds old (the toast shows 10) and the lead isn't locked.
-- Restores `previous` and deletes the log row, so the dial disappears. Notes
-- and contact details saved with the pick stay, so a misclick doesn't lose
-- typed text.
--
-- Refusals (the message is the code the app looks for):
--   undo_not_found   P0002  no such change of yours, or it was undone already
--   undo_lead_gone   55000  the lead was deleted
--   undo_too_late    55000  older than 15 seconds
--   undo_superseded  55000  a newer change exists on the lead
--   undo_locked      55000  the lead is in a pending transfer
-- ---------------------------------------------------------------------------
create function public.undo_status_change(p_change_id bigint)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_change public.status_changes;
  v_lead public.leads;
  v_prev public.leads;
  v_new public.leads;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.is_active
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_change_id is null then
    raise exception 'Invalid arguments' using errcode = '22023';
  end if;

  select * into v_change
  from public.status_changes
  where id = p_change_id and actor_id = v_uid;
  if not found then
    raise exception 'undo_not_found' using errcode = 'P0002';
  end if;
  if v_change.lead_id is null then
    raise exception 'undo_lead_gone' using errcode = '55000';
  end if;

  -- The lead lock is what set_lead_status takes too, so nothing changes the
  -- lead while this runs. A second Undo of the same change waits here, then
  -- finds the row gone.
  select * into v_lead from public.leads where id = v_change.lead_id for update;
  if not found then
    raise exception 'undo_lead_gone' using errcode = '55000';
  end if;
  perform 1 from public.status_changes where id = p_change_id for update;
  if not found then
    raise exception 'undo_not_found' using errcode = 'P0002';
  end if;

  if v_change.created_at <= now() - interval '15 seconds' then
    raise exception 'undo_too_late' using errcode = '55000';
  end if;
  if exists (
    select 1 from public.status_changes c
    where c.lead_id = v_lead.id and c.id > p_change_id
  ) then
    raise exception 'undo_superseded' using errcode = '55000';
  end if;
  if v_lead.pending_transfer_id is not null then
    raise exception 'undo_locked' using errcode = '55000';
  end if;

  select * into v_prev from jsonb_populate_record(null::public.leads, v_change.previous);

  update public.leads l set
    status = v_prev.status,
    status_changed_at = v_prev.status_changed_at,
    callback_at = v_prev.callback_at,
    demo_channel = v_prev.demo_channel,
    demo_contact = v_prev.demo_contact,
    demo_link = v_prev.demo_link,
    demo_note = v_prev.demo_note,
    demo_sent_at = v_prev.demo_sent_at,
    agreed_price = v_prev.agreed_price,
    lost_reason = v_prev.lost_reason,
    follow_up_at = v_prev.follow_up_at,
    call_count = v_prev.call_count,
    last_call_at = v_prev.last_call_at,
    last_call_status = v_prev.last_call_status
  where l.id = v_lead.id
  returning l.* into v_new;

  delete from public.status_changes where id = p_change_id;

  return jsonb_build_object(
    'status', v_new.status,
    'status_changed_at', v_new.status_changed_at,
    'callback_at', v_new.callback_at,
    'demo_channel', v_new.demo_channel,
    'demo_contact', v_new.demo_contact,
    'demo_link', v_new.demo_link,
    'demo_note', v_new.demo_note,
    'demo_sent_at', v_new.demo_sent_at,
    'agreed_price', v_new.agreed_price,
    'lost_reason', v_new.lost_reason,
    'follow_up_at', v_new.follow_up_at,
    'call_count', v_new.call_count,
    'last_call_at', v_new.last_call_at,
    'last_call_status', v_new.last_call_status,
    'notes', v_new.notes,
    'email', v_new.email,
    'facebook_url', v_new.facebook_url,
    'instagram_url', v_new.instagram_url
  );
end;
$$;

revoke execute on function public.undo_status_change(bigint) from public, anon;
grant execute on function public.undo_status_change(bigint) to authenticated;

-- History row, for the owner to run in the SQL editor after the statements above:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261212120000', 'status_changes')
--   on conflict do nothing;
