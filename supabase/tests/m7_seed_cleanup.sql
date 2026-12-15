-- M7 test data: removes everything m7_seed.sql made, and what was done with it
-- by hand since. Run by the owner in the Supabase SQL editor.
--
-- It deletes, in this order:
--   * payments, commissions, sales and call log rows of companies starting with "M7T "
--   * every list named exactly "M7 test", "M7 small" or "M7 deals", with all the
--     leads in it. Also one that Deactivate moved ("[username] – M7 test").
--   * every list made by accepting a transfer that holds only "M7T …" leads
--   * any other lead whose company starts with "M7T "; its list stays
--   * every transfer of those lists, and EVERY transfer to or from the test
--     account below, whatever was in it
--   * EVERY notification of the test account, and everyone's notifications that
--     are seeded, or name the test account or a test company (also "M4T …" to
--     "M6T …": the older test data makes notifications too, but its cleanup
--     doesn't know them)
-- Nothing else is touched.

do $$
declare
  v_caller constant text := 'test.invite'; -- the test account of m7_seed.sql
  v_caller_id uuid;
begin
  select p.id into v_caller_id from public.profiles p where p.username::text = v_caller;

  delete from public.commission_payments
    where commission_id in (select c.id from public.commissions c where c.company like 'M7T %');
  delete from public.commissions where company like 'M7T %';
  delete from public.sales where company like 'M7T %';
  delete from public.status_changes where company like 'M7T %';
  delete from public.lists l
    where l.name in ('M7 test', 'M7 small', 'M7 deals') or l.name ~ ' – M7 (test|small|deals)$'
      or (l.source = 'transfer'
        and exists (select 1 from public.leads d where d.list_id = l.id)
        and not exists (select 1 from public.leads d where d.list_id = l.id and d.company not like 'M7T %'));
  delete from public.leads where company like 'M7T %';
  delete from public.transfers t
    where t.list_name in ('M7 test', 'M7 small', 'M7 deals') or v_caller_id in (t.from_user, t.to_user);
  delete from public.notifications n
    where n.user_id = v_caller_id or n.data ? 'm7t' or n.data->>'username' = v_caller or n.data->>'company' ~ '^M[4-7]T ';
end $$;

-- All six should be 0.
select
  (select count(*) from public.sales where company like 'M7T %') as sales_left,
  (select count(*) from public.status_changes where company like 'M7T %') as calls_left,
  (select count(*) from public.lists where name in ('M7 test', 'M7 small', 'M7 deals')) as lists_left,
  (select count(*) from public.leads where company like 'M7T %') as leads_left,
  (select count(*) from public.transfers where list_name in ('M7 test', 'M7 small', 'M7 deals')) as transfers_left,
  (select count(*) from public.notifications n where n.data ? 'm7t' or n.data->>'company' ~ '^M[4-7]T ') as notifications_left;
