-- M2 task 4: merge_lists (DB.md §6).
-- Merges 2+ of the caller's lists into a new list (source = 'merge'): moves
-- the leads and the imports (skipped rows), then deletes the source lists.
-- The merged list has no sent_by / note (owner decision 8).

create function public.merge_lists(p_list_ids uuid[], p_name text)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_name text := btrim(coalesce(p_name, ''));
  v_ids uuid[];
  v_locked int;
  v_list uuid;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.is_active
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;

  select coalesce(array_agg(distinct id), '{}') into v_ids
  from unnest(p_list_ids) as id
  where id is not null;
  if cardinality(v_ids) < 2 then
    raise exception 'Select at least 2 lists' using errcode = '22023';
  end if;
  if cardinality(v_ids) > 100 then
    raise exception 'At most 100 lists can be merged at once' using errcode = '22023';
  end if;
  if char_length(v_name) not between 1 and 100 then
    raise exception 'List name must be 1-100 characters' using errcode = '22023';
  end if;

  -- Lock the source lists (in id order, so concurrent merges can't deadlock),
  -- so an import or another merge can't change them meanwhile.
  perform 1 from public.lists l
  where l.id = any (v_ids) and l.owner_id = v_uid
  order by l.id
  for update;
  get diagnostics v_locked = row_count;
  if v_locked <> cardinality(v_ids) then
    raise exception 'List not found' using errcode = '42501';
  end if;

  if exists (
    select 1 from public.leads ld
    where ld.list_id = any (v_ids) and ld.pending_transfer_id is not null
  ) then
    raise exception 'A list has leads in a pending transfer' using errcode = '55000';
  end if;

  insert into public.lists (owner_id, name, source)
  values (v_uid, v_name, 'merge')
  returning id into v_list;

  update public.leads set list_id = v_list where list_id = any (v_ids);
  update public.imports set list_id = v_list where list_id = any (v_ids);
  delete from public.lists where id = any (v_ids);

  return v_list;
end;
$$;

revoke execute on function public.merge_lists(uuid[], text) from public, anon;
grant execute on function public.merge_lists(uuid[], text) to authenticated;
