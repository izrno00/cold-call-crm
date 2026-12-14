-- M5 test data: removes everything m5_seed.sql made, and every call, sale and
-- payment recorded on its leads since. Run by the owner in the Supabase SQL editor.
--
-- It deletes, in this order (a sale can't go before its commission):
--   * payments, commissions and sales of companies starting with "M5T "
--   * every call log row whose company starts with "M5T "
--   * every list named exactly "M5 test", with all the leads in it. Also one that
--     was moved to the admin ("[username] – M5 test", task 8).
--   * the import records of files named "m5t-….csv"; they outlive their list
-- Nothing else is touched.

begin;

delete from public.commission_payments
  where commission_id in (select c.id from public.commissions c where c.company like 'M5T %');
delete from public.commissions where company like 'M5T %';
delete from public.sales where company like 'M5T %';
delete from public.status_changes where company like 'M5T %';
delete from public.lists where name = 'M5 test' or name like '% – M5 test';
delete from public.imports where file_name like 'm5t-%';

commit;

-- All six should be 0.
select
  (select count(*) from public.sales where company like 'M5T %') as sales_left,
  (select count(*) from public.commissions where company like 'M5T %') as commissions_left,
  (select count(*) from public.status_changes where company like 'M5T %') as calls_left,
  (select count(*) from public.lists where name = 'M5 test' or name like '% – M5 test') as lists_left,
  (select count(*) from public.leads where company like 'M5T %') as leads_left,
  (select count(*) from public.imports where file_name like 'm5t-%') as imports_left;
