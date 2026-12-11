-- M2 task 3: imports (skipped rows kept for later), find_duplicates, import_leads.
-- See docs/DB.md §2.4, §4, §6.

-- ---------------------------------------------------------------------------
-- imports (DB.md §2.4): one row per CSV import.
-- skipped_rows: [{ row, reason, match?, data }]
--   reason: duplicate | no_phone | no_name | closed | unticked
--   match:  { list, username } (a lead already in the team's lists)
--           or { row } (an earlier row of the same file)
--   data:   the row's template columns, as read from the file
-- ---------------------------------------------------------------------------
create table public.imports (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references public.profiles (id) on delete cascade,
  list_id uuid references public.lists (id) on delete set null,
  file_name text not null,
  total_rows int not null,
  imported_count int not null default 0,
  duplicate_count int not null default 0,
  invalid_count int not null default 0,
  skipped_rows jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  constraint imports_file_name_length check (char_length(file_name) between 1 and 255),
  constraint imports_counts_valid check (
    total_rows between 0 and 2000
    and imported_count >= 0
    and duplicate_count >= 0
    and invalid_count >= 0
    and imported_count + duplicate_count + invalid_count <= total_rows
  ),
  constraint imports_skipped_is_array check (jsonb_typeof(skipped_rows) = 'array')
);

comment on table public.imports is 'One row per CSV import, with the skipped rows so they can be viewed later (PRD §7.2). Written only by import_leads.';

create index imports_list_created_idx on public.imports (list_id, created_at desc);
create index imports_owner_idx on public.imports (owner_id);

alter table public.imports enable row level security;

revoke all on table public.imports from anon, authenticated;
grant select, delete on table public.imports to authenticated;

create policy "imports: owner can read"
  on public.imports for select
  to authenticated
  using (owner_id = (select auth.uid()));

create policy "imports: owner can delete"
  on public.imports for delete
  to authenticated
  using (owner_id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- find_duplicates: team-wide duplicate check for the import preview.
-- Returns only where a key already exists (list name + owner's username),
-- never lead data. One row per (kind, key): the caller's own match first,
-- then the newest.
-- ---------------------------------------------------------------------------
create function public.find_duplicates(p_place_ids text[], p_phones text[])
returns table (key text, kind text, list_name text, owner_username text)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := (select auth.uid());
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.is_active
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if coalesce(cardinality(p_place_ids), 0) > 2000
     or coalesce(cardinality(p_phones), 0) > 2000 then
    raise exception 'At most 2000 keys of each kind' using errcode = '22023';
  end if;

  return query
  select distinct on (m.kind, m.key)
    m.key, m.kind, m.list_name, m.owner_username
  from (
    select ld.place_id as key, 'place_id'::text as kind, ls.name as list_name,
           pr.username::text as owner_username,
           ld.owner_id = v_uid as mine, ld.created_at
    from public.leads ld
    join public.lists ls on ls.id = ld.list_id
    join public.profiles pr on pr.id = ld.owner_id
    where ld.place_id = any (coalesce(p_place_ids, '{}'))
    union all
    select ld.phone_normalized, 'phone', ls.name, pr.username::text,
           ld.owner_id = v_uid, ld.created_at
    from public.leads ld
    join public.lists ls on ls.id = ld.list_id
    join public.profiles pr on pr.id = ld.owner_id
    where ld.phone_normalized = any (coalesce(p_phones, '{}'))
  ) m
  order by m.kind, m.key, m.mine desc, m.created_at desc;
end;
$$;

revoke execute on function public.find_duplicates(text[], text[]) from public, anon;
grant execute on function public.find_duplicates(text[], text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- import_leads: creates the list (or uses an existing one), the leads
-- (status new) and the imports row in one transaction.
--   p_target  { "mode": "new", "name": "…" } | { "mode": "existing", "list_id": "…" }
--   p_rows    lead drafts (template fields only, as in `leads`)
--   p_skipped skipped rows (see the imports comment above)
--   p_total   rows in the file = p_rows + p_skipped
-- Returns { list_id, import_id }.
-- ---------------------------------------------------------------------------
create function public.import_leads(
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

  insert into public.leads (
    list_id, owner_id, company, phone, phone_normalized, website_url, website_domain,
    website_kind, booking_url, type, city, country, google_url, place_id, owner_name,
    email, facebook_url, instagram_url, working_hours, google_rating, google_reviews
  )
  select
    v_list, v_uid, r.company, r.phone, r.phone_normalized, r.website_url, r.website_domain,
    coalesce(r.website_kind, 'none'), r.booking_url, r.type, r.city, r.country, r.google_url,
    r.place_id, r.owner_name, r.email, r.facebook_url, r.instagram_url, r.working_hours,
    r.google_rating, r.google_reviews
  from jsonb_to_recordset(p_rows) as r (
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

revoke execute on function public.import_leads(jsonb, text, jsonb, jsonb, int) from public, anon;
grant execute on function public.import_leads(jsonb, text, jsonb, jsonb, int) to authenticated;
