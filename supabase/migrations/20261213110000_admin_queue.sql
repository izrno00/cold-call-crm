-- M5 task 3: the admin queue. `set_lead_status` (DB.md §6) is replaced, with the
-- same signature and grants.
--
-- What changes is the admin's pick on someone else's lead:
--   * Lost is allowed too, not only Demo sent. Neither is a dial.
--   * Only while the lead is in Demo awaiting, Demo sent or Pending payment, or
--     has an open follow-up. Otherwise 55000, "The caller has changed this lead",
--     so a queue that is out of date can't change it.
--   * `notes` and the contact details in p_details are ignored.
-- Everything else is as in 20261212120000_status_changes.sql, where p_details and
-- the error codes are described. undo_status_change needs no change: it already
-- works for the admin's own latest change on any lead.

create or replace function public.set_lead_status(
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
  -- On someone else's lead the admin sets only Demo sent and Lost (PRD §9.4).
  if not v_is_owner and p_status not in ('demo_sent', 'lost') then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if v_lead.status = 'sold' then
    raise exception 'This lead is sold and can''t be changed' using errcode = '55000';
  end if;
  if v_lead.pending_transfer_id is not null then
    raise exception 'This lead is in a pending transfer' using errcode = '55000';
  end if;
  -- …and only while it waits for the admin or has an open follow-up, as in
  -- mark_sold. The caller may have moved it since the admin's page loaded.
  if not v_is_owner
    and v_lead.status not in ('demo_awaiting', 'demo_sent', 'pending_payment')
    and v_lead.follow_up_at is null then
    raise exception 'The caller has changed this lead' using errcode = '55000';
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

  -- The note and the contact details are the caller's: on their lead the admin
  -- can't change them, so these keys are ignored.
  if not v_is_owner then
    v_details := v_details - array['notes', 'email', 'facebook_url', 'instagram_url'];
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

  -- A dial is the owner's pick on their own lead; Demo sent never is one, and
  -- neither is the admin's Lost on a caller's lead.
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
-- History row, so the migration shows up in `supabase migration list`.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('20261213110000', 'admin_queue')
on conflict do nothing;
