-- M6 task 1: checks for `transfers`, `send_preview`, `send_leads`,
-- `cancel_transfer`, and `deactivate_user` with transfers waiting.
-- Apply supabase/migrations/20261214100000_transfers.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved. It creates fake users,
-- impersonates them with `set local role authenticated` + `request.jwt.claims`,
-- and reports one PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.
--
-- The users:
--   A  caller, Europe/Zagreb: the sender; at the end deactivated with Move
--   B  caller: the receiver; at the end deactivated with Delete
--   C  admin, Pacific/Pago_Pago (UTC-11)
--   D  caller: has nothing to do with A's transfers
--   E  deactivated caller
--   F  invited, but hasn't picked a username yet
--
-- Only the rows of these users are checked, so the real data doesn't matter.

begin;

create temp table results (n int generated always as identity, test text, ok boolean, detail text);
grant all on results to public;
-- Transfer ids by name, for the later parts.
create temp table sent (name text primary key, id uuid);
grant all on sent to public;

-- ---- helpers (temp schema; they run as whoever calls them) -------------------
create function pg_temp.rec(p_test text, p_ok boolean, p_detail text default '')
returns void language sql as $$
  insert into results (test, ok, detail) values (p_test, coalesce(p_ok, false), left(p_detail, 400));
$$;

create function pg_temp.uid(p_user text)
returns uuid language sql immutable as $$
  select ('00000000-0000-0000-0000-0000000000' || p_user || '1')::uuid;
$$;

create function pg_temp.as_user(p_user text)
returns void language sql as $$
  select set_config('request.jwt.claims',
    json_build_object('sub', pg_temp.uid(p_user), 'role', 'authenticated')::text, true);
$$;

-- Runs a query that returns one value: { ok:true, data } or { ok:false, code, message }.
create function pg_temp.try(p_sql text)
returns jsonb language plpgsql as $$
declare v jsonb; begin
  execute 'select to_jsonb(x) from (' || p_sql || ') as t (x)' into v;
  return jsonb_build_object('ok', true, 'data', v);
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.refused(r jsonb, p_code text, p_message text default null)
returns boolean language sql as $$
  select r->>'ok' = 'false' and r->>'code' = p_code and (p_message is null or r->>'message' ilike '%' || p_message || '%');
$$;

create function pg_temp.send_list(p_to text, p_list uuid, p_note text default null)
returns jsonb language sql as $$
  select pg_temp.try(format('select public.send_leads(%L, p_list_id => %L, p_note => %L)', pg_temp.uid(p_to), p_list, p_note));
$$;
create function pg_temp.send_ids(p_to text, p_ids uuid[], p_note text default null)
returns jsonb language sql as $$
  select pg_temp.try(format('select public.send_leads(%L, p_lead_ids => %L::uuid[], p_note => %L)', pg_temp.uid(p_to), p_ids, p_note));
$$;
create function pg_temp.cancel(p_id uuid)
returns jsonb language sql as $$
  select pg_temp.try(format('select public.cancel_transfer(%L)::text', p_id));
$$;

-- ---- users and their data, as postgres ----------------------------------------
insert into auth.users (id, aud, role, email)
select pg_temp.uid(u), 'authenticated', 'authenticated', 'rls-' || u || '@test.invalid'
from unnest(array['a', 'b', 'c', 'd', 'e', 'f']) u;
update public.profiles set username = 'rls_a' where id = pg_temp.uid('a');
update public.profiles set username = 'rls_b' where id = pg_temp.uid('b');
update public.profiles set username = 'rls_c', role = 'admin', timezone = 'Pacific/Pago_Pago' where id = pg_temp.uid('c');
update public.profiles set username = 'rls_d' where id = pg_temp.uid('d');
update public.profiles set username = 'rls_e', is_active = false, deactivated_at = now() where id = pg_temp.uid('e');

create temp table ids (name text primary key, id uuid not null default gen_random_uuid());
grant all on ids to public;
create function pg_temp.id(p_name text)
returns uuid language sql as $$ select i.id from ids i where i.name = p_name; $$;

-- A, B, C and D each have the list "Salons" with 12 leads, and "Small" with 2.
insert into ids (name)
select u || ' ' || l from unnest(array['a', 'b', 'c', 'd']) u, unnest(array['Salons', 'Small']) l;
insert into public.lists (id, owner_id, name)
select i.id, pg_temp.uid(left(i.name, 1)), substr(i.name, 3) from ids i;

create temp table kinds (kind text, list text, status public.lead_status, callback_days int, due_days int);
insert into kinds values
  ('new', 'Salons', 'new', null, null),
  ('new 2', 'Salons', 'new', null, null),
  ('no answer', 'Salons', 'no_answer', null, null),
  ('callback today', 'Salons', 'call_later', 0, null),
  ('callback overdue', 'Salons', 'call_later', -3, null),
  ('callback tomorrow', 'Salons', 'call_later', 1, null),
  ('awaiting', 'Salons', 'demo_awaiting', null, null),
  ('sent, tomorrow', 'Salons', 'demo_sent', null, 1),
  ('sent, due', 'Salons', 'no_answer', null, 0),
  ('pending', 'Salons', 'pending_payment', null, null),
  ('lost', 'Salons', 'lost', null, null),
  ('sold', 'Salons', 'sold', null, null),
  ('small 1', 'Small', 'new', null, null),
  ('small 2', 'Small', 'new', null, null);
insert into ids (name) select u || ' ' || k.kind from unnest(array['a', 'b', 'c', 'd']) u, kinds k;

insert into public.leads
  (id, list_id, owner_id, company, phone, status, callback_at, demo_channel, demo_contact, demo_link, agreed_price, follow_up_at,
   call_count, last_call_at, last_call_status, notes)
select pg_temp.id(p.u || ' ' || k.kind), pg_temp.id(p.u || ' ' || k.list), p.id, 'RLS ' || p.u || ' ' || k.kind, '099 123 4567', k.status,
  -- The last second of that day by the owner's calendar.
  ((now() at time zone p.timezone)::date + k.callback_days + 1)::timestamp at time zone p.timezone - interval '1 second',
  'email', 'x@test.invalid', 'https://demo.test/x', 500,
  ((now() at time zone p.timezone)::date + k.due_days)::timestamp at time zone p.timezone,
  3, now() - interval '1 day', 'no_answer', 'A note'
from (select x.u, pr.id, pr.timezone from unnest(array['a', 'b', 'c', 'd']) x (u) join public.profiles pr on pr.id = pg_temp.uid(x.u)) p
cross join kinds k;

-- All 56 leads as they were.
create temp table before_all as select l.id, to_jsonb(l) as lead from public.leads l join ids i on i.id = l.id;
grant select on before_all to public;

-- ============================================================================
-- Grants: nobody writes to the table, anon does nothing
-- ============================================================================
set local role authenticated;
select pg_temp.as_user('a');
do $$
declare r jsonb; begin
  begin
    insert into public.transfers (from_user, to_user, list_name, lead_count, status_counts)
    values (pg_temp.uid('a'), pg_temp.uid('b'), 'x', 1, '{}');
    perform pg_temp.rec('A direct insert into transfers is refused (42501)', false, 'it worked');
  exception when others then
    perform pg_temp.rec('A direct insert into transfers is refused (42501)', sqlstate = '42501', sqlerrm);
  end;
  begin
    update public.transfers set status = 'accepted' where true;
    perform pg_temp.rec('A direct update of transfers is refused (42501)', false, 'it worked');
  exception when others then
    perform pg_temp.rec('A direct update of transfers is refused (42501)', sqlstate = '42501', sqlerrm);
  end;
  begin
    delete from public.transfers where true;
    perform pg_temp.rec('A direct delete from transfers is refused (42501)', false, 'it worked');
  exception when others then
    perform pg_temp.rec('A direct delete from transfers is refused (42501)', sqlstate = '42501', sqlerrm);
  end;
  r := pg_temp.try(format('select public.release_transfer(%L, ''cancelled'')::text', gen_random_uuid()));
  perform pg_temp.rec('release_transfer can''t be called', r->>'message' like 'permission denied%', r::text);
end $$;
reset role;

set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare
  r jsonb := pg_temp.try('select count(*) from public.transfers');
  s jsonb := pg_temp.try('select public.send_leads(gen_random_uuid(), p_list_id => gen_random_uuid())');
  t jsonb := pg_temp.cancel(gen_random_uuid());
  u jsonb := pg_temp.try('select public.send_preview(p_list_id => gen_random_uuid())');
begin
  perform pg_temp.rec('anon can''t read transfers or execute any function',
    r->>'message' like 'permission denied%' and s->>'message' like 'permission denied%'
      and t->>'message' like 'permission denied%' and u->>'message' like 'permission denied%', r::text || s::text);
end $$;
reset role;

set local role authenticated;
do $$
declare v_user text; r jsonb; begin
  foreach v_user in array array['e', 'f'] loop
    perform pg_temp.as_user(v_user);
    r := pg_temp.send_ids('b', array[pg_temp.id('a new')]);
    perform pg_temp.rec(case v_user when 'e' then 'An inactive user' else 'A user without a username' end || ' can''t send (42501)',
      pg_temp.refused(r, '42501'), r::text);
  end loop;
  perform pg_temp.as_user('e');
  perform pg_temp.rec('An inactive user can''t preview or cancel (42501)',
    pg_temp.refused(pg_temp.cancel(gen_random_uuid()), '42501')
      and pg_temp.refused(pg_temp.try('select public.send_preview(p_list_id => gen_random_uuid())'), '42501'), '');
end $$;

-- ============================================================================
-- As A: bad calls
-- ============================================================================
select pg_temp.as_user('a');
do $$
declare r jsonb; n int; v_ids uuid[] := array[pg_temp.id('a new')]; begin
  r := pg_temp.send_ids('a', v_ids);
  perform pg_temp.rec('Sending to yourself is refused (22023)', pg_temp.refused(r, '22023', 'yourself'), r::text);
  perform pg_temp.rec('An inactive receiver is refused (P0002)', pg_temp.refused(pg_temp.send_ids('e', v_ids), 'P0002', 'User'), '');
  perform pg_temp.rec('A receiver without a username is refused (P0002)', pg_temp.refused(pg_temp.send_ids('f', v_ids), 'P0002', 'User'), '');
  r := pg_temp.try(format('select public.send_leads(gen_random_uuid(), p_lead_ids => %L::uuid[])', v_ids));
  perform pg_temp.rec('An unknown receiver is refused (P0002)', pg_temp.refused(r, 'P0002', 'User'), r::text);
  r := pg_temp.try(format('select public.send_leads(null, p_lead_ids => %L::uuid[])', v_ids));
  perform pg_temp.rec('No receiver is refused (P0002)', pg_temp.refused(r, 'P0002', 'User'), r::text);
  r := pg_temp.try(format('select public.send_leads(%L)', pg_temp.uid('b')));
  perform pg_temp.rec('Neither leads nor a list is refused (22023)', pg_temp.refused(r, '22023'), r::text);
  r := pg_temp.try(format('select public.send_leads(%L, %L::uuid[], %L)', pg_temp.uid('b'), v_ids, pg_temp.id('a Salons')));
  perform pg_temp.rec('Both leads and a list is refused (22023)', pg_temp.refused(r, '22023'), r::text);
  perform pg_temp.rec('No ids, or 2,001 ids, is refused (22023)',
    pg_temp.refused(pg_temp.send_ids('b', '{}'), '22023')
      and pg_temp.refused(pg_temp.send_ids('b', array_fill(v_ids[1], array[2001])), '22023'), '');
  r := pg_temp.send_ids('b', v_ids, repeat('x', 1001));
  perform pg_temp.rec('A note of 1,001 characters is refused (22023)', pg_temp.refused(r, '22023', '1000 characters'), r::text);
  r := pg_temp.send_list('b', pg_temp.id('d Salons'));
  perform pg_temp.rec('Someone else''s list is refused (P0002)', pg_temp.refused(r, 'P0002', 'List'), r::text);
  r := pg_temp.send_ids('b', array[pg_temp.id('a sold')]);
  perform pg_temp.rec('Only a sold lead: nothing to send (55000)', pg_temp.refused(r, '55000'), r::text);
  r := pg_temp.send_ids('b', array[pg_temp.id('d new'), pg_temp.id('c new')]);
  perform pg_temp.rec('Only other people''s leads: nothing to send (55000)', pg_temp.refused(r, '55000'), r::text);
  select count(*) into n from public.transfers;
  perform pg_temp.rec('None of that left a transfer', n = 0, n::text);
end $$;

-- ============================================================================
-- As A: the preview, then selected leads, one lead and a whole list
-- ============================================================================
do $$
declare r jsonb; begin
  r := pg_temp.try(format('select public.send_preview(p_list_id => %L)', pg_temp.id('a Salons')));
  perform pg_temp.rec('Preview of a list: sendable, sold, open deals, and what is due today or overdue, not tomorrow',
    r->'data' = '{"sendable": 11, "sold": 1, "sending": 0, "demo_awaiting": 1, "demo_sent": 2, "pending_payment": 1, "due": 3}'::jsonb, r::text);
  r := pg_temp.try(format('select public.send_preview(array[%L, %L, %L]::uuid[])', pg_temp.id('a awaiting'), pg_temp.id('a sold'), pg_temp.id('d new')));
  perform pg_temp.rec('Preview of ids: someone else''s lead isn''t counted',
    r->'data' @> '{"sendable": 1, "sold": 1, "sending": 0, "demo_awaiting": 1}'::jsonb, r::text);
  r := pg_temp.try(format('select public.send_preview(p_list_id => %L)', pg_temp.id('d Salons')));
  perform pg_temp.rec('Preview of someone else''s list is refused (P0002)', pg_temp.refused(r, 'P0002'), r::text);

  -- Two of A's own, one of them twice, a sold one, and one of D's.
  r := pg_temp.send_ids('b', array[pg_temp.id('a new'), pg_temp.id('a lost'), pg_temp.id('a lost'), pg_temp.id('a sold'), pg_temp.id('d new')], '  Good luck  ');
  insert into sent values ('selected', (r->'data'->>'transfer_id')::uuid);
  perform pg_temp.rec('Selected leads: 2 sent; the sold one, D''s and the repeated id are left out', r->'data'->>'lead_count' = '2', r::text);

  r := pg_temp.send_ids('b', array[pg_temp.id('a awaiting')]);
  insert into sent values ('single', (r->'data'->>'transfer_id')::uuid);
  perform pg_temp.rec('One lead: sent', r->'data'->>'lead_count' = '1', r::text);

  r := pg_temp.try(format('select public.send_preview(p_list_id => %L)', pg_temp.id('a Salons')));
  perform pg_temp.rec('Preview: 3 leads are now being sent, and don''t count as open deals',
    r->'data' @> '{"sendable": 8, "sold": 1, "sending": 3, "demo_awaiting": 0, "demo_sent": 2}'::jsonb, r::text);

  r := pg_temp.send_list('b', pg_temp.id('a Salons'), '');
  insert into sent values ('list', (r->'data'->>'transfer_id')::uuid);
  perform pg_temp.rec('A whole list: 8 sent; the sold one and the 3 being sent are left out', r->'data'->>'lead_count' = '8', r::text);

  r := pg_temp.send_list('b', pg_temp.id('a Salons'));
  perform pg_temp.rec('The same list again: nothing to send (55000)', pg_temp.refused(r, '55000'), r::text);
  r := pg_temp.send_ids('d', array[pg_temp.id('a new')]);
  perform pg_temp.rec('A lead that is being sent can''t be sent to someone else (55000)', pg_temp.refused(r, '55000'), r::text);
end $$;
reset role;

do $$
declare t public.transfers; n int; begin
  select * into t from public.transfers x where x.id = (select s.id from sent s where s.name = 'selected');
  perform pg_temp.rec('Selected: "Leads from rls_a", a trimmed note, no source list, the counts, pending',
    t.list_name = 'Leads from rls_a' and t.note = 'Good luck' and t.source_list_id is null and t.status = 'pending'
      and t.lead_count = 2 and t.status_counts = '{"new": 1, "lost": 1}' and t.from_user = pg_temp.uid('a')
      and t.to_user = pg_temp.uid('b') and t.responded_at is null, to_jsonb(t)::text);
  select * into t from public.transfers x where x.id = (select s.id from sent s where s.name = 'list');
  perform pg_temp.rec('List: its name, an empty note is null, the source list, the counts',
    t.list_name = 'Salons' and t.note is null and t.source_list_id = pg_temp.id('a Salons')
      and t.status_counts = '{"new": 1, "no_answer": 2, "call_later": 3, "demo_sent": 1, "pending_payment": 1}', to_jsonb(t)::text);
  select count(*) into n from public.leads l join sent s on s.id = l.pending_transfer_id where l.owner_id = pg_temp.uid('a');
  perform pg_temp.rec('11 of A''s leads are locked, and still A''s', n = 11, n::text);
  select count(*) into n from public.leads l join before_all b on b.id = l.id
  where (to_jsonb(l) - '{pending_transfer_id,updated_at}'::text[]) = (b.lead - '{pending_transfer_id,updated_at}'::text[])
    and (l.owner_id = pg_temp.uid('a') or l.pending_transfer_id is null);
  perform pg_temp.rec('Nothing else about any of the 56 leads has changed', n = 56, n::text);
end $$;

-- ============================================================================
-- Who sees what
-- ============================================================================
set local role authenticated;
select pg_temp.as_user('b');
do $$
declare n int; begin
  select count(*) into n from public.transfers t join sent s on s.id = t.id;
  perform pg_temp.rec('B (receiver): reads the 3 transfers', n = 3, n::text);
  select count(*) into n from public.leads l where l.owner_id = pg_temp.uid('a');
  perform pg_temp.rec('B (receiver): reads none of their leads', n = 0, n::text);
  select count(*) into n from public.lists l where l.owner_id = pg_temp.uid('a');
  perform pg_temp.rec('B (receiver): doesn''t see A''s list', n = 0, n::text);
end $$;
select pg_temp.as_user('d');
do $$
declare n int; begin
  select count(*) into n from public.transfers;
  perform pg_temp.rec('D (a third user): reads no transfer', n = 0, n::text);
end $$;
select pg_temp.as_user('c');
do $$
declare v text; n int; begin
  select string_agg(s.name, ', ' order by s.name) into v from public.transfers t join sent s on s.id = t.id;
  perform pg_temp.rec('Admin: reads the transfers with a lead they may see, not the one with only New and Lost', v = 'list, single', v);
  select count(*) into n from public.leads l
    join public.transfers t on t.id = l.pending_transfer_id join public.profiles p on p.id = t.to_user
    where l.owner_id = pg_temp.uid('a') and p.username = 'rls_b';
  perform pg_temp.rec('Admin: every locked lead they see comes with its receiver', n = 4, n::text);
end $$;

-- ============================================================================
-- The admin sends: only their own leads, though they can read callers' deals
-- ============================================================================
do $$
declare r jsonb; begin
  r := pg_temp.try(format('select public.send_preview(array[%L, %L]::uuid[])', pg_temp.id('c awaiting'), pg_temp.id('d awaiting')));
  perform pg_temp.rec('Admin: the preview counts only their own leads', r->'data' @> '{"sendable": 1, "demo_awaiting": 1}'::jsonb, r::text);
  r := pg_temp.send_ids('b', array[pg_temp.id('d awaiting')]);
  perform pg_temp.rec('Admin: a caller''s lead can''t be sent (55000)', pg_temp.refused(r, '55000'), r::text);
  r := pg_temp.send_list('b', pg_temp.id('d Salons'));
  perform pg_temp.rec('Admin: a caller''s list can''t be sent (P0002)', pg_temp.refused(r, 'P0002'), r::text);
  r := pg_temp.try(format('select public.send_preview(p_list_id => %L)', pg_temp.id('c Salons')));
  perform pg_temp.rec('Admin: "due" goes by the admin''s own calendar', r->'data'->>'due' = '3', r::text);
  r := pg_temp.send_ids('d', array[pg_temp.id('c awaiting'), pg_temp.id('d awaiting'), pg_temp.id('c new')]);
  insert into sent values ('admin', (r->'data'->>'transfer_id')::uuid);
  perform pg_temp.rec('Admin: of a mix, only their own are sent', r->'data'->>'lead_count' = '2', r::text);
  r := pg_temp.cancel((select s.id from sent s where s.name = 'list'));
  perform pg_temp.rec('Admin: can''t cancel a caller''s transfer (P0002)', pg_temp.refused(r, 'P0002'), r::text);
  r := pg_temp.try(format('select public.set_lead_status(%L, ''lost'')', pg_temp.id('a pending')));
  perform pg_temp.rec('Admin: can''t set Lost on a caller''s locked lead (55000)', pg_temp.refused(r, '55000', 'pending transfer'), r::text);
  r := pg_temp.try(format('select public.mark_sold(%L, 500, 50, date ''2026-01-15'')', pg_temp.id('a pending')));
  perform pg_temp.rec('Admin: can''t sell a caller''s locked lead (55000)', pg_temp.refused(r, '55000', 'pending transfer'), r::text);
end $$;

-- ============================================================================
-- As A: locked leads can't change
-- ============================================================================
select pg_temp.as_user('a');
do $$
declare r jsonb; n int; v_gone uuid[]; begin
  r := pg_temp.try(format('select public.set_lead_status(%L, ''no_answer'')', pg_temp.id('a new')));
  perform pg_temp.rec('Locked: no status change (55000)', pg_temp.refused(r, '55000', 'pending transfer'), r::text);
  update public.leads set notes = 'changed' where id = pg_temp.id('a new');
  get diagnostics n = row_count;
  perform pg_temp.rec('Locked: no edit', n = 0, n::text);
  v_gone := public.delete_leads(array[pg_temp.id('a new'), pg_temp.id('a lost')]);
  perform pg_temp.rec('Locked: no delete', v_gone = '{}', v_gone::text);
  delete from public.lists where id = pg_temp.id('a Salons');
  get diagnostics n = row_count;
  perform pg_temp.rec('Locked: the list can''t be deleted', n = 0, n::text);
  r := pg_temp.try(format('select public.merge_lists(array[%L, %L]::uuid[], ''Merged'')', pg_temp.id('a Salons'), pg_temp.id('a Small')));
  perform pg_temp.rec('Locked: the list can''t be merged (55000)', pg_temp.refused(r, '55000'), r::text);
  r := pg_temp.try(format(
    'select public.import_leads(jsonb_build_object(''mode'', ''existing'', ''list_id'', %L::text), ''x.csv'', ''[{"company": "x"}]'', ''[]'', 1)',
    pg_temp.id('a Salons')));
  perform pg_temp.rec('Locked: no import into the list (55000)', pg_temp.refused(r, '55000'), r::text);
  update public.lists set name = 'Salons, renamed' where id = pg_temp.id('a Salons');
  get diagnostics n = row_count;
  select count(*) + n into n from public.transfers t join sent s on s.id = t.id where s.name = 'list' and t.list_name = 'Salons';
  perform pg_temp.rec('The list can be renamed; the transfer keeps the name it was sent with', n = 2, n::text);
end $$;

-- ============================================================================
-- Cancel
-- ============================================================================
select pg_temp.as_user('b');
select pg_temp.rec('B (receiver): can''t cancel (P0002)',
  pg_temp.refused(pg_temp.cancel((select s.id from sent s where s.name = 'list')), 'P0002'));
select pg_temp.as_user('d');
select pg_temp.rec('D (a third user): can''t cancel (P0002)',
  pg_temp.refused(pg_temp.cancel((select s.id from sent s where s.name = 'list')), 'P0002'));
select pg_temp.as_user('a');
do $$
declare r jsonb; n int; m int; v_list uuid := (select s.id from sent s where s.name = 'list'); begin
  perform pg_temp.rec('An unknown transfer can''t be cancelled (P0002)', pg_temp.refused(pg_temp.cancel(gen_random_uuid()), 'P0002'), '');
  r := pg_temp.cancel(v_list);
  perform pg_temp.rec('A (sender): cancels the list', r->>'ok' = 'true', r::text);
  select count(*) into n from public.leads l where l.pending_transfer_id = v_list;
  select count(*) into m from public.leads l where l.owner_id = pg_temp.uid('a') and l.pending_transfer_id is not null;
  perform pg_temp.rec('Its leads are unlocked, those of the other transfers aren''t', n = 0 and m = 3, n || ' ' || m);
  select count(*) into n from public.transfers t where t.id = v_list and t.status = 'cancelled' and t.responded_at = now();
  perform pg_temp.rec('The transfer is cancelled since now', n = 1, '');
  r := pg_temp.cancel(v_list);
  perform pg_temp.rec('A second time is refused (55000 transfer_cancelled)', pg_temp.refused(r, '55000', 'transfer_cancelled'), r::text);
  r := pg_temp.try(format('select public.set_lead_status(%L, ''no_answer'')', pg_temp.id('a new 2')));
  perform pg_temp.rec('An unlocked lead can be called again', r->>'ok' = 'true', r::text);
end $$;
reset role;

update public.transfers set status = 'declined' where id = (select s.id from sent s where s.name = 'single');
set local role authenticated;
do $$
declare r jsonb := pg_temp.cancel((select s.id from sent s where s.name = 'single')); begin
  perform pg_temp.rec('An answered transfer can''t be cancelled (55000 transfer_answered)', pg_temp.refused(r, '55000', 'transfer_answered'), r::text);
end $$;
reset role;
update public.transfers set status = 'pending' where id = (select s.id from sent s where s.name = 'single');

-- ============================================================================
-- Deactivation cancels both ways
-- Waiting now: A → B (selected, single), C → D (admin). Added: D → A, D → C, B → D.
-- ============================================================================
set local role authenticated;
select pg_temp.as_user('d');
insert into sent select 'd to a', (pg_temp.send_list('a', pg_temp.id('d Small'))->'data'->>'transfer_id')::uuid;
insert into sent select 'd to c', (pg_temp.send_ids('c', array[pg_temp.id('d new')])->'data'->>'transfer_id')::uuid;
select pg_temp.as_user('b');
insert into sent select 'b to d', (pg_temp.send_list('d', pg_temp.id('b Salons'))->'data'->>'transfer_id')::uuid;

select pg_temp.as_user('c');
do $$
declare r jsonb; begin
  r := pg_temp.try(format('select public.deactivate_user(%L, ''move'')::text', pg_temp.uid('a')));
  perform pg_temp.rec('A is deactivated with Move while transfers wait', r->>'ok' = 'true', r::text);
end $$;
reset role;
do $$
declare v text; n int; begin
  select string_agg(s.name, ', ' order by s.name) into v from public.transfers t join sent s on s.id = t.id
  where t.status = 'cancelled' and s.name <> 'list';
  perform pg_temp.rec('Move: A''s transfers are cancelled, sent and received, and no others', v = 'd to a, selected, single', v);
  select count(*) into n from public.leads l join before_all b on b.id = l.id
  where b.lead->>'owner_id' = pg_temp.uid('a')::text and l.owner_id = pg_temp.uid('c') and l.pending_transfer_id is null;
  perform pg_temp.rec('Move: all of A''s 14 leads are the admin''s, and unlocked', n = 14, n::text);
  select count(*) into n from public.leads l where l.list_id = pg_temp.id('d Small') and l.pending_transfer_id is null and l.owner_id = pg_temp.uid('d');
  perform pg_temp.rec('Move: what D was sending to A is unlocked and still D''s', n = 2, n::text);
end $$;

set local role authenticated;
do $$
declare r jsonb; begin
  r := pg_temp.try(format('select public.deactivate_user(%L, ''delete'')::text', pg_temp.uid('b')));
  perform pg_temp.rec('B is deactivated with Delete while a whole list waits', r->>'ok' = 'true', r::text);
end $$;
reset role;
do $$
declare n int; m int; v text; begin
  select string_agg(s.name, ', ' order by s.name) into v from public.transfers t join sent s on s.id = t.id where t.status = 'pending';
  perform pg_temp.rec('Delete: B''s transfer is cancelled; only those of C and D still wait', v = 'admin, d to c', v);
  select count(*) into n from public.leads l where l.owner_id = pg_temp.uid('b');
  select count(*) into m from public.transfers t join sent s on s.id = t.id where s.name = 'b to d' and t.source_list_id is null;
  perform pg_temp.rec('Delete: B''s leads are gone, and the transfer stays without its list', n = 0 and m = 1, n || ' ' || m);
  select count(*) into n from public.leads l join public.transfers t on t.id = l.pending_transfer_id where t.status <> 'pending';
  perform pg_temp.rec('No lead is locked by a transfer that has ended', n = 0, n::text);
end $$;

-- ---- report -----------------------------------------------------------------
-- The SQL editor shows only the last statement, so the report is raised as an
-- error. That also aborts the transaction, so nothing is ever saved.
reset role;
do $$
declare r text;
begin
  select string_agg(case when ok then 'PASS  ' else 'FAIL  ' end || test || '  [' || detail || ']', E'\n' order by n)
    into r from results;
  raise exception E'RLS RESULTS (rolled back):\n%', r;
end $$;
