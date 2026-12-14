-- M6 test data: removes everything m6_seed.sql made, wherever it was sent since.
-- Run by the owner in the Supabase SQL editor.
--
-- It deletes, in this order:
--   * payments, commissions, sales and call log rows of companies starting with "M6T "
--   * every list named exactly "M6 test" or "M6 small", with all the leads in it.
--     Also one that Deactivate moved to the admin ("[username] – M6 test").
--   * every list made by accepting a transfer that holds only "M6T …" leads
--   * any other lead whose company starts with "M6T "; its list stays
--   * the import records of files named "m6t-….csv"; they outlive their list
--   * every transfer of those two lists, and EVERY transfer to or from the test
--     account below, whatever was in it. Leads that still wait in one are unlocked.
-- Nothing else is touched.

do $$
declare
  v_caller constant text := 'test.invite'; -- the test account of m6_seed.sql
begin
  delete from public.commission_payments
    where commission_id in (select c.id from public.commissions c where c.company like 'M6T %');
  delete from public.commissions where company like 'M6T %';
  delete from public.sales where company like 'M6T %';
  delete from public.status_changes where company like 'M6T %';
  delete from public.lists l
    where l.name in ('M6 test', 'M6 small') or l.name like '% – M6 test' or l.name like '% – M6 small'
      or (l.source = 'transfer'
        and exists (select 1 from public.leads d where d.list_id = l.id)
        and not exists (select 1 from public.leads d where d.list_id = l.id and d.company not like 'M6T %'));
  delete from public.leads where company like 'M6T %';
  delete from public.imports where file_name like 'm6t-%';
  delete from public.transfers t
    where t.list_name in ('M6 test', 'M6 small')
      or exists (select 1 from public.profiles p where p.username::text = v_caller and p.id in (t.from_user, t.to_user));
end $$;

-- All eight should be 0. `locked_leads` counts every lead that waits in a transfer.
select
  (select count(*) from public.sales where company like 'M6T %') as sales_left,
  (select count(*) from public.commissions where company like 'M6T %') as commissions_left,
  (select count(*) from public.status_changes where company like 'M6T %') as calls_left,
  (select count(*) from public.lists where name in ('M6 test', 'M6 small') or name like '% – M6 test' or name like '% – M6 small') as lists_left,
  (select count(*) from public.leads where company like 'M6T %') as leads_left,
  (select count(*) from public.imports where file_name like 'm6t-%') as imports_left,
  (select count(*) from public.transfers t where t.list_name in ('M6 test', 'M6 small')) as transfers_left,
  (select count(*) from public.leads where pending_transfer_id is not null) as locked_leads;
