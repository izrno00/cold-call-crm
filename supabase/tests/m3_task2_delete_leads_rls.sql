-- M3 task 2: RLS checks for `delete_leads`, the notes length limit and the
-- reads/writes behind Add lead, Edit lead and the expanded view.
-- Apply supabase/migrations/20261212100000_delete_leads.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved. It creates three fake users
-- (caller A, caller B, admin C), impersonates them with `set local role
-- authenticated` + `request.jwt.claims`, and reports one PASS/FAIL line per
-- check in the error message at the end. Every line should be PASS.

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
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A list'),
  ('00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000b1', 'B salons'),
  ('00000000-0000-0000-0000-000000001005', '00000000-0000-0000-0000-0000000000c1', 'C list');

-- What "in a pending transfer" refers to (a foreign key since M6).
insert into public.transfers (id, from_user, to_user, list_name, lead_count, status_counts) values
  ('00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'RLS transfer', 1, '{"new": 1}');

insert into public.leads (id, list_id, owner_id, company, phone, phone_normalized, status, demo_channel, demo_contact, pending_transfer_id) values
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A new 1', '099 111 0001', '+385991110001', 'new', null, null, null),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A new 2', '099 111 0002', '+385991110002', 'new', null, null, null),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A demo awaiting', '099 111 0003', '+385991110003', 'demo_awaiting', 'email', 'a@test.invalid', null),
  ('00000000-0000-0000-0000-00000000e004', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A locked', '099 111 0004', '+385991110004', 'new', null, null, '00000000-0000-0000-0000-00000000fa01'),
  ('00000000-0000-0000-0000-00000000e005', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A new 5', '099 111 0005', '+385991110005', 'new', null, null, null),
  ('00000000-0000-0000-0000-00000000e101', '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000b1', 'B demo awaiting', '099 222 0001', '+385992220001', 'demo_awaiting', 'email', 'b@test.invalid', null),
  ('00000000-0000-0000-0000-00000000e102', '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000b1', 'B new', '099 222 0002', '+385992220002', 'new', null, null, null),
  ('00000000-0000-0000-0000-00000000e201', '00000000-0000-0000-0000-000000001005', '00000000-0000-0000-0000-0000000000c1', 'C new', '099 333 0001', '+385993330001', 'new', null, null, null);

-- ---- as caller A ------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

-- Argument errors, each in its own subtransaction.
do $$
declare
  t record;
begin
  for t in
    select * from (values
      ('delete_leads with no ids fails (22023)', array[]::uuid[]),
      ('delete_leads with null fails (22023)', null::uuid[]),
      ('delete_leads with 2001 ids fails (22023)',
        array(select gen_random_uuid() from generate_series(1, 2001)))
    ) as v(test, ids)
  loop
    begin
      perform public.delete_leads(t.ids);
      insert into results values (t.test, false, 'call succeeded');
    exception when others then
      insert into results values (t.test, sqlstate = '22023', sqlstate || ': ' || sqlerrm);
    end;
  end loop;
end $$;

-- 2000 ids is allowed; none of them exist, so nothing is deleted.
do $$ declare r uuid[]; begin
  r := public.delete_leads(array(select gen_random_uuid() from generate_series(1, 2000)));
  insert into results values ('delete_leads with 2000 unknown ids returns nothing', cardinality(r) = 0, 'deleted: ' || cardinality(r));
exception when others then
  insert into results values ('delete_leads with 2000 unknown ids returns nothing', false, sqlstate || ': ' || sqlerrm);
end $$;

-- Other users' leads and locked leads are skipped, not deleted, not an error.
do $$
declare r uuid[]; n int;
begin
  r := public.delete_leads(array[
    '00000000-0000-0000-0000-00000000e101',  -- B's lead
    '00000000-0000-0000-0000-00000000e004',  -- A's locked lead
    '00000000-0000-0000-0000-00000000e201'   -- C's lead
  ]::uuid[]);
  insert into results values ('A: other users'' and locked leads are skipped (nothing returned)', cardinality(r) = 0, 'deleted: ' || cardinality(r));
  select count(*) into n from public.leads where id = '00000000-0000-0000-0000-00000000e004';
  insert into results values ('A: the locked lead is still there', n = 1, 'rows: ' || n);
end $$;

-- A mix: only A's own unlocked leads go, and the result says which.
do $$
declare r uuid[];
begin
  r := public.delete_leads(array[
    '00000000-0000-0000-0000-00000000e001',
    '00000000-0000-0000-0000-00000000e003',  -- Demo awaiting: allowed
    '00000000-0000-0000-0000-00000000e004',  -- locked
    '00000000-0000-0000-0000-00000000e101',  -- B's
    '00000000-0000-0000-0000-00000000e001',  -- repeated id
    '00000000-0000-0000-0000-00000000f999'   -- doesn't exist
  ]::uuid[]);
  insert into results values (
    'A: a mix deletes only own unlocked leads and returns exactly those ids',
    r @> array['00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000e003']::uuid[]
      and cardinality(r) = 2,
    'deleted: ' || cardinality(r)
  );
end $$;

do $$ declare n int; begin
  select count(*) into n from public.leads where list_id = '00000000-0000-0000-0000-000000001001';
  insert into results values ('A: 3 leads left in the list (e002, locked e004, e005)', n = 3, 'rows: ' || n);
end $$;

-- Notes: 5000 characters is fine, 5001 is not, empty is fine.
do $$ declare n int; begin
  update public.leads set notes = repeat('x', 5000) where id = '00000000-0000-0000-0000-00000000e002';
  get diagnostics n = row_count;
  insert into results values ('A: a 5000-character note saves', n = 1, 'rows: ' || n);
  update public.leads set notes = null where id = '00000000-0000-0000-0000-00000000e002';
  get diagnostics n = row_count;
  insert into results values ('A: clearing a note saves', n = 1, 'rows: ' || n);
end $$;

do $$ begin
  begin
    update public.leads set notes = repeat('x', 5001) where id = '00000000-0000-0000-0000-00000000e002';
    insert into results values ('A: a 5001-character note is refused (23514)', false, 'update succeeded');
  exception when others then
    insert into results values ('A: a 5001-character note is refused (23514)', sqlstate = '23514', sqlstate || ': ' || sqlerrm);
  end;
  begin
    insert into public.leads (list_id, owner_id, company, notes)
    values ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'Long note', repeat('x', 5001));
    insert into results values ('A: adding a lead with a 5001-character note is refused (23514)', false, 'insert succeeded');
  exception when others then
    insert into results values ('A: adding a lead with a 5001-character note is refused (23514)', sqlstate = '23514', sqlstate || ': ' || sqlerrm);
  end;
end $$;

-- Add / edit / notes / contact, as the app does them.
do $$ declare n int; l record; begin
  insert into public.leads (list_id, owner_id, company, phone, phone_normalized, website_kind, website_url, notes)
  values ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'Added by hand',
          '099 444 0001', '+385994440001', 'web', 'https://added.test/', 'hello')
  returning * into l;
  insert into results values (
    'A: adds a lead to own list (status new, no calls)',
    l.owner_id = '00000000-0000-0000-0000-0000000000a1' and l.status = 'new' and l.call_count = 0,
    l.status::text
  );

  update public.leads set owner_name = 'Ana', email = 'ana@test.invalid', facebook_url = 'https://facebook.com/ana'
  where id = l.id;
  get diagnostics n = row_count;
  insert into results values ('A: edits contact details on own lead', n = 1, 'rows: ' || n);

  update public.leads set notes = 'b' where id = '00000000-0000-0000-0000-00000000e101';
  get diagnostics n = row_count;
  insert into results values ('A: cannot edit B''s lead (0 rows)', n = 0, 'rows: ' || n);

  update public.leads set company = 'Locked edit' where id = '00000000-0000-0000-0000-00000000e004';
  get diagnostics n = row_count;
  insert into results values ('A: cannot edit a locked lead (0 rows)', n = 0, 'rows: ' || n);
end $$;

do $$ begin
  begin
    insert into public.leads (list_id, owner_id, company)
    values ('00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000a1', 'Into B''s list');
    insert into results values ('A: cannot add a lead to B''s list', false, 'insert succeeded');
  exception when others then
    insert into results values ('A: cannot add a lead to B''s list (RLS)', sqlstate in ('42501', 'P0001'), sqlstate || ': ' || sqlerrm);
  end;
  begin
    update public.leads set status = 'sold' where id = '00000000-0000-0000-0000-00000000e002';
    insert into results values ('A: cannot set status with a direct update', false, 'update succeeded');
  exception when others then
    insert into results values ('A: cannot set status with a direct update (42501)', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
end $$;

-- Duplicate check used by Add lead: shows list name and username, not lead data.
do $$ declare n int; v_list text; v_user text; begin
  select count(*), min(list_name), min(owner_username) into n, v_list, v_user
  from public.find_duplicates(array[]::text[], array['+385992220001']);
  insert into results values (
    'A: find_duplicates by phone shows B''s list and username',
    n = 1 and v_list = 'B salons' and v_user = 'rls_b',
    coalesce(v_list, 'null') || ' / ' || coalesce(v_user, 'null')
  );
end $$;

-- ---- as admin C ---------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);

do $$ declare r uuid[]; n int; begin
  -- The admin can read B's Demo awaiting lead, but not delete it.
  select count(*) into n from public.leads where id = '00000000-0000-0000-0000-00000000e101';
  insert into results values ('Admin: can read B''s Demo awaiting lead (for the M5 queue)', n = 1, 'rows: ' || n);
  r := public.delete_leads(array['00000000-0000-0000-0000-00000000e101', '00000000-0000-0000-0000-00000000e102']::uuid[]);
  insert into results values ('Admin: delete_leads ignores callers'' leads', cardinality(r) = 0, 'deleted: ' || cardinality(r));
  r := public.delete_leads(array['00000000-0000-0000-0000-00000000e201']::uuid[]);
  insert into results values ('Admin: deletes own lead', cardinality(r) = 1, 'deleted: ' || cardinality(r));
end $$;

-- ---- as anon ----------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$ begin
  begin
    perform public.delete_leads(array['00000000-0000-0000-0000-00000000e102']::uuid[]);
    insert into results values ('anon cannot call delete_leads', false, 'call succeeded');
  exception when others then
    insert into results values ('anon cannot call delete_leads (42501)', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
end $$;

-- ---- as postgres: nothing of B's changed ----------------------------------------
reset role;
do $$ declare n int; begin
  select count(*) into n from public.leads where list_id = '00000000-0000-0000-0000-000000001004' and notes is null;
  insert into results values ('B''s 2 leads are untouched', n = 2, 'rows: ' || n);
  select count(*) into n from public.leads where id = '00000000-0000-0000-0000-00000000e004' and company = 'A locked';
  insert into results values ('The locked lead is untouched', n = 1, 'rows: ' || n);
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
