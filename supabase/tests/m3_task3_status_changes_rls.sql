-- M3 task 3: checks for `status_changes`, `set_lead_status` and `undo_status_change`.
-- Apply supabase/migrations/20261212120000_status_changes.sql and
-- 20261213110000_admin_queue.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved. It creates fake users
-- (caller A, caller B, admin C, inactive caller D), impersonates them with
-- `set local role authenticated` + `request.jwt.claims`, and reports one
-- PASS/FAIL line per check in the error message at the end. Every line should
-- be PASS.
--
-- Note: now() is the same for the whole transaction, so "15 seconds old" is
-- tested by moving a log row's created_at back, as postgres.

begin;

create temp table results (test text, ok boolean, detail text);
grant all on results to public;
create temp table ids (name text primary key, id bigint);
grant all on ids to public;

-- ---- helpers (temp schema; they run as whoever calls them) -------------------
create function pg_temp.rec(p_test text, p_ok boolean, p_detail text default '')
returns void language sql as $$
  insert into results values (p_test, coalesce(p_ok, false), left(p_detail, 300));
$$;

-- Calls set_lead_status and returns { ok, data } or { ok:false, code, message }.
create function pg_temp.s(p_lead uuid, p_status public.lead_status, p_details jsonb default '{}'::jsonb)
returns jsonb language plpgsql as $$
begin
  return jsonb_build_object('ok', true, 'data', public.set_lead_status(p_lead, p_status, p_details));
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.u(p_change bigint)
returns jsonb language plpgsql as $$
begin
  return jsonb_build_object('ok', true, 'data', public.undo_status_change(p_change));
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

-- The call failed with this SQLSTATE (and, if given, this message).
create function pg_temp.refused(r jsonb, p_code text, p_msg text default null)
returns boolean language sql as $$
  select r->>'ok' = 'false' and r->>'code' = p_code and (p_msg is null or r->>'message' ilike '%' || p_msg || '%');
$$;

-- The start of the day `p_plus` days from today in a timezone, as the function stores follow-ups.
create function pg_temp.day_start(p_tz text, p_plus int)
returns timestamptz language sql as $$
  select ((now() at time zone p_tz)::date + p_plus)::timestamp at time zone p_tz;
$$;

-- ---- setup, as postgres ---------------------------------------------------
insert into auth.users (id, aud, role, email) values
  ('00000000-0000-0000-0000-0000000000a1', 'authenticated', 'authenticated', 'rls-a@test.invalid'),
  ('00000000-0000-0000-0000-0000000000b1', 'authenticated', 'authenticated', 'rls-b@test.invalid'),
  ('00000000-0000-0000-0000-0000000000c1', 'authenticated', 'authenticated', 'rls-c@test.invalid'),
  ('00000000-0000-0000-0000-0000000000d1', 'authenticated', 'authenticated', 'rls-d@test.invalid');
update public.profiles set username = 'rls_a' where id = '00000000-0000-0000-0000-0000000000a1';
update public.profiles set username = 'rls_b' where id = '00000000-0000-0000-0000-0000000000b1';
-- The admin lives far from Zagreb, so a follow-up that uses the wrong timezone shows.
update public.profiles set username = 'rls_c', role = 'admin', timezone = 'Pacific/Kiritimati'
  where id = '00000000-0000-0000-0000-0000000000c1';
update public.profiles set username = 'rls_d', is_active = false where id = '00000000-0000-0000-0000-0000000000d1';

insert into public.lists (id, owner_id, name) values
  ('00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A list'),
  ('00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000b1', 'B list'),
  ('00000000-0000-0000-0000-000000001005', '00000000-0000-0000-0000-0000000000c1', 'C list'),
  ('00000000-0000-0000-0000-000000001006', '00000000-0000-0000-0000-0000000000d1', 'D list');

-- What "in a pending transfer" refers to (a foreign key since M6).
insert into public.transfers (id, from_user, to_user, list_name, lead_count, status_counts) values
  ('00000000-0000-0000-0000-00000000fa01', '00000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000b1', 'RLS transfer', 1, '{"new": 1}');

insert into public.leads (id, list_id, owner_id, company, phone, phone_normalized, status, demo_channel, demo_contact, demo_link, follow_up_at, pending_transfer_id, email) values
  -- A's leads
  ('00000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A new 1', '099 111 0001', '+385991110001', 'new', null, null, null, null, null, null),
  ('00000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A new 2', '099 111 0002', '+385991110002', 'new', null, null, null, null, null, null),
  ('00000000-0000-0000-0000-00000000e003', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A new 3', '099 111 0003', '+385991110003', 'new', null, null, null, null, null, null),
  ('00000000-0000-0000-0000-00000000e004', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A locked', '099 111 0004', '+385991110004', 'new', null, null, null, null, '00000000-0000-0000-0000-00000000fa01', null),
  ('00000000-0000-0000-0000-00000000e005', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A sold', '099 111 0005', '+385991110005', 'sold', null, null, null, null, null, null),
  ('00000000-0000-0000-0000-00000000e006', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A demo sent, overdue', '099 111 0006', '+385991110006', 'demo_sent', null, null, 'https://demo.test/a6', pg_temp.day_start('Europe/Zagreb', -1), null, null),
  ('00000000-0000-0000-0000-00000000e007', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A demo sent, due later', '099 111 0007', '+385991110007', 'demo_sent', null, null, 'https://demo.test/a7', pg_temp.day_start('Europe/Zagreb', 2), null, null),
  ('00000000-0000-0000-0000-00000000e008', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A demo sent, tomorrow', '099 111 0008', '+385991110008', 'demo_sent', null, null, 'https://demo.test/a8', pg_temp.day_start('Europe/Zagreb', 1), null, null),
  ('00000000-0000-0000-0000-00000000e009', '00000000-0000-0000-0000-000000001001', '00000000-0000-0000-0000-0000000000a1', 'A has email', '099 111 0009', '+385991110009', 'new', null, null, null, null, null, 'old@test.invalid'),
  -- B's leads
  ('00000000-0000-0000-0000-00000000e101', '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000b1', 'B new', '099 222 0001', '+385992220001', 'new', null, null, null, null, null, null),
  ('00000000-0000-0000-0000-00000000e102', '00000000-0000-0000-0000-000000001004', '00000000-0000-0000-0000-0000000000b1', 'B demo awaiting', '099 222 0002', '+385992220002', 'demo_awaiting', 'email', 'b@test.invalid', null, null, null, null),
  -- the admin's own leads
  ('00000000-0000-0000-0000-00000000e201', '00000000-0000-0000-0000-000000001005', '00000000-0000-0000-0000-0000000000c1', 'C new 1', '099 333 0001', '+385993330001', 'new', null, null, null, null, null, null),
  ('00000000-0000-0000-0000-00000000e202', '00000000-0000-0000-0000-000000001005', '00000000-0000-0000-0000-0000000000c1', 'C new 2', '099 333 0002', '+385993330002', 'new', null, null, null, null, null, null),
  -- the inactive user's lead
  ('00000000-0000-0000-0000-00000000e301', '00000000-0000-0000-0000-000000001006', '00000000-0000-0000-0000-0000000000d1', 'D new', '099 444 0001', '+385994440001', 'new', null, null, null, null, null, null);

-- ============================================================================
-- As caller A: the dial rules
-- ============================================================================
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

do $$
declare
  r jsonb; l jsonb; n int; c bigint;
  e001 constant uuid := '00000000-0000-0000-0000-00000000e001';
begin
  -- New → No answer is a dial.
  r := pg_temp.s(e001, 'no_answer');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: No answer on a New lead is a dial (status, call_count 1, last call)',
    r->>'ok' = 'true' and l->>'status' = 'no_answer' and (l->>'call_count')::int = 1
      and l->>'last_call_status' = 'no_answer' and l->>'last_call_at' is not null, r::text);
  c := (r->'data'->>'change_id')::bigint;
  select count(*) into n from public.status_changes
    where id = c and is_dial and from_status = 'new' and to_status = 'no_answer' and lead_id = e001 and company = 'A new 1';
  perform pg_temp.rec('A: the pick is logged (is_dial, from/to, company snapshot)', n = 1, 'rows: ' || n);

  -- The same status again is a second call.
  r := pg_temp.s(e001, 'no_answer');
  l := r->'data'->'lead';
  select count(*) into n from public.status_changes where lead_id = e001 and to_status = 'no_answer';
  perform pg_temp.rec('A: picking No answer twice counts two calls', (l->>'call_count')::int = 2 and n = 2,
    'call_count ' || (l->>'call_count') || ', log rows ' || n);

  -- Call later needs a future time.
  perform pg_temp.rec('A: Call later without a time fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'call_later'), '22023'), '');
  perform pg_temp.rec('A: Call later in the past fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'call_later', jsonb_build_object('callback_at', now() - interval '1 hour')), '22023', 'future'), '');
  perform pg_temp.rec('A: Call later right now fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'call_later', jsonb_build_object('callback_at', now())), '22023'), '');
  perform pg_temp.rec('A: Call later with garbage fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'call_later', '{"callback_at":"not a date"}'), '22023'), '');
  select count(*) into n from public.status_changes where lead_id = e001;
  perform pg_temp.rec('A: refused picks are not logged and not counted',
    n = 2 and (select call_count from public.leads where id = e001) = 2, 'log rows ' || n);

  r := pg_temp.s(e001, 'call_later', jsonb_build_object('callback_at', now() + interval '1 hour'));
  l := r->'data'->'lead';
  perform pg_temp.rec('A: Call later with a future time saves it and counts a call',
    r->>'ok' = 'true' and l->>'status' = 'call_later' and l->>'callback_at' is not null and (l->>'call_count')::int = 3, r::text);

  -- Leaving Call later clears the callback.
  r := pg_temp.s(e001, 'new');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: New is a dial too, and clears the callback time',
    r->>'ok' = 'true' and l->>'status' = 'new' and l->>'callback_at' is null and (l->>'call_count')::int = 4, r::text);
end $$;

-- Demo awaiting, Pending payment: required details, kept from before.
do $$
declare
  r jsonb; l jsonb;
  e001 constant uuid := '00000000-0000-0000-0000-00000000e001';
begin
  perform pg_temp.rec('A: Demo awaiting without channel and contact fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'demo_awaiting'), '22023'), '');
  perform pg_temp.rec('A: Demo awaiting with a channel only fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'demo_awaiting', '{"demo_channel":"email"}'), '22023'), '');
  perform pg_temp.rec('A: Demo awaiting with an unknown channel fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'demo_awaiting', '{"demo_channel":"pigeon","demo_contact":"x"}'), '22023'), '');
  perform pg_temp.rec('A: Demo awaiting with a blank contact fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'demo_awaiting', '{"demo_channel":"email","demo_contact":"   "}'), '22023'), '');

  r := pg_temp.s(e001, 'demo_awaiting',
    '{"demo_channel":"email","demo_contact":"ana@test.invalid","email":"ana@test.invalid"}');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: Demo awaiting saves channel and contact, and the new email to the lead',
    r->>'ok' = 'true' and l->>'status' = 'demo_awaiting' and l->>'demo_channel' = 'email'
      and l->>'demo_contact' = 'ana@test.invalid' and l->>'email' = 'ana@test.invalid', r::text);

  r := pg_temp.s(e001, 'demo_awaiting');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: the demo contact is kept from before when not sent again',
    r->>'ok' = 'true' and l->>'demo_contact' = 'ana@test.invalid' and l->>'demo_channel' = 'email', r::text);

  perform pg_temp.rec('A: Pending payment without a price fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'pending_payment'), '22023', 'price'), '');
  perform pg_temp.rec('A: Pending payment with price 0 fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'pending_payment', '{"agreed_price":0}'), '22023'), '');
  perform pg_temp.rec('A: Pending payment with a negative price fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'pending_payment', '{"agreed_price":-5}'), '22023'), '');
  perform pg_temp.rec('A: Pending payment with a price that is not a number fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'pending_payment', '{"agreed_price":"abc"}'), '22023'), '');
  perform pg_temp.rec('A: Pending payment with an absurd price fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'pending_payment', '{"agreed_price":1e12}'), '22023'), '');
  perform pg_temp.rec('A: Pending payment with price NaN fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'pending_payment', '{"agreed_price":"NaN"}'), '22023'), '');

  r := pg_temp.s(e001, 'pending_payment', '{"agreed_price":1200.5}');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: Pending payment saves the price and keeps the demo contact',
    r->>'ok' = 'true' and l->>'status' = 'pending_payment' and (l->>'agreed_price')::numeric = 1200.50
      and l->>'demo_contact' = 'ana@test.invalid', r::text);

  -- The price is kept after leaving Pending payment.
  r := pg_temp.s(e001, 'no_answer');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: the agreed price is kept when the status moves on',
    r->>'ok' = 'true' and (l->>'agreed_price')::numeric = 1200.50, r::text);
end $$;

-- Lost, and the roles' limits.
do $$
declare
  r jsonb; l jsonb;
  e001 constant uuid := '00000000-0000-0000-0000-00000000e001';
begin
  perform pg_temp.rec('A: Lost with an unknown reason fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'lost', '{"lost_reason":"because"}'), '22023'), '');
  r := pg_temp.s(e001, 'lost', '{"lost_reason":"too_expensive"}');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: Lost saves the reason', r->>'ok' = 'true' and l->>'lost_reason' = 'too_expensive', r::text);
  r := pg_temp.s(e001, 'lost');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: Lost without a reason (Skip) clears the old reason',
    r->>'ok' = 'true' and l->>'status' = 'lost' and l->>'lost_reason' is null, r::text);
  perform pg_temp.s(e001, 'lost', '{"lost_reason":"has_someone"}');
  r := pg_temp.s(e001, 'new');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: leaving Lost clears the reason', l->>'status' = 'new' and l->>'lost_reason' is null, r::text);

  perform pg_temp.rec('A: a caller cannot set Demo sent (42501)',
    pg_temp.refused(pg_temp.s(e001, 'demo_sent', '{"demo_link":"https://demo.test/x"}'), '42501'), '');
  perform pg_temp.rec('A: nobody sets Sold here, a caller included (42501)',
    pg_temp.refused(pg_temp.s(e001, 'sold'), '42501', 'mark_sold'), '');
  perform pg_temp.rec('A: a details value that is not an object fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'no_answer', '[1]'), '22023'), '');
  perform pg_temp.rec('A: a missing lead id fails (22023)',
    pg_temp.refused(pg_temp.s(null, 'no_answer'), '22023'), '');
end $$;

-- Notes and contact details saved with a pick.
do $$
declare
  r jsonb; l jsonb;
  e001 constant uuid := '00000000-0000-0000-0000-00000000e001';
  e009 constant uuid := '00000000-0000-0000-0000-00000000e009';
begin
  r := pg_temp.s(e001, 'no_answer', '{"notes":"  typed in the pop-up  ","email":"other@test.invalid","facebook_url":"https://facebook.com/a"}');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: a note typed with the pick replaces the lead''s note (trimmed)',
    l->>'notes' = 'typed in the pop-up', r::text);
  perform pg_temp.rec('A: a contact detail is saved only if the field was empty (email kept, Facebook saved)',
    l->>'email' = 'ana@test.invalid' and l->>'facebook_url' = 'https://facebook.com/a', r::text);

  r := pg_temp.s(e009, 'no_answer', '{"email":"new@test.invalid"}');
  perform pg_temp.rec('A: an existing email is not overwritten',
    r->'data'->'lead'->>'email' = 'old@test.invalid', r::text);

  r := pg_temp.s(e001, 'no_answer', '{"notes":""}');
  perform pg_temp.rec('A: an empty note clears the note', r->'data'->'lead'->>'notes' is null, r::text);
  perform pg_temp.s(e001, 'no_answer', '{"notes":"stays"}');
  r := pg_temp.s(e001, 'no_answer');
  perform pg_temp.rec('A: no notes key leaves the note alone',
    r->>'ok' = 'true' and r->'data'->'lead'->>'notes' = 'stays', r::text);

  perform pg_temp.rec('A: a note over 5000 characters fails (22023)',
    pg_temp.refused(pg_temp.s(e001, 'no_answer', jsonb_build_object('notes', repeat('x', 5001))), '22023'), '');
  r := pg_temp.s(e001, 'no_answer', jsonb_build_object('notes', repeat('x', 5000)));
  perform pg_temp.rec('A: a note of exactly 5000 characters is saved', r->>'ok' = 'true', left(r::text, 100));
end $$;

-- ============================================================================
-- Who can change which lead
-- ============================================================================
do $$
declare
  e101 constant uuid := '00000000-0000-0000-0000-00000000e101';
begin
  perform pg_temp.rec('A: B''s lead reads as missing (P0002)',
    pg_temp.refused(pg_temp.s(e101, 'no_answer'), 'P0002'), '');
  perform pg_temp.rec('A: a lead that doesn''t exist reads as missing (P0002)',
    pg_temp.refused(pg_temp.s(gen_random_uuid(), 'no_answer'), 'P0002'), '');
  perform pg_temp.rec('A: a lead in a pending transfer is refused (55000)',
    pg_temp.refused(pg_temp.s('00000000-0000-0000-0000-00000000e004', 'no_answer'), '55000', 'pending transfer'), '');
  perform pg_temp.rec('A: a Sold lead can''t be changed, not even by its owner (55000)',
    pg_temp.refused(pg_temp.s('00000000-0000-0000-0000-00000000e005', 'no_answer'), '55000', 'sold'), '');
  perform pg_temp.rec('A: can''t read B''s lead at all (RLS)',
    not exists (select 1 from public.leads where id = e101), '');
end $$;

-- ============================================================================
-- Follow-ups (owner A, timezone Europe/Zagreb)
-- ============================================================================
do $$
declare
  r jsonb; l jsonb; c bigint;
  e006 constant uuid := '00000000-0000-0000-0000-00000000e006';
  e007 constant uuid := '00000000-0000-0000-0000-00000000e007';
  e008 constant uuid := '00000000-0000-0000-0000-00000000e008';
  e009 constant uuid := '00000000-0000-0000-0000-00000000e009';
begin
  -- An overdue follow-up (yesterday) moves to tomorrow on No answer.
  r := pg_temp.s(e006, 'no_answer');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: No answer on an open follow-up moves it to tomorrow (start of day, owner''s timezone)',
    r->>'ok' = 'true' and (l->>'follow_up_at')::timestamptz = pg_temp.day_start('Europe/Zagreb', 1)
      and (l->>'call_count')::int = 1, r::text);
  insert into ids values ('e006', (r->'data'->>'change_id')::bigint);

  -- Undoing it brings the old follow-up back.
  r := pg_temp.u((select id from ids where name = 'e006'));
  l := r->'data';
  perform pg_temp.rec('A: Undo puts the earlier follow-up, status and counter back',
    r->>'ok' = 'true' and l->>'status' = 'demo_sent' and (l->>'follow_up_at')::timestamptz = pg_temp.day_start('Europe/Zagreb', -1)
      and (l->>'call_count')::int = 0 and l->>'last_call_at' is null, r::text);

  -- A follow-up that is already later stays.
  r := pg_temp.s(e007, 'no_answer');
  perform pg_temp.rec('A: No answer keeps a follow-up that is later than tomorrow',
    (r->'data'->'lead'->>'follow_up_at')::timestamptz = pg_temp.day_start('Europe/Zagreb', 2), r::text);

  -- Any other status clears it.
  r := pg_temp.s(e008, 'pending_payment', '{"demo_channel":"whatsapp","demo_contact":"099 111 0008","agreed_price":300}');
  l := r->'data'->'lead';
  perform pg_temp.rec('A: any other status clears the follow-up (Pending payment), keeping the demo link',
    r->>'ok' = 'true' and l->>'follow_up_at' is null and l->>'demo_link' = 'https://demo.test/a8', r::text);

  -- No answer doesn't create a follow-up.
  r := pg_temp.s(e009, 'no_answer');
  perform pg_temp.rec('A: No answer on a lead without a follow-up doesn''t create one',
    r->>'ok' = 'true' and r->'data'->'lead'->>'follow_up_at' is null, r::text);

  -- A caller can move a Demo sent lead.
  r := pg_temp.s(e006, 'call_later', jsonb_build_object('callback_at', now() + interval '2 days'));
  perform pg_temp.rec('A: Call later clears the follow-up',
    r->>'ok' = 'true' and r->'data'->'lead'->>'follow_up_at' is null and r->'data'->'lead'->>'status' = 'call_later', r::text);
end $$;

-- ============================================================================
-- Undo
-- ============================================================================
do $$
declare
  r jsonb; l jsonb; a bigint; b bigint;
  e003 constant uuid := '00000000-0000-0000-0000-00000000e003';
begin
  -- Undo restores the status and the count, but keeps the note typed with the pick.
  r := pg_temp.s(e003, 'no_answer', '{"notes":"kept after undo"}');
  a := (r->'data'->>'change_id')::bigint;
  r := pg_temp.u(a);
  l := r->'data';
  perform pg_temp.rec('A: Undo restores status and counter, and the log row is gone',
    r->>'ok' = 'true' and l->>'status' = 'new' and (l->>'call_count')::int = 0 and l->>'last_call_status' is null
      and not exists (select 1 from public.status_changes where id = a), r::text);
  perform pg_temp.rec('A: a note saved with the pick stays after Undo',
    l->>'notes' = 'kept after undo' and (select notes from public.leads where id = e003) = 'kept after undo', r::text);

  r := pg_temp.u(a);
  perform pg_temp.rec('A: undoing the same change twice fails (P0002 undo_not_found)',
    pg_temp.refused(r, 'P0002', 'undo_not_found'), r::text);

  -- Only the latest change can be undone.
  a := (pg_temp.s(e003, 'no_answer')->'data'->>'change_id')::bigint;
  b := (pg_temp.s(e003, 'new')->'data'->>'change_id')::bigint;
  r := pg_temp.u(a);
  perform pg_temp.rec('A: an older change can''t be undone while a newer one exists (55000 undo_superseded)',
    pg_temp.refused(r, '55000', 'undo_superseded'), r::text);
  r := pg_temp.u(b);
  perform pg_temp.rec('A: the latest can, and then the one before it', r->>'ok' = 'true' and (r->'data'->>'call_count')::int = 1, r::text);
  r := pg_temp.u(a);
  perform pg_temp.rec('A: ...which is then the latest', r->>'ok' = 'true' and (r->'data'->>'call_count')::int = 0 and r->'data'->>'status' = 'new', r::text);

  insert into ids values ('e003_old', (pg_temp.s(e003, 'no_answer')->'data'->>'change_id')::bigint);
end $$;

-- Too late: move the log row 20 seconds back (as postgres).
reset role;
update public.status_changes set created_at = now() - interval '20 seconds'
  where id = (select id from ids where name = 'e003_old');
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

do $$
declare
  r jsonb;
  e003 constant uuid := '00000000-0000-0000-0000-00000000e003';
begin
  r := pg_temp.u((select id from ids where name = 'e003_old'));
  perform pg_temp.rec('A: Undo after 15 seconds is refused (55000 undo_too_late)',
    pg_temp.refused(r, '55000', 'undo_too_late'), r::text);
  perform pg_temp.rec('A: ...and the lead keeps its status',
    (select status from public.leads where id = e003) = 'no_answer', '');
end $$;

reset role;
-- A change that is 14 seconds old can still be undone.
insert into public.status_changes (lead_id, company, actor_id, from_status, to_status, is_dial, previous, created_at)
select id, company, owner_id, 'new', status, true,
  jsonb_build_object('status', 'new', 'call_count', 0), now() - interval '14 seconds'
  from public.leads where id = '00000000-0000-0000-0000-00000000e003';
-- (the row above is newer than e003_old, so it is the latest on the lead)
update public.leads set status = 'no_answer', call_count = 5 where id = '00000000-0000-0000-0000-00000000e003';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

do $$
declare
  r jsonb;
  e003 constant uuid := '00000000-0000-0000-0000-00000000e003';
begin
  r := pg_temp.u((select max(id) from public.status_changes where lead_id = e003));
  perform pg_temp.rec('A: a 14-second-old change can be undone', r->>'ok' = 'true' and (r->'data'->>'call_count')::int = 0, r::text);
end $$;

-- Locked by a transfer; lead deleted.
do $$
declare
  r jsonb;
begin
  insert into ids values ('locked', (pg_temp.s('00000000-0000-0000-0000-00000000e003', 'no_answer')->'data'->>'change_id')::bigint);
  insert into ids values ('gone', (pg_temp.s('00000000-0000-0000-0000-00000000e002', 'no_answer', '{"notes":"x"}')->'data'->>'change_id')::bigint);
end $$;

reset role;
update public.leads set pending_transfer_id = '00000000-0000-0000-0000-00000000fa01' where id = '00000000-0000-0000-0000-00000000e003';
delete from public.leads where id = '00000000-0000-0000-0000-00000000e002';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

do $$
declare
  r jsonb; n int;
begin
  r := pg_temp.u((select id from ids where name = 'locked'));
  perform pg_temp.rec('A: Undo of a lead in a pending transfer is refused (55000 undo_locked)',
    pg_temp.refused(r, '55000', 'undo_locked'), r::text);
  r := pg_temp.u((select id from ids where name = 'gone'));
  perform pg_temp.rec('A: Undo after the lead was deleted is refused (55000 undo_lead_gone)',
    pg_temp.refused(r, '55000', 'undo_lead_gone'), r::text);
  select count(*) into n from public.status_changes
    where id = (select id from ids where name = 'gone') and lead_id is null and company = 'A new 2' and is_dial;
  perform pg_temp.rec('A: the call survives the lead''s deletion (lead_id null, company snapshot kept)', n = 1, 'rows: ' || n);
  r := pg_temp.u(-1);
  perform pg_temp.rec('A: Undo of an unknown change is refused (P0002)', pg_temp.refused(r, 'P0002', 'undo_not_found'), r::text);
  r := pg_temp.u(null);
  perform pg_temp.rec('A: Undo with no id fails (22023)', pg_temp.refused(r, '22023'), r::text);
end $$;

-- ============================================================================
-- As caller B: B can't undo A's change, sees only their own log
-- ============================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

do $$
declare
  r jsonb; n int;
begin
  select count(*) into n from public.status_changes;
  perform pg_temp.rec('B: sees no log rows yet', n = 0, 'rows: ' || n);
  r := pg_temp.s('00000000-0000-0000-0000-00000000e001', 'no_answer');
  perform pg_temp.rec('B: A''s lead reads as missing (P0002)', pg_temp.refused(r, 'P0002'), r::text);
  r := pg_temp.s('00000000-0000-0000-0000-00000000e101', 'no_answer');
  perform pg_temp.rec('B: own lead works', r->>'ok' = 'true', r::text);
  select count(*) into n from public.status_changes;
  perform pg_temp.rec('B: now sees exactly their own call', n = 1, 'rows: ' || n);
end $$;

-- The change id of A's latest call: B tries it by id, as the real attack would.
reset role;
insert into ids select 'a_latest', max(id) from public.status_changes where actor_id = '00000000-0000-0000-0000-0000000000a1';
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

do $$
declare
  r jsonb;
begin
  r := pg_temp.u((select id from ids where name = 'a_latest'));
  perform pg_temp.rec('B: Undo of A''s change by its id fails (P0002 undo_not_found)', pg_temp.refused(r, 'P0002', 'undo_not_found'), r::text);
end $$;

-- ============================================================================
-- As admin C (timezone Pacific/Kiritimati)
-- ============================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000c1","role":"authenticated"}', true);

do $$
declare
  r jsonb; l jsonb; n int; c bigint;
  e201 constant uuid := '00000000-0000-0000-0000-00000000e201';
  e202 constant uuid := '00000000-0000-0000-0000-00000000e202';
  e101 constant uuid := '00000000-0000-0000-0000-00000000e101';
  e102 constant uuid := '00000000-0000-0000-0000-00000000e102';
begin
  perform pg_temp.rec('Admin: Demo sent without a link fails (22023)',
    pg_temp.refused(pg_temp.s(e201, 'demo_sent'), '22023', 'link'), '');
  perform pg_temp.rec('Admin: a javascript: link is refused (22023)',
    pg_temp.refused(pg_temp.s(e201, 'demo_sent', '{"demo_link":"javascript:alert(1)"}'), '22023'), '');
  perform pg_temp.rec('Admin: an ftp: link is refused (22023)',
    pg_temp.refused(pg_temp.s(e201, 'demo_sent', '{"demo_link":"ftp://x.test/demo"}'), '22023'), '');
  perform pg_temp.rec('Admin: a link with spaces is refused (22023)',
    pg_temp.refused(pg_temp.s(e201, 'demo_sent', '{"demo_link":"https://demo.test/a b"}'), '22023'), '');

  r := pg_temp.s(e201, 'demo_sent', '{"demo_link":"https://demo.test/c","demo_note":"for the caller"}');
  l := r->'data'->'lead';
  c := (r->'data'->>'change_id')::bigint;
  perform pg_temp.rec('Admin: Demo sent on an own lead saves link, note and sent date',
    r->>'ok' = 'true' and l->>'status' = 'demo_sent' and l->>'demo_link' = 'https://demo.test/c'
      and l->>'demo_note' = 'for the caller' and l->>'demo_sent_at' is not null, r::text);
  perform pg_temp.rec('Admin: Demo sent is not a call (counter and last call unchanged)',
    (l->>'call_count')::int = 0 and l->>'last_call_at' is null and l->>'last_call_status' is null, r::text);
  perform pg_temp.rec('Admin: Demo sent sets the follow-up two days ahead, in the lead owner''s timezone',
    (l->>'follow_up_at')::timestamptz = pg_temp.day_start('Pacific/Kiritimati', 2), r::text);
  select count(*) into n from public.status_changes where id = c and not is_dial and to_status = 'demo_sent';
  perform pg_temp.rec('Admin: Demo sent is logged with is_dial = false', n = 1, 'rows: ' || n);

  -- Sending again keeps the link and replaces the note.
  r := pg_temp.s(e201, 'demo_sent');
  l := r->'data'->'lead';
  perform pg_temp.rec('Admin: Demo sent again keeps the link and clears the note',
    r->>'ok' = 'true' and l->>'demo_link' = 'https://demo.test/c' and l->>'demo_note' is null, r::text);

  -- Undo of a Demo sent.
  r := pg_temp.s(e202, 'demo_sent', '{"demo_link":"https://demo.test/c2"}');
  r := pg_temp.u((r->'data'->>'change_id')::bigint);
  l := r->'data';
  perform pg_temp.rec('Admin: Undo of Demo sent clears the link, the sent date and the follow-up',
    r->>'ok' = 'true' and l->>'status' = 'new' and l->>'demo_link' is null and l->>'demo_sent_at' is null and l->>'follow_up_at' is null, r::text);

  -- The admin's own picks of caller statuses are dials.
  r := pg_temp.s(e201, 'no_answer');
  l := r->'data'->'lead';
  perform pg_temp.rec('Admin: No answer on an own lead is a dial and keeps the follow-up',
    r->>'ok' = 'true' and (l->>'call_count')::int = 1
      and (l->>'follow_up_at')::timestamptz >= pg_temp.day_start('Pacific/Kiritimati', 1), r::text);
  r := pg_temp.s(e201, 'new');
  perform pg_temp.rec('Admin: New clears the follow-up', r->'data'->'lead'->>'follow_up_at' is null and (r->'data'->'lead'->>'call_count')::int = 2, r::text);

  perform pg_temp.rec('Admin: Sold is refused here too (42501)', pg_temp.refused(pg_temp.s(e201, 'sold'), '42501', 'mark_sold'), '');

  -- A caller's lead: Demo sent and, since M5 task 3, Lost, only while it is in
  -- the queue. m5_task3_admin_queue_rls.sql checks these rules in full.
  perform pg_temp.rec('Admin: No answer on a caller''s lead is refused (42501)',
    pg_temp.refused(pg_temp.s(e101, 'no_answer'), '42501'), '');
  perform pg_temp.rec('Admin: Lost on a caller''s lead outside the queue is refused (55000)',
    pg_temp.refused(pg_temp.s(e101, 'lost'), '55000', 'The caller has changed this lead'), '');
  perform pg_temp.rec('Admin: Demo sent on a caller''s lead outside the queue is refused (55000)',
    pg_temp.refused(pg_temp.s(e101, 'demo_sent', '{"demo_link":"https://demo.test/b"}'), '55000', 'The caller has changed this lead'), '');
  r := pg_temp.s(e102, 'demo_sent', '{"demo_link":"https://demo.test/b"}');
  l := r->'data'->'lead';
  perform pg_temp.rec('Admin: Demo sent on a caller''s lead works and isn''t a dial',
    r->>'ok' = 'true' and l->>'status' = 'demo_sent' and (l->>'call_count')::int = 0 and l->>'last_call_at' is null, r::text);
  perform pg_temp.rec('Admin: that follow-up is in the owner''s (Zagreb) timezone, not the admin''s',
    (l->>'follow_up_at')::timestamptz = pg_temp.day_start('Europe/Zagreb', 2), r::text);
  select count(*) into n from public.status_changes where lead_id = e102 and actor_id = '00000000-0000-0000-0000-0000000000c1' and not is_dial;
  perform pg_temp.rec('Admin: the log row belongs to the admin and is not a dial', n = 1, 'rows: ' || n);

  -- Sold and locked leads, for the admin as well.
  perform pg_temp.rec('Admin: a Sold lead can''t be changed (55000)',
    pg_temp.refused(pg_temp.s('00000000-0000-0000-0000-00000000e005', 'demo_sent', '{"demo_link":"https://demo.test/s"}'), '55000', 'sold'), '');
  perform pg_temp.rec('Admin: a lead in a pending transfer can''t be changed (55000)',
    pg_temp.refused(pg_temp.s('00000000-0000-0000-0000-00000000e004', 'demo_sent', '{"demo_link":"https://demo.test/s"}'), '55000', 'pending transfer'), '');

  -- The admin sees every log row.
  -- Count only this script's users: a real database holds other people's rows too.
  select count(distinct actor_id) into n from public.status_changes
    where actor_id in ('00000000-0000-0000-0000-0000000000a1',
                       '00000000-0000-0000-0000-0000000000b1',
                       '00000000-0000-0000-0000-0000000000c1');
  perform pg_temp.rec('Admin: sees the log of every user (A, B and the admin)', n = 3, 'test users seen: ' || n);
end $$;

-- ============================================================================
-- Back to B: a caller can move a Demo sent lead
-- ============================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000b1","role":"authenticated"}', true);

do $$
declare
  r jsonb; l jsonb;
begin
  r := pg_temp.s('00000000-0000-0000-0000-00000000e102', 'no_answer');
  l := r->'data'->'lead';
  perform pg_temp.rec('B: a caller can move a Demo sent lead; it is their call and the follow-up stays',
    r->>'ok' = 'true' and l->>'status' = 'no_answer' and (l->>'call_count')::int = 1
      and (l->>'follow_up_at')::timestamptz = pg_temp.day_start('Europe/Zagreb', 2), r::text);
end $$;

-- ============================================================================
-- The log: who reads it, nobody writes it directly
-- ============================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000a1","role":"authenticated"}', true);

do $$
declare
  n int; m int;
begin
  select count(*) into n from public.status_changes where actor_id = '00000000-0000-0000-0000-0000000000a1';
  select count(*) into m from public.status_changes where actor_id <> '00000000-0000-0000-0000-0000000000a1';
  perform pg_temp.rec('A: reads their own log and nobody else''s', n > 0 and m = 0, 'own: ' || n || ', others: ' || m);

  begin
    insert into public.status_changes (company, actor_id, from_status, to_status, is_dial, previous)
    values ('fake', '00000000-0000-0000-0000-0000000000a1', 'new', 'no_answer', true, '{}');
    perform pg_temp.rec('A: a direct insert is refused', false, 'insert succeeded');
  exception when others then
    perform pg_temp.rec('A: a direct insert is refused (42501)', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    update public.status_changes set is_dial = false where actor_id = '00000000-0000-0000-0000-0000000000a1';
    perform pg_temp.rec('A: a direct update is refused', false, 'update succeeded');
  exception when others then
    perform pg_temp.rec('A: a direct update is refused (42501)', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    delete from public.status_changes where actor_id = '00000000-0000-0000-0000-0000000000a1';
    perform pg_temp.rec('A: a direct delete is refused', false, 'delete succeeded');
  exception when others then
    perform pg_temp.rec('A: a direct delete is refused (42501)', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    update public.leads set status = 'lost', call_count = 99 where id = '00000000-0000-0000-0000-00000000e001';
    perform pg_temp.rec('A: a direct update of status and counter is refused', false, 'update succeeded');
  exception when others then
    perform pg_temp.rec('A: a direct update of status and counter is refused (42501)', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
end $$;

-- ============================================================================
-- An inactive user, and anon
-- ============================================================================
reset role;
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000d1","role":"authenticated"}', true);

do $$
declare
  r jsonb;
begin
  r := pg_temp.s('00000000-0000-0000-0000-00000000e301', 'no_answer');
  perform pg_temp.rec('D (inactive): can''t set a status (42501)', pg_temp.refused(r, '42501'), r::text);
  r := pg_temp.u(1);
  perform pg_temp.rec('D (inactive): can''t undo (42501)', pg_temp.refused(r, '42501'), r::text);
end $$;

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);

do $$
begin
  begin
    perform public.set_lead_status('00000000-0000-0000-0000-00000000e001', 'no_answer');
    perform pg_temp.rec('anon cannot call set_lead_status', false, 'call succeeded');
  exception when others then
    perform pg_temp.rec('anon cannot call set_lead_status (42501)', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    perform public.undo_status_change(1);
    perform pg_temp.rec('anon cannot call undo_status_change', false, 'call succeeded');
  exception when others then
    perform pg_temp.rec('anon cannot call undo_status_change (42501)', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
  begin
    perform count(*) from public.status_changes;
    perform pg_temp.rec('anon cannot read status_changes', false, 'select succeeded');
  exception when others then
    perform pg_temp.rec('anon cannot read status_changes (42501)', sqlstate = '42501', sqlstate || ': ' || sqlerrm);
  end;
end $$;

-- ---- as postgres: nothing leaked to other users' leads ------------------------
reset role;
do $$
declare n int; begin
  -- B's own call is the only one on this lead: A's and the admin's attempts left no trace.
  select count(*) into n from public.status_changes
    where lead_id = '00000000-0000-0000-0000-00000000e101'
      and actor_id = '00000000-0000-0000-0000-0000000000b1';
  perform pg_temp.rec('B''s lead has only B''s call in the log', n = 1
    and (select count(*) from public.status_changes where lead_id = '00000000-0000-0000-0000-00000000e101') = 1, 'rows: ' || n);
  select count(*) into n from public.leads
    where id = '00000000-0000-0000-0000-00000000e005' and status = 'sold' and call_count = 0;
  perform pg_temp.rec('The Sold lead is untouched', n = 1, 'rows: ' || n);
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
