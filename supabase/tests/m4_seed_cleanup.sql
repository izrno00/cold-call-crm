-- M4 test data: removes everything m4_seed.sql made, and every call recorded on
-- its leads since. Run by the owner in the Supabase SQL editor.
--
-- It deletes:
--   * every call log row whose company starts with "M4T "
--   * every list named exactly "M4 test", with all the leads in it
-- Nothing else is touched. Deleting a lead keeps its calls (PRD §4.2), so the
-- log rows have to be removed by name.

begin;

delete from public.status_changes where company like 'M4T %';
delete from public.lists where name = 'M4 test';

commit;

-- All three should be 0.
select
  (select count(*) from public.status_changes where company like 'M4T %') as calls_left,
  (select count(*) from public.lists where name = 'M4 test') as lists_left,
  (select count(*) from public.leads where company like 'M4T %') as leads_left;
