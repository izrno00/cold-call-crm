-- M3 task 2: delete_leads (DB.md §6) and a length limit on leads.notes (§2.5).
--
-- delete_leads is SECURITY INVOKER on purpose: the existing delete policy
-- ("leads: owner can delete unlocked": owner, no pending transfer) decides
-- which rows go, so the admin can't delete a caller's lead and a locked lead
-- is skipped. It's an RPC because up to 2,000 ids don't fit in a request URL,
-- and because the delete should be one transaction.
--
-- It returns the ids it deleted (not just a count), so the app can drop
-- exactly those rows from the screen when some of the ids were skipped.

alter table public.leads
  add constraint leads_notes_length check (notes is null or char_length(notes) <= 5000);

create function public.delete_leads(p_ids uuid[])
returns uuid[]
language plpgsql
volatile
security invoker
set search_path = ''
as $$
declare
  v_deleted uuid[];
begin
  if p_ids is null or cardinality(p_ids) not between 1 and 2000 then
    raise exception 'Select between 1 and 2000 leads' using errcode = '22023';
  end if;

  with gone as (
    delete from public.leads
    where id = any (p_ids)
    returning id
  )
  select coalesce(array_agg(id), '{}') into v_deleted from gone;

  return v_deleted;
end;
$$;

revoke execute on function public.delete_leads(uuid[]) from public, anon;
grant execute on function public.delete_leads(uuid[]) to authenticated;

-- History row, for the owner to run in the SQL editor after the statements above:
--   insert into supabase_migrations.schema_migrations (version, name)
--   values ('20261212100000', 'delete_leads')
--   on conflict do nothing;
