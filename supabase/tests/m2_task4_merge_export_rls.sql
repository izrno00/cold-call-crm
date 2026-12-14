-- M2 task 4: RLS checks for `merge_lists` and the CSV export's reads.
-- Apply supabase/migrations/20261211190000_merge_lists.sql first.
-- Run in the Supabase SQL editor. Everything happens inside one transaction
-- that never commits (it ends with an error, which aborts it), so nothing is
-- saved. It creates three fake users (caller A, caller B, admin C),
-- impersonates them with `set local role authenticated` +
-- `request.jwt.claims`, and reports one PASS/FAIL line per check in the error
-- message at the end. Every line should be PASS.

begin;

create temp table results (test text, ok boolean, detail text);
grant all on results to public;

-- ---- setup, as postgres ---------------------------------------------------
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', 'rls-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'authenticated', 'authenticated', 'rls-b@test.invalid'),
  ('00000000-0000-0000-0000-0000000000c1', 'authenticated', 'authenticated', 'rls-c@test.invalid');
update public.profiles set username = 'rls_a' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set username = 'rls_b' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set username = 'rls_c', role = 'admin' where id = '00000000-0000-0000-0000-0000000000c1';

insert into public.lists (id, owner_id, name) values
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A one'),
  ('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000a1', 'A two'),
  ('00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000a1', 'A locked'),
  ('00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000b1', 'B salons');

-- What "in a pending transfer" refers to (a foreign key since M6).
insert into public.transfers (id, from_user, to_user, list_name, lead_count, status_counts) values
  ('00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'RLS transfer', 1, '{"new": 1}');

insert into public.leads (list_id, owner_id, company, status, demo_channel, demo_contact, pending_transfer_id) values
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A lead 1', 'new', null, null, null),
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A lead 2', 'demo_awaiting', 'email', 'a@test.invalid', null),
  ('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000a1', 'A lead 3', 'new', null, null, null),
  ('00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000a1', 'A locked lead', 'new', null, null, '00000000-0000-0000-0000-00000000fa01'),
  ('00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000b1', 'B lead', 'demo_awaiting', 'email', 'b@test.invalid', null);

insert into public.imports (id, owner_id, list_id, file_name, total_rows, imported_count, duplicate_count, skipped_rows) values
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000001001', 'one.csv', 3, 2, 1,
   '[{"row":4,"reason":"duplicate","match":{"row":2},"data":{"name":"Dup"}}]'),
  ('00000000-0000-0000-0000-00000000f002', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000001002', 'two.csv', 1, 1, 0, '[]');

-- ---- as caller A ------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

-- Export reads (the route uses the RLS client): foreign ids give nothing.
do $$ declare n int; begin
  select count(*) into n from public.lists
  where id in ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000001004');
  insert into results values ('Export: A sees only own list of [A one, B salons] (1 row)', n = 1, 'rows: ' || n);
  select count(*) into n from public.leads where list_id = '00000000-0000-0000-0000-000000001004';
  insert into results values ('Export: A reads no leads from B''s list', n = 0, 'rows: ' || n);
end $$;

-- Failures, each in its own subtransaction.
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('merge_lists with B''s list fails (42501)',
        array['00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000001004']::uuid[], 'x', '42501'),
      ('merge_lists with a missing list fails (42501)',
        array['00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000009999']::uuid[], 'x', '42501'),
      ('merge_lists with 1 list fails (22023)',
        array['00000000-0000-0000-0000-000000001001']::uuid[], 'x', '22023'),
      ('merge_lists with the same list twice fails (22023)',
        array['00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000001001']::uuid[], 'x', '22023'),
      ('merge_lists with no lists fails (22023)',
        array[]::uuid[], 'x', '22023'),
      ('merge_lists with a locked lead fails (55000)',
        array['00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000001003']::uuid[], 'x', '55000'),
      ('merge_lists with a blank name fails (22023)',
        array['00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000001002']::uuid[], '   ', '22023'),
      ('merge_lists with a 101-character name fails (22023)',
        array['00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000001002']::uuid[], repeat('n', 101), '22023')
    ) as v(test, ids, name, expected)
  loop
    begin
      perform public.merge_lists(t.ids, t.name);
      insert into results values (t.test, false, 'call succeeded');
    exception when others then
      insert into results values (t.test, sqlstate = t.expected, sqlstate || ': ' || sqlerrm);
    end;
  end loop;
end $$;

do $$ declare n int; begin
  select count(*) into n from public.lists;
  insert into results values ('Failed merges changed nothing (A still has 3 lists)', n = 3, 'rows: ' || n);
end $$;

-- Happy path.
do $$
declare
  v_list uuid;
  n int;
  l record;
begin
  v_list := public.merge_lists(
    array['00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000001002']::uuid[],
    '  Merged  '
  );

  select * into l from public.lists where id = v_list;
  insert into results values (
    'merge_lists creates A''s list (source merge, name trimmed, no sent_by/note)',
    l.owner_id = '00000000-0000-0000-0000-0000000000a1' and l.source = 'merge' and l.name = 'Merged'
      and l.sent_by is null and l.note is null and l.transfer_id is null,
    coalesce(l.source::text, 'null') || ' / ' || coalesce(l.name, 'null')
  );

  select count(*) into n from public.leads
  where list_id = v_list and owner_id = '00000000-0000-0000-0000-0000000000a1';
  insert into results values ('All 3 leads moved to the merged list, still A''s', n = 3, 'rows: ' || n);

  select count(*) into n from public.leads where list_id = v_list and status = 'demo_awaiting';
  insert into results values ('Lead statuses are kept', n = 1, 'rows: ' || n);

  select count(*) into n from public.imports where list_id = v_list;
  insert into results values ('Both imports follow the merged list', n = 2, 'rows: ' || n);

  select count(*) into n from public.imports
  where id = '00000000-0000-0000-0000-00000000f001' and jsonb_array_length(skipped_rows) = 1;
  insert into results values ('Skipped rows are kept', n = 1, 'rows: ' || n);

  select count(*) into n from public.lists
  where id in ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-000000001002');
  insert into results values ('Source lists are deleted', n = 0, 'rows: ' || n);

  select count(*) into n from public.lists where id = '00000000-0000-0000-0000-000000001003';
  insert into results values ('Unselected list is untouched', n = 1, 'rows: ' || n);
exception when others then
  insert into results values ('merge_lists happy path', false, sqlstate || ': ' || sqlerrm);
end $$;

-- ---- as admin C ---------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);

do $$ declare n int; begin
  -- The admin can read B's demo_awaiting lead, but the export only reads leads
  -- of lists it found, and lists are owner-only.
  select count(*) into n from public.lists where id = '00000000-0000-0000-0000-000000001004';
  insert into results values ('Export: admin does not see B''s list (route returns 404)', n = 0, 'rows: ' || n);
  begin
    perform public.merge_lists(
      array['00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-000000001004']::uuid[], 'x');
    insert into results values ('Admin cannot merge other users'' lists (42501)', false, 'call succeeded');
  exception when others then
    insert into results values ('Admin cannot merge other users'' lists (42501)', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
end $$;

-- ---- as anon ----------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$ begin
  begin
    perform public.merge_lists(
      array['00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-000000001004']::uuid[], 'x');
    insert into results values ('anon cannot call merge_lists', false, 'call succeeded');
  exception when others then
    insert into results values ('anon cannot call merge_lists', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
end $$;

-- ---- report -----------------------------------------------------------------
-- The SQL editor shows only the last statement, so the report is raised as an
-- error. That also aborts the transaction, so nothing is ever saved.
reset role;
do $$
declare r text;
begin
  select string_agg(case when ok then 'PASS  ' else 'FAIL  ' end || test || '  [' || detail || ']', E'\n')
    into r from results;
  raise exception E'RLS RESULTS (rolled back):\n%', r;
end $$;
