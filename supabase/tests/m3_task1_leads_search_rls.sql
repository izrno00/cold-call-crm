-- M3 task 1: checks for `leads.search_key` and the lead table's reads.
-- Apply supabase/migrations/20261211200000_leads_search_key.sql first.
-- Run in the Supabase SQL editor, in its own tab. Everything happens inside
-- one transaction that never commits (it ends with an error, which aborts it),
-- so nothing is saved. It creates three fake users (caller A, caller B,
-- admin C), impersonates them with `set local role authenticated` +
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
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A list'),
  ('00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000b1', 'B list'),
  ('00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000c1', 'C list');

insert into public.leads (id, list_id, owner_id, company, owner_name, phone, phone_normalized, status, demo_channel, demo_contact) values
  ('00000000-0000-0000-0000-00000000a0a1', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1',
   'Salon Ćosić', 'Štefica Đurić', '099 783 8140', '+385997838140', 'new', null, null),
  ('00000000-0000-0000-0000-00000000b0b1', '00000000-0000-0000-0000-000000001002', '00000000-0000-0000-0000-0000000000b1',
   'Studio Ćosić B', null, '031 123 456', '+38531123456', 'demo_awaiting', 'email', 'b@test.invalid'),
  ('00000000-0000-0000-0000-00000000c0c1', '00000000-0000-0000-0000-000000001003', '00000000-0000-0000-0000-0000000000c1',
   'Cosic admin lead', null, null, null, 'new', null, null);

-- ---- as caller A ------------------------------------------------------------
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

do $$ declare v text; n int; begin
  select search_key into v from public.leads where id = '00000000-0000-0000-0000-00000000a0a1';
  insert into results values ('search_key folds names and keeps phone digits',
    v = 'salon cosic stefica duric 0997838140 385997838140', coalesce(v, 'null'));

  select count(*) into n from public.leads where search_key ilike '%cosic%';
  insert into results values ('A: searching "cosic" finds only A''s lead (1)', n = 1, 'rows: ' || n);

  select count(*) into n from public.leads where search_key ilike '%99783%';
  insert into results values ('A: searching phone digits finds the lead (1)', n = 1, 'rows: ' || n);

  select count(*) into n from public.leads where owner_id = '00000000-0000-0000-0000-0000000000b1';
  insert into results values ('A can''t read B''s leads by owner_id', n = 0, 'rows: ' || n);

  select count(*) into n from public.leads where id = '00000000-0000-0000-0000-00000000b0b1';
  insert into results values ('A can''t read B''s lead by id (export, select all)', n = 0, 'rows: ' || n);

  select count(*) into n from public.leads where list_id = '00000000-0000-0000-0000-000000001002';
  insert into results values ('A can''t read leads of B''s list', n = 0, 'rows: ' || n);
end $$;

do $$ begin
  begin
    update public.leads set search_key = 'hacked' where id = '00000000-0000-0000-0000-00000000a0a1';
    insert into results values ('search_key can''t be updated', false, 'update succeeded');
  exception when others then
    insert into results values ('search_key can''t be updated', sqlstate in ('42501', '428C9'), sqlstate || ': ' || sqlerrm);
  end;
  begin
    insert into public.leads (list_id, owner_id, company, search_key) values
      ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'X', 'hacked');
    insert into results values ('search_key can''t be inserted', false, 'insert succeeded');
  exception when others then
    insert into results values ('search_key can''t be inserted', sqlstate in ('42501', '428C9'), sqlstate || ': ' || sqlerrm);
  end;
end $$;

do $$ declare v text; begin
  update public.leads set company = 'Žito bar', phone = null, phone_normalized = null
  where id = '00000000-0000-0000-0000-00000000a0a1';
  select search_key into v from public.leads where id = '00000000-0000-0000-0000-00000000a0a1';
  insert into results values ('search_key follows an edit of the lead',
    v like 'zito bar stefica duric%' and v !~ '[0-9]', coalesce(v, 'null'));
exception when others then
  insert into results values ('search_key follows an edit of the lead', false, sqlstate || ': ' || sqlerrm);
end $$;

-- ---- as admin C ---------------------------------------------------------------
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);

do $$ declare n int; begin
  -- RLS alone lets the admin read B's active lead (for the M5 queue) ...
  select count(*) into n from public.leads where search_key ilike '%cosic%';
  insert into results values ('Admin: RLS alone returns own + B''s active lead (2)', n = 2, 'rows: ' || n);
  -- ... so the app always adds owner_id, as here.
  select count(*) into n from public.leads
  where search_key ilike '%cosic%' and owner_id = '00000000-0000-0000-0000-0000000000c1';
  insert into results values ('Admin: with the owner_id filter only own leads (1)', n = 1, 'rows: ' || n);
end $$;

-- ---- as anon ----------------------------------------------------------------
reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$ declare n int; begin
  begin
    select count(*) into n from public.leads where search_key ilike '%a%';
    insert into results values ('anon can''t search leads', false, 'rows: ' || n);
  exception when others then
    insert into results values ('anon can''t search leads', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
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
