-- M6 task 2: checks for `respond_transfer`: accept, decline, and what moves.
-- Apply supabase/migrations/20261214110000_respond_transfer.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved. It creates fake users,
-- impersonates them with `set local role authenticated` + `request.jwt.claims`,
-- and reports one PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.
--
-- The users:
--   A  caller, Pacific/Pago_Pago (UTC-11): the sender
--   B  caller, Pacific/Kiritimati (UTC+14): the receiver, 25 hours ahead of A
--   C  admin
--   D  caller: has nothing to do with the transfers
--   E  deactivated caller, with a transfer still waiting
--
-- Only the rows of these users are checked, so the real data doesn't matter.

begin;

create temp table results (n int generated always as identity, test text, ok boolean, detail text);
grant all on results to public;
-- Transfer ids, and the lists made by accepting them, by name.
create temp table sent (name text primary key, id uuid, list_id uuid);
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

create temp table ids (name text primary key, id uuid not null default gen_random_uuid());
grant all on ids to public;
create function pg_temp.id(p_name text)
returns uuid language sql as $$ select i.id from ids i where i.name = p_name; $$;
create function pg_temp.sent_id(p_name text)
returns uuid language sql as $$ select s.id from sent s where s.name = p_name; $$;

-- Sends as the current user and remembers the transfer under a name.
create function pg_temp.send_list(p_name text, p_to text, p_list uuid, p_note text default null)
returns void language sql as $$
  insert into sent (name, id)
  select p_name, (public.send_leads(pg_temp.uid(p_to), p_list_id => p_list, p_note => p_note)->>'transfer_id')::uuid;
$$;
create function pg_temp.send_ids(p_name text, p_to text, p_ids uuid[], p_note text default null)
returns void language sql as $$
  insert into sent (name, id)
  select p_name, (public.send_leads(pg_temp.uid(p_to), p_lead_ids => p_ids, p_note => p_note)->>'transfer_id')::uuid;
$$;
create function pg_temp.respond(p_id uuid, p_accept boolean, p_target uuid default null)
returns jsonb language sql as $$
  select pg_temp.try(format('select public.respond_transfer(%L, %L, %L)', p_id, p_accept, p_target));
$$;

-- ---- users and their data, as postgres ----------------------------------------
insert into auth.users (id, aud, role, email)
select pg_temp.uid(u), 'authenticated', 'authenticated', 'rls-' || u || '@test.invalid'
from unnest(array['a', 'b', 'c', 'd', 'e']) u;
update public.profiles set username = 'rls_a', timezone = 'Pacific/Pago_Pago' where id = pg_temp.uid('a');
update public.profiles set username = 'rls_b', timezone = 'Pacific/Kiritimati' where id = pg_temp.uid('b');
update public.profiles set username = 'rls_c', role = 'admin' where id = pg_temp.uid('c');
update public.profiles set username = 'rls_d' where id = pg_temp.uid('d');
update public.profiles set username = 'rls_e' where id = pg_temp.uid('e');

-- A's lists: "Full" empties, "Sold" keeps a sold lead, "Grown" gets a new lead
-- while it waits, "Mixed" and "Part" are sent lead by lead, "Declined" is
-- declined, and the leads of "Gone" are deleted while it waits.
insert into ids (name)
select 'a ' || l from unnest(array['Full', 'Sold', 'Grown', 'Mixed', 'Declined', 'Gone', 'Part']) l
union all select 'b Own' union all select 'd Own';
insert into public.lists (id, owner_id, name) select i.id, pg_temp.uid(left(i.name, 1)), substr(i.name, 3) from ids i;

create temp table kinds (kind text, status public.lead_status, callback_days int, due_days int, reason public.lost_reason);
insert into kinds values
  ('new', 'new', null, null, null),
  ('callback', 'call_later', 2, null, null),
  ('awaiting', 'demo_awaiting', null, null, null),
  ('demo sent', 'demo_sent', null, 2, null),
  ('overdue', 'no_answer', null, -4, null),
  ('pending', 'pending_payment', null, null, null),
  ('lost', 'lost', null, null, 'too_expensive'),
  ('sold', 'sold', null, null, null);

create temp table lead_plan (name text primary key, list text, kind text);
insert into lead_plan
select 'a ' || l.list || ' ' || k.kind, 'a ' || l.list, k.kind
from unnest(array['Full', 'Mixed', 'Declined']) l (list) cross join kinds k where k.kind <> 'sold'
union all
select 'a ' || l.list || ' ' || k.kind, 'a ' || l.list, k.kind
from unnest(array['Sold', 'Grown', 'Gone', 'Part']) l (list) cross join kinds k where k.kind in ('new', 'callback')
union all select 'a Sold sold', 'a Sold', 'sold'
union all select 'b Own new', 'b Own', 'new'
union all select 'd Own new', 'd Own', 'new';
insert into ids (name) select name from lead_plan;

insert into public.leads
  (id, list_id, owner_id, company, phone, phone_normalized, owner_name, email, working_hours, status, callback_at, demo_channel,
   demo_contact, demo_link, demo_note, demo_sent_at, agreed_price, lost_reason, follow_up_at, call_count, last_call_at,
   last_call_status, notes, created_at)
select pg_temp.id(p.name), l.id, l.owner_id, 'RLS ' || p.name, '099 123 4567', '+385991234567', 'Ana', 'ana@test.invalid',
  '{"mon": [["08:00", "20:00"]]}', k.status,
  now() + k.callback_days * interval '1 day', 'email', 'x@test.invalid', 'https://demo.test/x', 'A demo', now() - interval '2 days',
  500, k.reason, ((now() at time zone o.timezone)::date + k.due_days)::timestamp at time zone o.timezone,
  3, now() - interval '1 day', 'no_answer', 'A note', now() - interval '5 days' + row_number() over (order by p.name) * interval '1 second'
from lead_plan p
join kinds k on k.kind = p.kind
join public.lists l on l.id = pg_temp.id(p.list)
join public.profiles o on o.id = l.owner_id;

-- One call of A per lead (30), and an import record per list of A.
insert into public.status_changes (lead_id, company, actor_id, from_status, to_status, is_dial, previous, created_at)
select l.id, l.company, l.owner_id, 'new', 'no_answer', true, '{}', now() - interval '1 day'
from public.leads l where l.owner_id = pg_temp.uid('a');
insert into public.imports (owner_id, list_id, file_name, total_rows, imported_count, duplicate_count, invalid_count, skipped_rows)
select l.owner_id, l.id, 'rls-' || l.name || '.csv', 1, 0, 0, 1, '[{"row": 2, "reason": "no_phone", "data": {"name": "x"}}]'
from public.lists l where l.owner_id = pg_temp.uid('a');

create temp table before_all as select l.id, to_jsonb(l) as lead from public.leads l join ids i on i.id = l.id;
grant select on before_all to public;

-- Everything about a lead except where it is and its lock. `follow_up_at` is checked by day.
create function pg_temp.same_lead(p_now jsonb, p_before jsonb)
returns boolean language sql immutable as $$
  select (p_now - '{list_id,owner_id,pending_transfer_id,follow_up_at,updated_at}'::text[])
    = (p_before - '{list_id,owner_id,pending_transfer_id,follow_up_at,updated_at}'::text[]);
$$;

-- ---- A sends ------------------------------------------------------------------
set local role authenticated;
select pg_temp.as_user('a');
select pg_temp.send_list('full', 'b', pg_temp.id('a Full'), 'Start with the restaurants');
select pg_temp.send_list('sold', 'b', pg_temp.id('a Sold'));
select pg_temp.send_list('grown', 'b', pg_temp.id('a Grown'));
select pg_temp.send_list('declined', 'b', pg_temp.id('a Declined'));
select pg_temp.send_list('gone', 'b', pg_temp.id('a Gone'));
select pg_temp.send_ids('to new', 'b', array[pg_temp.id('a Mixed new'), pg_temp.id('a Mixed demo sent')], 'Two leads');
select pg_temp.send_ids('to own', 'b', array[pg_temp.id('a Mixed callback'), pg_temp.id('a Mixed overdue')], 'Two more');
select pg_temp.send_ids('cancelled', 'b', array[pg_temp.id('a Mixed lost')]);
select pg_temp.send_ids('part', 'b', array[pg_temp.id('a Part new'), pg_temp.id('a Part callback')]);
select pg_temp.send_ids('to e', 'e', array[pg_temp.id('a Mixed awaiting')]);
select public.cancel_transfer(pg_temp.sent_id('cancelled'));
-- The sender renames one list and adds a lead to another while they wait.
update public.lists set name = 'Full, renamed' where id = pg_temp.id('a Full');
insert into public.leads (list_id, owner_id, company, phone) values (pg_temp.id('a Grown'), pg_temp.uid('a'), 'RLS added', '099 1');
reset role;

-- What a delete at the very moment of sending does: locked leads go with it.
delete from public.lists where id = pg_temp.id('a Gone');
delete from public.leads where id = pg_temp.id('a Part new');
-- E was deactivated without deactivate_user, so the transfer still waits.
update public.profiles set is_active = false, deactivated_at = now() where id = pg_temp.uid('e');

-- ============================================================================
-- Who can't answer, and bad calls
-- ============================================================================
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare r jsonb := pg_temp.try('select public.respond_transfer(gen_random_uuid(), true)'); begin
  perform pg_temp.rec('anon can''t execute respond_transfer', r->>'message' like 'permission denied%', r::text);
end $$;
reset role;

set local role authenticated;
do $$
declare v_user text; r jsonb; s jsonb; begin
  foreach v_user in array array['a', 'c', 'd'] loop
    perform pg_temp.as_user(v_user);
    r := pg_temp.respond(pg_temp.sent_id('full'), true);
    s := pg_temp.respond(pg_temp.sent_id('full'), false);
    perform pg_temp.rec(case v_user when 'a' then 'A (sender)' when 'c' then 'The admin' else 'D (a third user)' end
      || ' can''t accept or decline (P0002)', pg_temp.refused(r, 'P0002', 'Transfer') and pg_temp.refused(s, 'P0002', 'Transfer'), r::text || s::text);
  end loop;
  perform pg_temp.as_user('e');
  r := pg_temp.respond(pg_temp.sent_id('to e'), true);
  perform pg_temp.rec('An inactive receiver can''t answer (42501)', pg_temp.refused(r, '42501'), r::text);

  perform pg_temp.as_user('b');
  r := pg_temp.respond(gen_random_uuid(), true);
  perform pg_temp.rec('An unknown transfer is refused (P0002)', pg_temp.refused(r, 'P0002', 'Transfer'), r::text);
  r := pg_temp.respond(pg_temp.sent_id('full'), null);
  perform pg_temp.rec('Neither accept nor decline is refused (22023)', pg_temp.refused(r, '22023'), r::text);
  r := pg_temp.respond(pg_temp.sent_id('full'), true, pg_temp.id('b Own'));
  perform pg_temp.rec('A whole list into an existing list is refused (22023)', pg_temp.refused(r, '22023', 'new list'), r::text);
  r := pg_temp.respond(pg_temp.sent_id('to own'), true, pg_temp.id('d Own'));
  perform pg_temp.rec('Into a third user''s list is refused (P0002 List)', pg_temp.refused(r, 'P0002', 'List'), r::text);
  r := pg_temp.respond(pg_temp.sent_id('to own'), true, pg_temp.id('a Mixed'));
  perform pg_temp.rec('Into the sender''s own list is refused (P0002 List)', pg_temp.refused(r, 'P0002', 'List'), r::text);
  r := pg_temp.respond(pg_temp.sent_id('to own'), true, gen_random_uuid());
  perform pg_temp.rec('Into a list that doesn''t exist is refused (P0002 List)', pg_temp.refused(r, 'P0002', 'List'), r::text);
  r := pg_temp.respond(pg_temp.sent_id('cancelled'), true);
  s := pg_temp.respond(pg_temp.sent_id('cancelled'), false);
  perform pg_temp.rec('A cancelled transfer can''t be accepted or declined (55000 transfer_cancelled)',
    pg_temp.refused(r, '55000', 'transfer_cancelled') and pg_temp.refused(s, '55000', 'transfer_cancelled'), r::text || s::text);
end $$;
reset role;
do $$
declare n int; m int; begin
  select count(*) into n from public.leads l where l.owner_id = pg_temp.uid('b');
  select count(*) into m from public.transfers t join sent s on s.id = t.id where t.status = 'pending';
  perform pg_temp.rec('None of that moved a lead or answered a transfer', n = 1 and m = 9, n || ' ' || m);
end $$;

-- ============================================================================
-- Accept: a whole list that empties
-- ============================================================================
set local role authenticated;
select pg_temp.as_user('b');
do $$
declare r jsonb; s jsonb; begin
  r := pg_temp.respond(pg_temp.sent_id('full'), true);
  update sent set list_id = (r->'data'->>'list_id')::uuid where name = 'full';
  perform pg_temp.rec('Whole list: accepted, 7 leads moved', r->'data'->>'lead_count' = '7' and r->'data'->>'list_id' is not null, r::text);
  r := pg_temp.respond(pg_temp.sent_id('full'), true);
  s := pg_temp.respond(pg_temp.sent_id('full'), false);
  perform pg_temp.rec('Whole list: a second answer is refused (55000 transfer_answered)',
    pg_temp.refused(r, '55000', 'transfer_answered') and pg_temp.refused(s, '55000', 'transfer_answered'), r::text || s::text);
end $$;
reset role;
do $$
declare l public.lists; t public.transfers; n int; m int; v text; begin
  select x.* into l from public.lists x join sent s on s.list_id = x.id where s.name = 'full';
  perform pg_temp.rec('Whole list: the new list is B''s, with the name it was sent with, "Sent by" A, the note and the transfer',
    l.owner_id = pg_temp.uid('b') and l.name = 'Full' and l.source = 'transfer' and l.sent_by = pg_temp.uid('a')
      and l.note = 'Start with the restaurants' and l.transfer_id = pg_temp.sent_id('full'), to_jsonb(l)::text);
  select * into t from public.transfers x where x.id = pg_temp.sent_id('full');
  perform pg_temp.rec('Whole list: the transfer is accepted since now, and keeps its count',
    t.status = 'accepted' and t.responded_at = now() and t.lead_count = 7 and t.source_list_id is null, to_jsonb(t)::text);
  select count(*) filter (where pg_temp.same_lead(to_jsonb(d), b.lead)),
      string_agg(d.company, ', ') filter (where not pg_temp.same_lead(to_jsonb(d), b.lead))
    into n, v
  from public.leads d join before_all b on b.id = d.id
  where d.list_id = l.id and d.owner_id = pg_temp.uid('b') and d.pending_transfer_id is null;
  perform pg_temp.rec('Whole list: all 7 leads are B''s and unlocked, and every other field is as it was', n = 7, coalesce(v, n::text));

  -- The day by the old owner's calendar, and the start of it by the new one's.
  select count(*) into n from public.leads d join before_all b on b.id = d.id
  where d.list_id = l.id and b.lead->>'follow_up_at' is not null
    and d.follow_up_at at time zone 'Pacific/Kiritimati'
      = ((b.lead->>'follow_up_at')::timestamptz at time zone 'Pacific/Pago_Pago')::date::timestamp
    and d.follow_up_at = (b.lead->>'follow_up_at')::timestamptz - interval '25 hours';
  select count(*) into m from public.leads d where d.list_id = l.id and d.follow_up_at is not null;
  perform pg_temp.rec('Follow-ups: both keep their day, from its start in B''s timezone (25 hours earlier)', n = 2 and m = 2, n || ' ' || m);

  select count(*) into n from public.lists x where x.id = pg_temp.id('a Full');
  select count(*) into m from public.imports i where i.file_name = 'rls-Full.csv' and i.owner_id = pg_temp.uid('b') and i.list_id = l.id;
  perform pg_temp.rec('Whole list: A''s empty list is gone, and its import record is B''s, on the new list', n = 0 and m = 1, n || ' ' || m);
end $$;

-- ============================================================================
-- Accept: a whole list that keeps a lead
-- ============================================================================
set local role authenticated;
do $$
declare r jsonb; begin
  r := pg_temp.respond(pg_temp.sent_id('sold'), true);
  update sent set list_id = (r->'data'->>'list_id')::uuid where name = 'sold';
  perform pg_temp.rec('List with a sold lead: the other 2 moved', r->'data'->>'lead_count' = '2', r::text);
  r := pg_temp.respond(pg_temp.sent_id('grown'), true);
  update sent set list_id = (r->'data'->>'list_id')::uuid where name = 'grown';
  perform pg_temp.rec('List that got a new lead while it waited: the 2 that were sent moved', r->'data'->>'lead_count' = '2', r::text);
end $$;
reset role;
do $$
declare v text; n int; begin
  select string_agg(d.company, ', ' order by d.company) into v from public.leads d
  where d.list_id in (pg_temp.id('a Sold'), pg_temp.id('a Grown')) and d.owner_id = pg_temp.uid('a') and d.pending_transfer_id is null;
  perform pg_temp.rec('Both old lists stay with A: one with the sold lead, one with the new one', v in ('RLS a Sold sold, RLS added', 'RLS added, RLS a Sold sold'), v);
  select count(*) into n from public.imports i
  where i.owner_id = pg_temp.uid('a') and i.file_name in ('rls-Sold.csv', 'rls-Grown.csv') and i.list_id in (pg_temp.id('a Sold'), pg_temp.id('a Grown'));
  perform pg_temp.rec('... and so do their import records', n = 2, n::text);
end $$;

-- ============================================================================
-- Accept: selected leads
-- ============================================================================
set local role authenticated;
do $$
declare r jsonb; begin
  r := pg_temp.respond(pg_temp.sent_id('to new'), true);
  update sent set list_id = (r->'data'->>'list_id')::uuid where name = 'to new';
  perform pg_temp.rec('Selected leads into a new list: 2 moved', r->'data'->>'lead_count' = '2', r::text);
  r := pg_temp.respond(pg_temp.sent_id('to own'), true, pg_temp.id('b Own'));
  perform pg_temp.rec('Selected leads into B''s own list: 2 moved, and it returns that list',
    r->'data'->>'lead_count' = '2' and r->'data'->>'list_id' = pg_temp.id('b Own')::text, r::text);
end $$;
reset role;
do $$
declare l public.lists; n int; m int; begin
  select x.* into l from public.lists x join sent s on s.list_id = x.id where s.name = 'to new';
  perform pg_temp.rec('New list: "Leads from rls_a", "Sent by" A, with the note',
    l.name = 'Leads from rls_a' and l.sent_by = pg_temp.uid('a') and l.note = 'Two leads' and l.source = 'transfer'
      and l.owner_id = pg_temp.uid('b'), to_jsonb(l)::text);
  select * into l from public.lists x where x.id = pg_temp.id('b Own');
  select count(*) into n from public.leads d where d.list_id = l.id and d.owner_id = pg_temp.uid('b');
  perform pg_temp.rec('Own list: 3 leads now, and no "Sent by", note or transfer',
    n = 3 and l.sent_by is null and l.note is null and l.transfer_id is null and l.source = 'manual' and l.name = 'Own', n || to_jsonb(l)::text);
  select count(*) into n from public.leads d join before_all b on b.id = d.id
  where d.id in (pg_temp.id('a Mixed new'), pg_temp.id('a Mixed demo sent'), pg_temp.id('a Mixed callback'), pg_temp.id('a Mixed overdue'))
    and d.owner_id = pg_temp.uid('b') and d.pending_transfer_id is null and pg_temp.same_lead(to_jsonb(d), b.lead)
    and (d.follow_up_at is null or d.follow_up_at at time zone 'Pacific/Kiritimati'
      = ((b.lead->>'follow_up_at')::timestamptz at time zone 'Pacific/Pago_Pago')::date::timestamp);
  perform pg_temp.rec('All 4 kept every other field, and the follow-ups their day', n = 4, n::text);
  select count(*) into n from public.leads d where d.list_id = pg_temp.id('a Mixed') and d.owner_id = pg_temp.uid('a');
  select count(*) into m from public.imports i
  where i.file_name = 'rls-Mixed.csv' and i.owner_id = pg_temp.uid('a') and i.list_id = pg_temp.id('a Mixed');
  perform pg_temp.rec('A''s list stays with its other 3 leads and its import record', n = 3 and m = 1, n || ' ' || m);
end $$;

-- Only a whole list that was sent as one goes away when it is empty.
set local role authenticated;
select pg_temp.as_user('a');
select pg_temp.send_ids('last', 'b', array(select d.id from public.leads d where d.list_id = pg_temp.id('a Grown')));
select pg_temp.as_user('b');
do $$
declare r jsonb := pg_temp.respond(pg_temp.sent_id('last'), true); begin
  perform pg_temp.rec('The last lead of a list, sent on its own: moved', r->'data'->>'lead_count' = '1', r::text);
end $$;
reset role;
do $$
declare n int; m int; begin
  select count(*) into n from public.lists l where l.id = pg_temp.id('a Grown') and l.owner_id = pg_temp.uid('a');
  select count(*) into m from public.leads d where d.list_id = pg_temp.id('a Grown');
  perform pg_temp.rec('... and the empty list stays with A', n = 1 and m = 0, n || ' ' || m);
end $$;

-- ============================================================================
-- Leads that were deleted at the moment of sending
-- ============================================================================
set local role authenticated;
do $$
declare r jsonb; begin
  r := pg_temp.respond(pg_temp.sent_id('part'), true);
  perform pg_temp.rec('One of 2 leads is gone: the other one moves, and the count says 1', r->'data'->>'lead_count' = '1', r::text);
  r := pg_temp.respond(pg_temp.sent_id('gone'), true);
  perform pg_temp.rec('All leads are gone: no error, nothing moves, and no list is returned',
    r->>'ok' = 'true' and r->'data'->>'lead_count' = '0' and r->'data'->>'list_id' is null, r::text);
end $$;
reset role;
do $$
declare n int; v text; begin
  select count(*) into n from public.lists l where l.transfer_id = pg_temp.sent_id('gone');
  select t.status::text into v from public.transfers t where t.id = pg_temp.sent_id('gone');
  perform pg_temp.rec('... no list is made, and the transfer is closed as cancelled', n = 0 and v = 'cancelled', n || ' ' || v);
end $$;

-- ============================================================================
-- Decline
-- ============================================================================
set local role authenticated;
do $$
declare r jsonb; begin
  r := pg_temp.respond(pg_temp.sent_id('declined'), false);
  perform pg_temp.rec('Decline: works, and returns nothing', r->>'ok' = 'true' and r->>'data' is null, r::text);
  r := pg_temp.respond(pg_temp.sent_id('declined'), true);
  perform pg_temp.rec('Decline: it can''t be accepted afterwards (55000 transfer_answered)', pg_temp.refused(r, '55000', 'transfer_answered'), r::text);
end $$;
reset role;
do $$
declare n int; m int; begin
  select count(*) into n from public.leads d join before_all b on b.id = d.id
  where d.list_id = pg_temp.id('a Declined') and to_jsonb(d) - 'updated_at' = b.lead - 'updated_at';
  select count(*) into m from public.lists l where l.transfer_id = pg_temp.sent_id('declined');
  perform pg_temp.rec('Decline: all 7 leads are exactly as they were, with A, and no list was made', n = 7 and m = 0, n || ' ' || m);
  select count(*) into n from public.transfers t where t.id = pg_temp.sent_id('declined') and t.status = 'declined' and t.responded_at = now();
  perform pg_temp.rec('Decline: the transfer is declined since now', n = 1, n::text);
end $$;

-- ============================================================================
-- Afterwards: who sees and calls the leads
-- ============================================================================
set local role authenticated;
select pg_temp.as_user('a');
do $$
declare n int; m int; r jsonb; begin
  select count(*) into n from public.leads d where d.id in (select i.id from ids i where i.name like 'a Full %');
  perform pg_temp.rec('A (sender): can''t read the moved leads any more', n = 0, n::text);
  select count(*) into n from public.status_changes c where c.actor_id = pg_temp.uid('a') and c.is_dial;
  select count(*) into m from public.status_changes c where c.lead_id = pg_temp.id('a Full new');
  perform pg_temp.rec('A (sender): all 30 calls are still A''s, also those of the moved and deleted leads', n = 30 and m = 1, n || ' ' || m);
  r := pg_temp.try(format('select public.set_lead_status(%L, ''no_answer'')', pg_temp.id('a Full new')));
  perform pg_temp.rec('A (sender): can''t call a moved lead (P0002)', pg_temp.refused(r, 'P0002'), r::text);
  r := pg_temp.try(format('select public.set_lead_status(%L, ''no_answer'')', pg_temp.id('a Declined new')));
  perform pg_temp.rec('A (sender): can call a declined lead again', r->>'ok' = 'true', r::text);
  r := pg_temp.try(format('select public.cancel_transfer(%L)::text', pg_temp.sent_id('full')));
  perform pg_temp.rec('A (sender): can''t cancel an accepted transfer (55000 transfer_answered)', pg_temp.refused(r, '55000', 'transfer_answered'), r::text);
end $$;

select pg_temp.as_user('b');
do $$
declare n int; r jsonb; begin
  select count(*) into n from public.leads d join sent s on s.list_id = d.list_id where s.name = 'full';
  perform pg_temp.rec('B (receiver): reads the 7 leads of the new list', n = 7, n::text);
  select count(*) into n from public.imports i where i.file_name = 'rls-Full.csv';
  perform pg_temp.rec('B (receiver): reads the import record with the skipped rows', n = 1, n::text);
  r := pg_temp.try(format('select public.set_lead_status(%L, ''no_answer'')', pg_temp.id('a Full new')));
  perform pg_temp.rec('B (receiver): can call a moved lead; it has 4 calls now', r->'data'->'lead'->>'call_count' = '4', r::text);
  select count(*) into n from public.status_changes c where c.lead_id = pg_temp.id('a Full new');
  perform pg_temp.rec('B (receiver): sees only their own call in the log', n = 1, n::text);
  r := pg_temp.try(format('select public.merge_lists(array[%L, %L]::uuid[], ''Merged'')',
    (select s.list_id from sent s where s.name = 'full'), pg_temp.id('b Own')));
  select count(*) into n from public.lists l where l.name = 'Merged' and l.sent_by is null and l.note is null and l.transfer_id is null;
  perform pg_temp.rec('B (receiver): merging the received list drops "Sent by" and the note', r->>'ok' = 'true' and n = 1, r::text);
end $$;

select pg_temp.as_user('c');
do $$
declare r jsonb := pg_temp.try(format('select public.mark_sold(%L, 900, 120, date ''2026-01-15'')', pg_temp.id('a Full pending'))); begin
  perform pg_temp.rec('The admin marks a moved lead as sold', r->>'ok' = 'true', r::text);
end $$;
reset role;
do $$
declare n int; m int; begin
  select count(*) into n from public.commissions c where c.user_id = pg_temp.uid('b') and c.amount = 120;
  select count(*) into m from public.commissions c where c.user_id = pg_temp.uid('a');
  perform pg_temp.rec('... and the commission is B''s, not A''s', n = 1 and m = 0, n || ' ' || m);
end $$;

-- B sends a lead back: accepting is final, but a new transfer works.
set local role authenticated;
select pg_temp.as_user('b');
select pg_temp.send_ids('back', 'a', array[pg_temp.id('a Mixed demo sent')]);
select pg_temp.as_user('a');
do $$
declare r jsonb := pg_temp.respond(pg_temp.sent_id('back'), true, pg_temp.id('a Mixed')); begin
  perform pg_temp.rec('B sends a lead back, and A accepts it into the list it came from', r->'data'->>'lead_count' = '1', r::text);
end $$;
reset role;
do $$
declare n int; begin
  select count(*) into n from public.leads d join before_all b on b.id = d.id
  where d.id = pg_temp.id('a Mixed demo sent') and to_jsonb(d) - 'updated_at' = b.lead - 'updated_at';
  perform pg_temp.rec('... and it is exactly as it was, with its follow-up at the first instant again', n = 1, n::text);
  select count(*) into n from public.leads d join public.transfers t on t.id = d.pending_transfer_id where t.status <> 'pending';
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
