-- M2 task 3: RLS checks for `imports`, `find_duplicates` and `import_leads`.
-- Run in the Supabase SQL editor. Everything happens inside one transaction
-- that never commits (it ends with an error, which aborts it), so nothing is
-- saved. It creates two fake users (caller A, caller B), impersonates them
-- with `set local role authenticated` + `request.jwt.claims`, and reports one
-- PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.

begin;

create temp table results (test text, ok boolean, detail text);
grant all on results to public;

-- ---- setup, as postgres ---------------------------------------------------
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', 'rls-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'authenticated', 'authenticated', 'rls-b@test.invalid');
update public.profiles set username = 'rls_a' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set username = 'rls_b' where id = '00000000-0000-0000-0000-0000000000b1';

insert into public.lists (id, owner_id, name) values
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000b1', 'B salons'),
  ('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000a1', 'A list'),
  ('00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000a1', 'A locked list');

-- What "in a pending transfer" refers to (a foreign key since M6).
insert into public.transfers (id, from_user, to_user, list_name, lead_count, status_counts) values
  ('00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'RLS transfer', 1, '{"new": 1}');

insert into public.leads (list_id, owner_id, company, place_id, phone_normalized, pending_transfer_id) values
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000b1', 'B salon', 'rls-place-1', '+385910000001', null),
  ('00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000a1', 'A locked lead', null, null, '00000000-0000-0000-0000-00000000fa01');

insert into public.imports (id, owner_id, list_id, file_name, total_rows, imported_count) values
  ('00000000-0000-0000-0000-00000000f001', '00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-000000001001', 'b.csv', 1, 1);

-- ---- as caller A ------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

do $$ declare n int; begin
  select count(*) into n from public.imports;
  insert into results values ('A does not see B''s imports', n = 0, 'rows: ' || n);
  delete from public.imports where id = '00000000-0000-0000-0000-00000000f001';
  get diagnostics n = row_count;
  insert into results values ('A cannot delete B''s import (0 rows)', n = 0, 'rows: ' || n);
end $$;

do $$ begin
  begin
    insert into public.imports (owner_id, list_id, file_name, total_rows)
    values ('00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-000000001002', 'x.csv', 1);
    insert into results values ('A cannot insert into imports directly', false, 'insert succeeded');
  exception when others then
    insert into results values ('A cannot insert into imports directly', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
end $$;

-- find_duplicates: match info across the team, never lead data.
do $$ declare n int; r record; begin
  select count(*) into n
  from public.find_duplicates(array['rls-place-1', 'rls-place-none'], array['+385910000001', '+385919999999']);
  insert into results values ('find_duplicates finds B''s lead by place_id and phone (2 rows)', n = 2, 'rows: ' || n);
  select * into r from public.find_duplicates(array['rls-place-1'], array[]::text[]);
  insert into results values (
    'find_duplicates returns B''s list name and username',
    r.kind = 'place_id' and r.key = 'rls-place-1' and r.list_name = 'B salons' and r.owner_username = 'rls_b',
    coalesce(r.kind, 'null') || ' / ' || coalesce(r.list_name, 'null') || ' / ' || coalesce(r.owner_username, 'null')
  );
  select count(*) into n
  from information_schema.parameters
  where specific_schema = 'public' and specific_name like 'find\_duplicates\_%' and parameter_mode = 'OUT';
  insert into results values ('find_duplicates returns only 4 columns (key, kind, list_name, owner_username)', n = 4, 'out columns: ' || n);
end $$;

do $$ begin
  begin
    perform public.find_duplicates(array(select 'k' || g from generate_series(1, 2001) g), array[]::text[]);
    insert into results values ('find_duplicates caps the keys at 2000', false, 'call succeeded');
  exception when others then
    insert into results values ('find_duplicates caps the keys at 2000', sqlstate = '22023', sqlstate || ': ' || sqlerrm);
  end;
end $$;

-- import_leads: new list.
do $$
declare
  res jsonb;
  n int;
  v_list uuid;
  v_import uuid;
  imp record;
begin
  res := public.import_leads(
    '{"mode":"new","name":"  RLS import  "}',
    'sample.csv',
    '[{"company":"Lead one","phone":"+385 91 000 0002","phone_normalized":"+385910000002","website_kind":"web","status":"sold","call_count":9,"owner_id":"00000000-0000-0000-0000-0000000000b1"},
      {"company":"Lead two","working_hours":{"mon":[["09:00","17:00"]]},"google_rating":4.2}]',
    '[{"row":4,"reason":"duplicate","match":{"list":"B salons","username":"rls_b"},"data":{"name":"Dup"}},
      {"row":5,"reason":"closed","data":{"name":"Closed"}},
      {"row":6,"reason":"unticked","data":{"name":"Unticked"}}]',
    5
  );
  v_list := (res ->> 'list_id')::uuid;
  v_import := (res ->> 'import_id')::uuid;

  select count(*) into n from public.lists
  where id = v_list and owner_id = '00000000-0000-0000-0000-0000000000a1' and source = 'import' and name = 'RLS import';
  insert into results values ('import_leads creates A''s list (source import, name trimmed)', n = 1, 'rows: ' || n);

  select count(*) into n from public.leads
  where list_id = v_list and owner_id = '00000000-0000-0000-0000-0000000000a1' and status = 'new' and call_count = 0;
  insert into results values ('Leads created by the RPC belong to A, status new, counters ignored', n = 2, 'rows: ' || n);

  select count(*) into n from public.leads a join public.leads b on b.list_id = a.list_id
  where a.list_id = v_list and a.company = 'Lead one' and b.company = 'Lead two' and a.created_at < b.created_at;
  insert into results values ('Leads keep the file''s row order (created_at)', n = 1, 'rows: ' || n);

  select * into imp from public.imports where id = v_import;
  insert into results values (
    'imports row has the right counts (2 imported, 1 duplicate, 1 invalid, 5 total)',
    imp.imported_count = 2 and imp.duplicate_count = 1 and imp.invalid_count = 1 and imp.total_rows = 5
      and imp.list_id = v_list and jsonb_array_length(imp.skipped_rows) = 3,
    coalesce(imp.imported_count::text, 'null') || '/' || coalesce(imp.duplicate_count::text, 'null') || '/' ||
      coalesce(imp.invalid_count::text, 'null') || '/' || coalesce(imp.total_rows::text, 'null')
  );

  -- Existing list owned by A.
  res := public.import_leads(
    '{"mode":"existing","list_id":"00000000-0000-0000-0000-000000001002"}',
    'more.csv', '[{"company":"Lead three"}]', '[]', 1
  );
  select count(*) into n from public.leads where list_id = '00000000-0000-0000-0000-000000001002';
  insert into results values ('import_leads into A''s existing list works', n = 1 and (res ->> 'list_id')::uuid = '00000000-0000-0000-0000-000000001002', 'rows: ' || n);

  delete from public.imports where id = v_import;
  get diagnostics n = row_count;
  insert into results values ('A can delete own import', n = 1, 'rows: ' || n);
exception when others then
  insert into results values ('import_leads happy path', false, sqlstate || ': ' || sqlerrm);
end $$;

do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('import_leads into B''s list fails (42501)', '{"mode":"existing","list_id":"00000000-0000-0000-0000-000000001001"}'::jsonb, '[{"company":"x"}]'::jsonb, '[]'::jsonb, 1, '42501'),
      ('import_leads into a list with a locked lead fails (55000)', '{"mode":"existing","list_id":"00000000-0000-0000-0000-000000001003"}', '[{"company":"x"}]', '[]', 1, '55000'),
      ('import_leads with a bad list id fails (42501)', '{"mode":"existing","list_id":"not-a-uuid"}', '[{"company":"x"}]', '[]', 1, '42501'),
      ('import_leads with counts that don''t add up fails (22023)', '{"mode":"new","name":"x"}', '[{"company":"x"}]', '[]', 2, '22023'),
      ('import_leads with more than 2000 rows fails (22023)', '{"mode":"new","name":"x"}', '[]', '[]', 2001, '22023'),
      ('import_leads with an unknown skip reason fails (22023)', '{"mode":"new","name":"x"}', '[]', '[{"row":2,"reason":"hacked"}]', 1, '22023'),
      ('import_leads with a blank list name fails (22023)', '{"mode":"new","name":"   "}', '[{"company":"x"}]', '[]', 1, '22023'),
      ('import_leads with a blank company fails (23514)', '{"mode":"new","name":"x"}', '[{"company":" "}]', '[]', 1, '23514')
    ) as v(test, target, rows, skipped, total, expected)
  loop
    begin
      perform public.import_leads(t.target, 'f.csv', t.rows, t.skipped, t.total);
      insert into results values (t.test, false, 'call succeeded');
    exception when others then
      insert into results values (t.test, sqlstate = t.expected, sqlstate || ': ' || sqlerrm);
    end;
  end loop;
end $$;

-- ---- as anon ----------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$ begin
  begin
    perform count(*) from public.imports;
    insert into results values ('anon denied on imports', false, 'select succeeded');
  exception when others then
    insert into results values ('anon denied on imports', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    perform public.find_duplicates(array['rls-place-1'], array[]::text[]);
    insert into results values ('anon cannot call find_duplicates', false, 'call succeeded');
  exception when others then
    insert into results values ('anon cannot call find_duplicates', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    perform public.import_leads('{"mode":"new","name":"x"}', 'f.csv', '[{"company":"x"}]', '[]', 1);
    insert into results values ('anon cannot call import_leads', false, 'call succeeded');
  exception when others then
    insert into results values ('anon cannot call import_leads', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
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
