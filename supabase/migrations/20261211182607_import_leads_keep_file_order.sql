-- M2 task 3 follow-up: import_leads keeps the file's row order.
-- All leads of one import used to share created_at (now() is the transaction
-- start), so lists ordered by (created_at, id) showed them in uuid order.
-- Same signature and grants; only the leads insert changes.

create or replace function public.import_leads(
  p_target jsonb,
  p_file_name text,
  p_rows jsonb,
  p_skipped jsonb,
  p_total int
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_file text := left(btrim(coalesce(p_file_name, '')), 255);
  v_name text;
  v_list uuid;
  v_rows int;
  v_skipped int;
  v_imported int;
  v_import uuid;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.is_active
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  if jsonb_typeof(p_rows) is distinct from 'array'
     or jsonb_typeof(p_skipped) is distinct from 'array' then
    raise exception 'Rows must be arrays' using errcode = '22023';
  end if;
  v_rows := jsonb_array_length(p_rows);
  v_skipped := jsonb_array_length(p_skipped);
  if p_total is null or p_total < 1 or p_total > 2000 or v_rows + v_skipped <> p_total then
    raise exception 'Row counts don''t add up (at most 2000 rows)' using errcode = '22023';
  end if;
  if v_file = '' then
    raise exception 'File name is required' using errcode = '22023';
  end if;
  if exists (
    select 1 from jsonb_array_elements(p_skipped) s
    where jsonb_typeof(s) <> 'object'
       or coalesce(s ->> 'reason', '') not in ('duplicate', 'no_phone', 'no_name', 'closed', 'unticked')
  ) then
    raise exception 'Invalid skipped row' using errcode = '22023';
  end if;

  case p_target ->> 'mode'
    when 'new' then
      v_name := btrim(coalesce(p_target ->> 'name', ''));
      if char_length(v_name) not between 1 and 100 then
        raise exception 'List name must be 1-100 characters' using errcode = '22023';
      end if;
      insert into public.lists (owner_id, name, source)
      values (v_uid, v_name, 'import')
      returning id into v_list;
    when 'existing' then
      begin
        v_list := (p_target ->> 'list_id')::uuid;
      exception when invalid_text_representation then
        v_list := null;
      end;
      -- Lock the list so it can't be deleted or merged mid-import.
      perform 1 from public.lists l
      where l.id = v_list and l.owner_id = v_uid
      for update;
      if not found then
        raise exception 'List not found' using errcode = '42501';
      end if;
      if exists (
        select 1 from public.leads ld
        where ld.list_id = v_list and ld.pending_transfer_id is not null
      ) then
        raise exception 'The list has leads in a pending transfer' using errcode = '55000';
      end if;
    else
      raise exception 'Unknown import target' using errcode = '22023';
  end case;

  -- created_at = now() + n microseconds keeps the file's row order (lists
  -- show leads by created_at, id), instead of one shared timestamp.
  insert into public.leads (
    list_id, owner_id, company, phone, phone_normalized, website_url, website_domain,
    website_kind, booking_url, type, city, country, google_url, place_id, owner_name,
    email, facebook_url, instagram_url, working_hours, google_rating, google_reviews,
    created_at
  )
  select
    v_list, v_uid, r.company, r.phone, r.phone_normalized, r.website_url, r.website_domain,
    coalesce(r.website_kind, 'none'), r.booking_url, r.type, r.city, r.country, r.google_url,
    r.place_id, r.owner_name, r.email, r.facebook_url, r.instagram_url, r.working_hours,
    r.google_rating, r.google_reviews,
    now() + (r.ord - 1) * interval '1 microsecond'
  from rows from (
    jsonb_to_recordset(p_rows) as (
      company text,
      phone text,
      phone_normalized text,
      website_url text,
      website_domain text,
      website_kind public.website_kind,
      booking_url text,
      type text,
      city text,
      country text,
      google_url text,
      place_id text,
      owner_name text,
      email text,
      facebook_url text,
      instagram_url text,
      working_hours jsonb,
      google_rating numeric,
      google_reviews int
    )
  ) with ordinality as r (
    company, phone, phone_normalized, website_url, website_domain, website_kind,
    booking_url, type, city, country, google_url, place_id, owner_name, email,
    facebook_url, instagram_url, working_hours, google_rating, google_reviews, ord
  );
  get diagnostics v_imported = row_count;

  insert into public.imports (
    owner_id, list_id, file_name, total_rows, imported_count,
    duplicate_count, invalid_count, skipped_rows
  )
  select
    v_uid, v_list, v_file, p_total, v_imported,
    count(*) filter (where s ->> 'reason' = 'duplicate'),
    count(*) filter (where s ->> 'reason' in ('no_phone', 'no_name', 'closed')),
    p_skipped
  from jsonb_array_elements(p_skipped) s
  returning id into v_import;

  return jsonb_build_object('list_id', v_list, 'import_id', v_import);
end;
$$;
