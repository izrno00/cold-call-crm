-- M5 task 3: checks for the admin's picks on callers' leads in `set_lead_status`
-- (Demo sent and Lost, from the queue), their Undo, and that a caller's own picks
-- work as before.
-- Apply supabase/migrations/20261213110000_admin_queue.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved. It creates fake users,
-- impersonates them with `set local role authenticated` + `request.jwt.claims`,
-- and reports one PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.
--
-- The users:
--   A  caller, Europe/Zagreb
--   B  caller
--   C  admin, Pacific/Kiritimati (UTC+14), so a follow-up in the admin's timezone
--      instead of the lead owner's shows
--   D  deactivated caller
--   E  deactivated admin

begin;

create temp table results (n int generated always as identity, test text, ok boolean, detail text);
grant all on results to public;
create temp table ids (name text primary key, id uuid);
grant all on ids to public;

-- ---- helpers (temp schema; they run as whoever calls them) -------------------
create function pg_temp.rec(p_test text, p_ok boolean, p_detail text default '')
returns void language sql as $$
  insert into results (test, ok, detail) values (p_test, coalesce(p_ok, false), left(p_detail, 300));
$$;

create function pg_temp.id(p_name text)
returns uuid language sql as $$ select id from ids where name = p_name; $$;

-- set_lead_status → { ok, data } or { ok:false, code, message }.
create function pg_temp.s(p_lead text, p_status public.lead_status, p_details jsonb default '{}'::jsonb)
returns jsonb language plpgsql as $$
begin
  return jsonb_build_object('ok', true, 'data', public.set_lead_status(pg_temp.id(p_lead), p_status, p_details));
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

-- Undo of what pg_temp.s returned.
create function pg_temp.u(r jsonb)
returns jsonb language plpgsql as $$
begin
  return jsonb_build_object('ok', true, 'data', public.undo_status_change((r->'data'->>'change_id')::bigint));
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.refused(r jsonb, p_code text, p_message text default '')
returns boolean language sql as $$
  select r->>'ok' = 'false' and r->>'code' = p_code and r->>'message' like '%' || p_message || '%';
$$;

create function pg_temp.as_user(p_digit text)
returns void language sql as $$
  select set_config('request.jwt.claims',
    format('{"sub":"00000000-0000-0000-0000-0000000000%s1","role":"authenticated"}', p_digit), true);
$$;

-- The start of the day `p_plus` days from today in a timezone, as follow-ups are stored.
create function pg_temp.day_start(p_tz text, p_plus int)
returns timestamptz language sql as $$
  select ((now() at time zone p_tz)::date + p_plus)::timestamp at time zone p_tz;
$$;

-- A lead as it is now, whoever asks, without updated_at (every write changes that).
create function pg_temp.lead(p_lead text)
returns jsonb language sql security definer as $$
  select to_jsonb(l) - 'updated_at' from public.leads l where l.id = (select id from pg_temp.ids where name = p_lead);
$$;

-- ---- users and leads, as postgres ----------------------------------------------
insert into auth.users (id, aud, role, email)
select ('00000000-0000-0000-0000-0000000000' || u || '1')::uuid, 'authenticated', 'authenticated', 'rls-' || u || '@test.invalid'
from unnest(array['a', 'b', 'c', 'd', 'e']) u;
update public.profiles set username = 'rls_a' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set username = 'rls_b' where id = '00000000-0000-0000-0000-0000000000b1';
update public.profiles set username = 'rls_c', role = 'admin', timezone = 'Pacific/Kiritimati'
  where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set username = 'rls_d', is_active = false, deactivated_at = now()
  where id = '00000000-0000-0000-0000-0000000000d1';
update public.profiles set username = 'rls_e', role = 'admin', is_active = false, deactivated_at = now()
  where id = '00000000-0000-0000-0000-0000000000e1';

insert into public.lists (id, owner_id, name)
select ('00000000-0000-0000-0000-0000000010' || u || '1')::uuid, ('00000000-0000-0000-0000-0000000000' || u || '1')::uuid, 'RLS ' || u
from unnest(array['a', 'b', 'c', 'd']) u;

-- The same leads for A, B, C and D: one in every status, one kept open by a No
-- answer after its demo, and one in a pending transfer. "a new", "c lost", …
insert into ids
select u || ' ' || k, gen_random_uuid()
from unnest(array['a', 'b', 'c', 'd']) u
cross join unnest(array['new', 'no_answer', 'call_later', 'demo_awaiting', 'demo_sent', 'pending_payment', 'lost', 'sold',
  'follow_up', 'locked']) k;

-- What "in a pending transfer" refers to (a foreign key since M6).
insert into public.transfers (id, from_user, to_user, list_name, lead_count, status_counts) values
  ('00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'RLS transfer', 1, '{"new": 1}');

insert into public.leads
  (id, list_id, owner_id, company, status, status_changed_at, callback_at, demo_channel, demo_contact, demo_link,
   demo_note, demo_sent_at, agreed_price, lost_reason, follow_up_at, call_count, last_call_at, last_call_status,
   notes, pending_transfer_id)
select i.id, ('00000000-0000-0000-0000-0000000010' || u || '1')::uuid, ('00000000-0000-0000-0000-0000000000' || u || '1')::uuid,
  'RLS ' || i.name, s.status, now() - interval '1 day',
  case when s.status = 'call_later' then now() - interval '2 hours' end,
  case when k not in ('new', 'lost') then 'email'::public.demo_channel end,
  case when k not in ('new', 'lost') then 'x@test.invalid' end,
  case when k in ('demo_sent', 'follow_up') then 'https://demo.test/x' end,
  case when k in ('demo_sent', 'follow_up') then 'Look at the menu' end,
  case when k in ('demo_sent', 'follow_up') then now() - interval '3 days' end,
  case when k = 'pending_payment' then 1234.56 end,
  case when k = 'lost' then 'too_expensive'::public.lost_reason end,
  case when k in ('demo_sent', 'follow_up') then now() - interval '1 day' end,
  3, now() - interval '1 day', 'no_answer', 'The caller''s note',
  case when k = 'locked' then '00000000-0000-0000-0000-00000000fa01'::uuid end
from ids i
cross join lateral (select split_part(i.name, ' ', 1) as u, split_part(i.name, ' ', 2) as k) n
cross join lateral (
  select (case n.k when 'follow_up' then 'no_answer' when 'locked' then 'demo_awaiting' else n.k end)::public.lead_status as status
) s;

-- ============================================================================
-- As admin C: callers' leads in the queue
-- ============================================================================
set local role authenticated;
select pg_temp.as_user('c');

do $$
declare
  r jsonb; l jsonb; before jsonb; k text; bad text := ''; n int;
  open_kinds constant text[] := array['demo_awaiting', 'demo_sent', 'pending_payment', 'follow_up'];
begin
  -- Reading: the queue's leads of every caller, and nothing else of theirs.
  select count(*) into n from public.leads l join ids i on i.id = l.id where i.name ~ '^[ab] '
    and i.name !~ ' (demo_awaiting|demo_sent|pending_payment|follow_up|locked|sold)$';
  perform pg_temp.rec('C: reads no New, No answer, Call later or Lost lead of a caller', n = 0, 'rows: ' || n);
  select count(*) into n from public.leads l join ids i on i.id = l.id
    where i.name ~ '^[ab] ' and l.status in ('demo_awaiting', 'pending_payment');
  perform pg_temp.rec('C: reads the callers'' Demo awaiting and Pending payment leads', n = 6, 'rows: ' || n);
  select count(*) into n from public.leads l join ids i on i.id = l.id where i.name ~ '^[ab] ' and l.follow_up_at is not null;
  perform pg_temp.rec('C: reads the callers'' open follow-ups, also after a No answer', n = 4, 'rows: ' || n);

  -- Lost, and its Undo.
  foreach k in array open_kinds loop
    before := pg_temp.lead('a ' || k);
    r := pg_temp.s('a ' || k, 'lost', '{"lost_reason":"too_expensive"}');
    l := pg_temp.lead('a ' || k);
    if not coalesce(r->>'ok' = 'true' and l->>'status' = 'lost' and l->>'lost_reason' = 'too_expensive'
      and l->>'follow_up_at' is null and l->'call_count' = before->'call_count'
      and l->'last_call_at' = before->'last_call_at' and l->'last_call_status' = before->'last_call_status', false)
    then bad := bad || k || ' → ' || r::text || '; '; end if;
    if not exists (
      select 1 from public.status_changes c where c.id = (r->'data'->>'change_id')::bigint and not c.is_dial
        and c.actor_id = '00000000-0000-0000-0000-0000000000c1' and c.to_status = 'lost' and c.lost_reason = 'too_expensive'
    ) then bad := bad || k || ': log row; '; end if;
    r := pg_temp.u(r);
    if not coalesce(r->>'ok' = 'true' and pg_temp.lead('a ' || k) = before, false)
    then bad := bad || k || ' undo → ' || r::text || '; '; end if;
  end loop;
  perform pg_temp.rec('C: Lost works on a caller''s lead in the queue, isn''t a dial, and Undo puts everything back', bad = '', bad);

  r := pg_temp.s('b demo_awaiting', 'lost');
  perform pg_temp.rec('C: Lost without a reason works', r->>'ok' = 'true' and r->'data'->'lead'->>'lost_reason' is null, r::text);
  r := pg_temp.u(r);
  r := pg_temp.s('b demo_awaiting', 'lost', '{"lost_reason":"bad luck"}');
  perform pg_temp.rec('C: an unknown reason is refused (22023)', pg_temp.refused(r, '22023'), r::text);

  -- Demo sent, and its Undo.
  bad := '';
  foreach k in array open_kinds loop
    before := pg_temp.lead('a ' || k);
    r := pg_temp.s('a ' || k, 'demo_sent', '{"demo_link":"https://demo.test/new","demo_note":"Second version"}');
    l := pg_temp.lead('a ' || k);
    if not coalesce(r->>'ok' = 'true' and l->>'status' = 'demo_sent' and l->>'demo_link' = 'https://demo.test/new'
      and l->>'demo_note' = 'Second version' and (l->>'demo_sent_at')::timestamptz = now()
      and (l->>'follow_up_at')::timestamptz = pg_temp.day_start('Europe/Zagreb', 2)
      and l->'call_count' = before->'call_count' and l->'last_call_at' = before->'last_call_at', false)
    then bad := bad || k || ' → ' || r::text || '; '; end if;
    r := pg_temp.u(r);
    if not coalesce(r->>'ok' = 'true' and pg_temp.lead('a ' || k) = before, false)
    then bad := bad || k || ' undo → ' || r::text || '; '; end if;
  end loop;
  perform pg_temp.rec('C: Demo sent works there (again too), with the follow-up in the caller''s timezone, and so does Undo', bad = '', bad);

  -- A lead the caller has moved on from.
  bad := '';
  foreach k in array array['new', 'no_answer', 'call_later', 'lost'] loop
    before := pg_temp.lead('a ' || k);
    r := pg_temp.s('a ' || k, 'lost');
    if not pg_temp.refused(r, '55000', 'The caller has changed this lead') then bad := bad || k || ' lost → ' || r::text || '; '; end if;
    r := pg_temp.s('a ' || k, 'demo_sent', '{"demo_link":"https://demo.test/new"}');
    if not pg_temp.refused(r, '55000', 'The caller has changed this lead') then bad := bad || k || ' demo_sent → ' || r::text || '; '; end if;
    if pg_temp.lead('a ' || k) is distinct from before then bad := bad || k || ' changed; '; end if;
  end loop;
  perform pg_temp.rec('C: both are refused on a caller''s lead outside the queue (55000), which stays as it was', bad = '', bad);

  r := pg_temp.s('a sold', 'lost');
  perform pg_temp.rec('C: a sold lead can''t be changed (55000)', pg_temp.refused(r, '55000', 'sold'), r::text);
  r := pg_temp.s('a locked', 'lost');
  perform pg_temp.rec('C: a lead in a pending transfer can''t be changed (55000)', pg_temp.refused(r, '55000', 'pending transfer'), r::text);

  -- Every other status stays the caller's.
  bad := '';
  foreach k in array array['new', 'no_answer', 'call_later', 'demo_awaiting', 'pending_payment', 'sold'] loop
    r := pg_temp.s('a demo_awaiting', k::public.lead_status, jsonb_build_object('callback_at', now() + interval '1 day',
      'demo_channel', 'email', 'demo_contact', 'y@test.invalid', 'agreed_price', 5));
    if not pg_temp.refused(r, '42501') then bad := bad || k || ' → ' || r::text || '; '; end if;
  end loop;
  perform pg_temp.rec('C: can''t set any other status on a caller''s lead (42501)', bad = '', bad);

  -- The caller's note and contact details.
  bad := '';
  foreach k in array array['lost', 'demo_sent'] loop
    r := pg_temp.s('b pending_payment', k::public.lead_status, jsonb_build_object('demo_link', 'https://demo.test/b',
      'notes', 'The admin was here', 'email', 'new@test.invalid', 'facebook_url', 'https://facebook.com/new',
      'instagram_url', 'https://instagram.com/new'));
    l := pg_temp.lead('b pending_payment');
    if not coalesce(r->>'ok' = 'true' and l->>'notes' = 'The caller''s note' and l->>'email' is null
      and l->>'facebook_url' is null and l->>'instagram_url' is null, false) then bad := bad || k || ' → ' || l::text || '; '; end if;
    r := pg_temp.u(r);
  end loop;
  perform pg_temp.rec('C: a note or contact detail sent along for a caller''s lead is ignored', bad = '', bad);
  r := pg_temp.s('b pending_payment', 'lost', jsonb_build_object('notes', '', 'email', repeat('x', 600)));
  perform pg_temp.rec('C: …also a blank note and a detail that is too long',
    r->>'ok' = 'true' and pg_temp.lead('b pending_payment')->>'notes' = 'The caller''s note', r::text);
  r := pg_temp.u(r);

  -- The admin's own leads, as before.
  r := pg_temp.s('c new', 'lost', '{"lost_reason":"wrong_number","notes":"My note","email":"mine@test.invalid"}');
  l := pg_temp.lead('c new');
  perform pg_temp.rec('C: Lost on an own New lead works, is a dial, and saves the note and the email',
    r->>'ok' = 'true' and l->>'status' = 'lost' and l->>'call_count' = '4' and l->>'last_call_status' = 'lost'
      and l->>'notes' = 'My note' and l->>'email' = 'mine@test.invalid', l::text);
  r := pg_temp.s('c no_answer', 'demo_sent', '{"demo_link":"https://demo.test/c"}');
  l := pg_temp.lead('c no_answer');
  perform pg_temp.rec('C: Demo sent on an own lead works from any status, in the admin''s timezone',
    r->>'ok' = 'true' and (l->>'follow_up_at')::timestamptz = pg_temp.day_start('Pacific/Kiritimati', 2)
      and l->>'call_count' = '3', r::text);

  -- For A and B below: B's demo is sent, and A's lead is lost.
  r := pg_temp.s('b demo_awaiting', 'demo_sent', '{"demo_link":"https://demo.test/b","demo_note":"Show the menu"}');
  r := pg_temp.s('a demo_awaiting', 'lost', '{"lost_reason":"not_interested"}');
  perform set_config('m5t3.change', r->'data'->>'change_id', true);
end $$;

-- ============================================================================
-- As the callers
-- ============================================================================
select pg_temp.as_user('b');
do $$
declare r jsonb; l public.leads; begin
  select * into l from public.leads where id = pg_temp.id('b demo_awaiting');
  perform pg_temp.rec('B: sees the demo link, the admin''s note and the follow-up',
    l.status = 'demo_sent' and l.demo_link = 'https://demo.test/b' and l.demo_note = 'Show the menu'
      and l.follow_up_at = pg_temp.day_start('Europe/Zagreb', 2) and l.call_count = 3, to_jsonb(l)::text);
  r := pg_temp.s('b demo_awaiting', 'call_later', jsonb_build_object('callback_at', now() + interval '1 day'));
  perform pg_temp.rec('B: moves that lead on', r->>'ok' = 'true', r::text);
end $$;

select pg_temp.as_user('c');
do $$
declare r jsonb; begin
  r := pg_temp.s('b demo_awaiting', 'lost');
  perform pg_temp.rec('C: …and the admin''s page, now out of date, can''t change it (55000)',
    pg_temp.refused(r, '55000', 'The caller has changed this lead'), r::text);
end $$;

select pg_temp.as_user('a');
do $$
declare r jsonb; l jsonb; k text; bad text := ''; n int; begin
  l := pg_temp.lead('a demo_awaiting');
  select count(*) into n from public.status_changes c
    where c.lead_id = pg_temp.id('a demo_awaiting') and (c.is_dial or c.actor_id = auth.uid());
  perform pg_temp.rec('A: the admin''s Lost left their dials and calls alone',
    l->>'status' = 'lost' and l->>'call_count' = '3' and l->>'last_call_status' = 'no_answer' and n = 0, l::text);
  r := pg_temp.u(jsonb_build_object('data', jsonb_build_object('change_id', current_setting('m5t3.change'))));
  perform pg_temp.rec('A: can''t undo the admin''s change (P0002)', pg_temp.refused(r, 'P0002', 'undo_not_found'), r::text);

  -- Their own picks, as before.
  foreach k in array array['new', 'no_answer', 'call_later', 'demo_awaiting', 'demo_sent', 'pending_payment', 'lost', 'follow_up'] loop
    r := pg_temp.s('a ' || k, 'lost', '{"lost_reason":"has_someone","notes":"Called twice"}');
    l := pg_temp.lead('a ' || k);
    if not coalesce(r->>'ok' = 'true' and l->>'status' = 'lost' and l->>'lost_reason' = 'has_someone'
      and l->>'call_count' = '4' and l->>'notes' = 'Called twice', false) then bad := bad || k || ' → ' || r::text || '; '; end if;
  end loop;
  perform pg_temp.rec('A: Lost on an own lead works from every status, is a dial and saves the note', bad = '', bad);
  r := pg_temp.s('a new', 'demo_awaiting', '{"demo_channel":"email","demo_contact":"a@test.invalid","email":"a@test.invalid"}');
  l := pg_temp.lead('a new');
  perform pg_temp.rec('A: Demo awaiting saves the contact, also to the lead''s empty email',
    r->>'ok' = 'true' and l->>'demo_contact' = 'a@test.invalid' and l->>'email' = 'a@test.invalid' and l->>'call_count' = '5', r::text);
  r := pg_temp.s('a new', 'demo_sent', '{"demo_link":"https://demo.test/a"}');
  perform pg_temp.rec('A: can''t set Demo sent (42501)', pg_temp.refused(r, '42501'), r::text);

  bad := '';
  foreach k in array array['b demo_sent', 'b pending_payment', 'c demo_awaiting'] loop
    r := pg_temp.s(k, 'lost');
    if not pg_temp.refused(r, 'P0002') then bad := bad || k || ' → ' || r::text || '; '; end if;
  end loop;
  perform pg_temp.rec('A: someone else''s lead doesn''t exist for them (P0002)', bad = '', bad);
end $$;

-- ============================================================================
-- Refused: deactivated users, anon
-- ============================================================================
select pg_temp.as_user('d');
do $$
declare r jsonb := pg_temp.s('d demo_awaiting', 'lost'); begin
  perform pg_temp.rec('D (inactive caller): can''t change even an own lead (42501)', pg_temp.refused(r, '42501'), r::text);
end $$;
select pg_temp.as_user('e');
do $$
declare r jsonb := pg_temp.s('b demo_sent', 'lost'); n int; begin
  perform pg_temp.rec('E (inactive admin): can''t mark a lead Lost (42501)', pg_temp.refused(r, '42501'), r::text);
  select count(*) into n from public.leads l join ids i on i.id = l.id;
  perform pg_temp.rec('E (inactive admin): reads no leads', n = 0, 'rows: ' || n);
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare r jsonb := pg_temp.s('b demo_sent', 'lost'); begin
  perform pg_temp.rec('anon: can''t call it (42501)', pg_temp.refused(r, '42501', 'permission denied'), r::text);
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
