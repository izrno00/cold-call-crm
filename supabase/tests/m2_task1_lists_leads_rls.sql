-- M2 task 1: RLS checks for `lists`, `leads` and `list_summaries`.
-- Run in the Supabase SQL editor. Everything happens inside one transaction
-- that never commits (it ends with an error, which aborts it), so nothing is
-- saved. It creates three fake users (caller A, caller B, admin C),
-- impersonates them with `set local role authenticated` + `request.jwt.claims`,
-- and reports one PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.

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
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000b1', 'B list'),
  ('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000a1', 'A list'),
  ('00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000a1', 'A locked list');

-- What "in a pending transfer" refers to (a foreign key since M6).
insert into public.transfers (id, from_user, to_user, list_name, lead_count, status_counts) values
  ('00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'RLS transfer', 1, '{"new": 1}');

insert into public.leads (id, list_id, owner_id, company, status, demo_channel, demo_contact, pending_transfer_id) values
  ('00000000-0000-0000-0000-00000000b0a1', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000b1', 'B new lead', 'new', null, null, null),
  ('00000000-0000-0000-0000-00000000b0a2', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000b1', 'B demo lead', 'demo_awaiting', 'email', 'b@x.test', null),
  ('00000000-0000-0000-0000-00000000a0a1', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000a1', 'A lead one', 'new', null, null, null),
  ('00000000-0000-0000-0000-00000000a0a2', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000a1', 'A lead two', 'new', null, null, null),
  ('00000000-0000-0000-0000-00000000a0a3', '00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000a1', 'A locked lead', 'new', null, null, '00000000-0000-0000-0000-00000000fa01');

-- ---- as caller A ------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

do $$ declare n int; begin
  select count(*) into n from public.lists;
  insert into results values ('A sees only own lists (2)', n = 2, 'lists: ' || n);
  select count(*) into n from public.leads;
  insert into results values ('A sees only own leads (3)', n = 3, 'leads: ' || n);
  select count(*) into n from public.list_summaries;
  insert into results values ('A: list_summaries shows only own lists (2)', n = 2, 'rows: ' || n);
  select lead_count into n from public.list_summaries where id = '00000000-0000-0000-0000-000000001002';
  insert into results values ('A: list_summaries lead_count is right (2)', n = 2, 'lead_count: ' || coalesce(n::text, 'null'));
end $$;

do $$ begin
  begin
    insert into public.lists (name) values ('A new manual list');
    insert into results values ('A can create a manual list (owner defaults to A)', true, '');
  exception when others then
    insert into results values ('A can create a manual list (owner defaults to A)', false, sqlstate || ': ' || sqlerrm);
  end;
end $$;

do $$ begin
  begin
    insert into public.lists (name, source) values ('Sneaky import', 'import');
    insert into results values ('A cannot insert a list with source=import', false, 'insert succeeded');
  exception when others then
    insert into results values ('A cannot insert a list with source=import', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    insert into public.lists (name, owner_id) values ('For B', '00000000-0000-0000-0000-0000000000b1');
    insert into results values ('A cannot insert a list owned by B', false, 'insert succeeded');
  exception when others then
    insert into results values ('A cannot insert a list owned by B', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    insert into public.lists (name, sent_by) values ('Forged sender', '00000000-0000-0000-0000-0000000000b1');
    insert into results values ('A cannot set sent_by on insert', false, 'insert succeeded');
  exception when others then
    insert into results values ('A cannot set sent_by on insert', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    insert into public.lists (name) values ('   ');
    insert into results values ('A cannot create a blank-named list', false, 'insert succeeded');
  exception when others then
    insert into results values ('A cannot create a blank-named list', sqlstate = '23514', sqlstate || ': ' || sqlerrm);
  end;
end $$;

do $$ declare n int; begin
  update public.lists set name = 'Renamed by A' where id = '00000000-0000-0000-0000-000000001002';
  get diagnostics n = row_count;
  insert into results values ('A can rename own list', n = 1, 'rows: ' || n);
  update public.lists set name = 'Hijacked' where id = '00000000-0000-0000-0000-000000001001';
  get diagnostics n = row_count;
  insert into results values ('A cannot rename B''s list (0 rows)', n = 0, 'rows: ' || n);
  begin
    update public.lists set owner_id = '00000000-0000-0000-0000-0000000000b1' where id = '00000000-0000-0000-0000-000000001002';
    insert into results values ('A cannot change a list''s owner', false, 'update succeeded');
  exception when others then
    insert into results values ('A cannot change a list''s owner', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
end $$;

do $$ declare n int; v uuid; begin
  insert into public.leads (list_id, owner_id, company)
    values ('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000a1', 'A inserted lead')
    returning owner_id into v;
  insert into results values ('A can insert a lead into own list', v = '00000000-0000-0000-0000-0000000000a1', 'owner_id: ' || v);
  begin
    insert into public.leads (list_id, owner_id, company)
      values ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'Into B''s list');
    insert into results values ('A cannot insert a lead into B''s list', false, 'insert succeeded');
  exception when others then
    insert into results values ('A cannot insert a lead into B''s list', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    insert into public.leads (list_id, owner_id, company, status)
      values ('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000a1', 'Sold on insert', 'sold');
    insert into results values ('A cannot insert a lead with a status', false, 'insert succeeded');
  exception when others then
    insert into results values ('A cannot insert a lead with a status', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
end $$;

do $$ declare n int; begin
  update public.leads set company = 'Edited' where id = '00000000-0000-0000-0000-00000000a0a1';
  get diagnostics n = row_count;
  insert into results values ('A can edit a lead''s company', n = 1, 'rows: ' || n);
  begin
    update public.leads set status = 'sold' where id = '00000000-0000-0000-0000-00000000a0a1';
    insert into results values ('A cannot update status', false, 'update succeeded');
  exception when others then
    insert into results values ('A cannot update status', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    update public.leads set call_count = 99 where id = '00000000-0000-0000-0000-00000000a0a1';
    insert into results values ('A cannot update call_count', false, 'update succeeded');
  exception when others then
    insert into results values ('A cannot update call_count', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    update public.leads set pending_transfer_id = gen_random_uuid() where id = '00000000-0000-0000-0000-00000000a0a1';
    insert into results values ('A cannot set pending_transfer_id', false, 'update succeeded');
  exception when others then
    insert into results values ('A cannot set pending_transfer_id', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  update public.leads set company = 'Locked edit' where id = '00000000-0000-0000-0000-00000000a0a3';
  get diagnostics n = row_count;
  insert into results values ('A cannot edit a locked lead (0 rows)', n = 0, 'rows: ' || n);
  delete from public.leads where id = '00000000-0000-0000-0000-00000000a0a3';
  get diagnostics n = row_count;
  insert into results values ('A cannot delete a locked lead (0 rows)', n = 0, 'rows: ' || n);
  delete from public.leads where id = '00000000-0000-0000-0000-00000000b0a1';
  get diagnostics n = row_count;
  insert into results values ('A cannot delete B''s lead (0 rows)', n = 0, 'rows: ' || n);
end $$;

do $$ declare n int; begin
  delete from public.lists where id = '00000000-0000-0000-0000-000000001001';
  get diagnostics n = row_count;
  insert into results values ('A cannot delete B''s list (0 rows)', n = 0, 'rows: ' || n);
  delete from public.lists where id = '00000000-0000-0000-0000-000000001003';
  get diagnostics n = row_count;
  insert into results values ('A cannot delete a list with a locked lead (0 rows)', n = 0, 'rows: ' || n);
  delete from public.lists where id = '00000000-0000-0000-0000-000000001002';
  get diagnostics n = row_count;
  insert into results values ('A can delete own unlocked list (1 row)', n = 1, 'rows: ' || n);
  select count(*) into n from public.leads where list_id = '00000000-0000-0000-0000-000000001002';
  insert into results values ('Deleting the list deleted its leads', n = 0, 'leads left: ' || n);
end $$;

-- ---- as admin C -------------------------------------------------------------
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);

do $$ declare n int; begin
  select count(*) into n from public.leads where id = '00000000-0000-0000-0000-00000000b0a2';
  insert into results values ('Admin sees B''s demo_awaiting lead', n = 1, 'rows: ' || n);
  select count(*) into n from public.leads where id = '00000000-0000-0000-0000-00000000b0a1';
  insert into results values ('Admin does NOT see B''s new lead', n = 0, 'rows: ' || n);
  select count(*) into n from public.lists;
  insert into results values ('Admin does not see other users'' lists', n = 0, 'rows: ' || n);
  update public.leads set company = 'Admin edit' where id = '00000000-0000-0000-0000-00000000b0a2';
  get diagnostics n = row_count;
  insert into results values ('Admin cannot edit B''s lead directly (0 rows)', n = 0, 'rows: ' || n);
  delete from public.leads where id = '00000000-0000-0000-0000-00000000b0a2';
  get diagnostics n = row_count;
  insert into results values ('Admin cannot delete B''s lead directly (0 rows)', n = 0, 'rows: ' || n);
end $$;

-- ---- as anon ----------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$ declare t text; begin
  foreach t in array array['lists', 'leads', 'list_summaries'] loop
    begin
      execute format('select count(*) from public.%I', t);
      insert into results values ('anon denied on ' || t, false, 'select succeeded');
    exception when others then
      insert into results values ('anon denied on ' || t, sqlstate = '42501', sqlstate || ': ' || sqlerrm);
    end;
  end loop;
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
