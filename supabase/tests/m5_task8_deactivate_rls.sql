-- M5 task 8: checks for `deactivation_preview`, `deactivate_user` and
-- `reactivate_user`.
-- Apply supabase/migrations/20261213140000_deactivate_user.sql first.
-- Run in the Supabase SQL editor, in its own tab (not the migration's).
-- Everything happens inside one transaction that never commits (it ends with
-- an error, which aborts it), so nothing is saved. It creates fake users,
-- impersonates them with `set local role authenticated` + `request.jwt.claims`,
-- and reports one PASS/FAIL line per check in the error message at the end.
-- Every line should be PASS.
--
-- The users:
--   A  caller, Europe/Zagreb: deactivated with Move, then reactivated
--   B  caller: deactivated with Delete
--   C  admin, Pacific/Pago_Pago (UTC-11)
--   D  caller who stays active; nothing of theirs may change
--   E  deactivated admin
--   F  invited, but hasn't picked a username yet
--
-- Only the rows of these users are checked, so the real data doesn't matter.

begin;

create temp table results (n int generated always as identity, test text, ok boolean, detail text);
grant all on results to public;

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

-- Each returns { ok:true, … } or { ok:false, code, message }.
create function pg_temp.preview(p_user uuid)
returns jsonb language plpgsql as $$
begin
  return jsonb_build_object('ok', true, 'data', public.deactivation_preview(p_user));
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.deactivate(p_user uuid, p_action text)
returns jsonb language plpgsql as $$
begin
  perform public.deactivate_user(p_user, p_action);
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.reactivate(p_user uuid)
returns jsonb language plpgsql as $$
begin
  perform public.reactivate_user(p_user);
  return jsonb_build_object('ok', true);
exception when others then
  return jsonb_build_object('ok', false, 'code', sqlstate, 'message', sqlerrm);
end $$;

create function pg_temp.refused(r jsonb, p_code text)
returns boolean language sql as $$
  select r->>'ok' = 'false' and r->>'code' = p_code;
$$;

-- ---- users and their data, as postgres ----------------------------------------
insert into auth.users (id, aud, role, email)
select pg_temp.uid(u), 'authenticated', 'authenticated', 'rls-' || u || '@test.invalid'
from unnest(array['a', 'b', 'c', 'd', 'e', 'f']) u;
update public.profiles set username = 'rls_a' where id = pg_temp.uid('a');
update public.profiles set username = 'rls_b' where id = pg_temp.uid('b');
update public.profiles set username = 'rls_c', role = 'admin', timezone = 'Pacific/Pago_Pago' where id = pg_temp.uid('c');
update public.profiles set username = 'rls_d' where id = pg_temp.uid('d');
update public.profiles set username = 'rls_e', role = 'admin', is_active = false, deactivated_at = now()
  where id = pg_temp.uid('e');

-- A, B and D each have the lists "Salons" and one with a 100-character name. In
-- "Salons": 8 leads and an import with a skipped row. And one import whose list
-- is gone.
create temp table fake_lists (id uuid primary key default gen_random_uuid(), owner text, name text);
grant all on fake_lists to public;
insert into fake_lists (owner, name)
select u, n from unnest(array['a', 'b', 'd']) u, unnest(array['Salons', repeat('x', 100)]) n;
insert into public.lists (id, owner_id, name) select f.id, pg_temp.uid(f.owner), f.name from fake_lists f;

insert into public.leads
  (list_id, owner_id, company, status, callback_at, demo_channel, demo_contact, demo_link, demo_sent_at, agreed_price,
   follow_up_at, call_count, notes)
select f.id, pg_temp.uid(f.owner), 'RLS ' || x.company, x.status::public.lead_status, x.callback, 'email', 'x@test.invalid',
  case when x.due then 'https://demo.test/x' end, case when x.due then now() end, x.price,
  case when x.due then timestamp '2030-06-12' at time zone 'Europe/Zagreb' end, 3, 'A note'
from fake_lists f
cross join (values
  ('new', 'new', null::timestamptz, false, null::numeric),
  ('call later', 'call_later', timestamptz '2030-06-12 08:30+00', false, null),
  ('awaiting', 'demo_awaiting', null, false, null),
  ('awaiting 2', 'demo_awaiting', null, false, null),
  ('sent', 'demo_sent', null, true, null),
  ('no answer after the demo', 'no_answer', null, true, null),
  ('pending', 'pending_payment', null, false, 500),
  ('sold', 'pending_payment', null, false, 700)
) x (company, status, callback, due, price)
where f.name = 'Salons';

insert into public.imports (owner_id, list_id, file_name, total_rows, imported_count, duplicate_count, skipped_rows)
select pg_temp.uid(f.owner), f.id, 'rls.csv', 2, 1, 1, '[{"row": 2, "reason": "duplicate", "data": {}}]'::jsonb
from fake_lists f where f.name = 'Salons'
union all
select pg_temp.uid(u), null, 'rls-old.csv', 1, 1, 0, '[]' from unnest(array['a', 'b', 'd']) u;

-- One call by the user on every lead.
insert into public.status_changes (lead_id, company, actor_id, from_status, to_status, is_dial, previous)
select l.id, l.company, l.owner_id, 'new', 'no_answer', true, '{}' from public.leads l
where l.owner_id in (pg_temp.uid('a'), pg_temp.uid('b'), pg_temp.uid('d'));

-- The admin sells everyone's lead "sold": commission 100, of which 40 is paid.
select pg_temp.as_user('c');
do $$
declare v record; v_sale uuid; begin
  for v in
    select l.id from public.leads l
    where l.company = 'RLS sold' and l.owner_id in (pg_temp.uid('a'), pg_temp.uid('b'), pg_temp.uid('d'))
  loop
    v_sale := (public.mark_sold(v.id, 700, 100, date '2026-01-15') ->> 'sale_id')::uuid;
    perform public.record_commission_payment((select c.id from public.commissions c where c.sale_id = v_sale), 40, date '2026-01-16');
  end loop;
end $$;

-- What belongs to a user. Called as postgres only, which sees everything.
create function pg_temp.facts(p_user text)
returns jsonb language sql as $$
  select jsonb_build_object(
    'lists', (select count(*) from public.lists x where x.owner_id = pg_temp.uid(p_user)),
    'leads', (select count(*) from public.leads x where x.owner_id = pg_temp.uid(p_user)),
    'imports', (select count(*) from public.imports x where x.owner_id = pg_temp.uid(p_user)),
    'calls', (select count(*) from public.status_changes x where x.actor_id = pg_temp.uid(p_user) and x.is_dial),
    'sales', (select count(*) from public.sales x where x.seller_id = pg_temp.uid(p_user)),
    'owed', (select sum(x.owed) from public.commission_balances x where x.user_id = pg_temp.uid(p_user)),
    'paid', (select sum(x.paid) from public.commission_balances x where x.user_id = pg_temp.uid(p_user)));
$$;
create temp table before_d as select pg_temp.facts('d') as facts;
create temp table leads_a as select to_jsonb(l) as lead from public.leads l where l.owner_id = pg_temp.uid('a');
grant select on leads_a to public;

-- ============================================================================
-- Refused: a caller, an inactive admin, users without a username or profile, anon
-- ============================================================================
set local role authenticated;
do $$
declare v_user text; begin
  foreach v_user in array array['a', 'e', 'f'] loop
    perform pg_temp.as_user(v_user);
    perform pg_temp.rec(case v_user when 'a' then 'A caller' when 'e' then 'An inactive admin' else 'A user without a username' end
        || ': all three are refused (42501)',
      pg_temp.refused(pg_temp.preview(pg_temp.uid('b')), '42501')
        and pg_temp.refused(pg_temp.deactivate(pg_temp.uid('b'), 'move'), '42501')
        and pg_temp.refused(pg_temp.reactivate(pg_temp.uid(v_user)), '42501'),
      pg_temp.deactivate(pg_temp.uid('b'), 'move')::text);
  end loop;
  perform pg_temp.as_user('a');
  begin
    update public.profiles set is_active = true where id = pg_temp.uid('a');
    perform pg_temp.rec('A: a direct update of is_active is refused (42501)', false, 'it worked');
  exception when others then
    perform pg_temp.rec('A: a direct update of is_active is refused (42501)', sqlstate = '42501', sqlerrm);
  end;
end $$;
select set_config('request.jwt.claims', '{"sub":"00000000-0000-0000-0000-0000000000ff","role":"authenticated"}', true);
select pg_temp.rec('A user without a profile is refused (42501)', pg_temp.refused(pg_temp.deactivate(pg_temp.uid('b'), 'move'), '42501'));

reset role;
set local role anon;
select set_config('request.jwt.claims', '{"role":"anon"}', true);
do $$
declare
  r jsonb := pg_temp.preview(pg_temp.uid('b'));
  s jsonb := pg_temp.deactivate(pg_temp.uid('b'), 'delete');
  t jsonb := pg_temp.reactivate(pg_temp.uid('b'));
begin
  perform pg_temp.rec('anon can''t execute any of them',
    r->>'message' like 'permission denied%' and s->>'message' like 'permission denied%' and t->>'message' like 'permission denied%',
    s::text);
end $$;
reset role;

-- ============================================================================
-- As admin C: the preview, and who can be deactivated
-- ============================================================================
set local role authenticated;
select pg_temp.as_user('c');
do $$
declare r jsonb; begin
  r := pg_temp.preview(pg_temp.uid('a'));
  perform pg_temp.rec('Preview: lists, leads, open deals, callbacks and commission owed; a No answer after a demo is Demo sent',
    r->'data' = '{"lists": 2, "leads": 8, "demo_awaiting": 2, "demo_sent": 2, "pending_payment": 1, "call_later": 1, "owed": 60}'::jsonb,
    r::text);
  perform pg_temp.rec('The admin can''t deactivate themselves (22023)',
    pg_temp.refused(pg_temp.deactivate(pg_temp.uid('c'), 'move'), '22023')
      and pg_temp.refused(pg_temp.preview(pg_temp.uid('c')), '22023'), pg_temp.deactivate(pg_temp.uid('c'), 'move')::text);
  perform pg_temp.rec('Another admin can''t be deactivated or reactivated (22023)',
    pg_temp.refused(pg_temp.deactivate(pg_temp.uid('e'), 'move'), '22023')
      and pg_temp.refused(pg_temp.reactivate(pg_temp.uid('e')), '22023'), '');
  perform pg_temp.rec('An unknown user, or one without a username, is refused (P0002)',
    pg_temp.refused(pg_temp.deactivate('00000000-0000-0000-0000-0000000000ff', 'move'), 'P0002')
      and pg_temp.refused(pg_temp.deactivate(pg_temp.uid('f'), 'delete'), 'P0002')
      and pg_temp.refused(pg_temp.preview(pg_temp.uid('f')), 'P0002')
      and pg_temp.refused(pg_temp.reactivate(pg_temp.uid('f')), 'P0002'), '');
  perform pg_temp.rec('Any other leads action is refused (22023)',
    pg_temp.refused(pg_temp.deactivate(pg_temp.uid('a'), 'keep'), '22023')
      and pg_temp.refused(pg_temp.deactivate(pg_temp.uid('a'), null), '22023'), '');
  perform pg_temp.rec('An active user can''t be reactivated (55000)', pg_temp.refused(pg_temp.reactivate(pg_temp.uid('a')), '55000'), '');
end $$;

-- ============================================================================
-- Move (A)
-- ============================================================================
do $$
declare r jsonb := pg_temp.deactivate(pg_temp.uid('a'), 'move'); begin
  perform pg_temp.rec('Move: works', r->>'ok' = 'true', r::text);
  perform pg_temp.rec('Move: a second time is refused (55000)', pg_temp.refused(pg_temp.deactivate(pg_temp.uid('a'), 'delete'), '55000'), '');
end $$;
reset role;

do $$
declare f jsonb := pg_temp.facts('a'); n int; v_text text; begin
  perform pg_temp.rec('Move: A has no lists, leads or imports left', f @> '{"lists": 0, "leads": 0, "imports": 0}', f::text);
  perform pg_temp.rec('Move: calls, sales, and commission paid and owed stay A''s',
    f @> '{"calls": 8, "sales": 1, "owed": 60, "paid": 40}', f::text);
  select count(*), string_agg(l.name, ' | ' order by l.name) into n, v_text from public.lists l
  where l.owner_id = pg_temp.uid('c') and l.name in ('rls_a – Salons', 'rls_a – ' || repeat('x', 92));
  perform pg_temp.rec('Move: the lists are C''s, named "[username] – [name]" and cut to 100 characters',
    n = 2 and char_length('rls_a – ' || repeat('x', 92)) = 100, v_text);
  select count(*) into n from public.leads d join fake_lists l on l.id = d.list_id
  where l.owner = 'a' and l.name = 'Salons' and d.owner_id = pg_temp.uid('c');
  perform pg_temp.rec('Move: all 8 leads are C''s, in the same list', n = 8, n::text);
  select count(*) into n from leads_a o join public.leads d on d.id = (o.lead->>'id')::uuid
  where (to_jsonb(d) - '{owner_id,updated_at,follow_up_at}'::text[]) = (o.lead - '{owner_id,updated_at,follow_up_at}'::text[]);
  perform pg_temp.rec('Move: statuses, callbacks, calls and notes are unchanged', n = 8, n::text);
  select count(*) into n from public.leads d where d.owner_id = pg_temp.uid('c')
    and (d.follow_up_at at time zone 'Pacific/Pago_Pago') = timestamp '2030-06-12 00:00';
  perform pg_temp.rec('Move: a follow-up keeps its day, now in C''s timezone', n = 2, n::text);
  select count(*), max(i.skipped_rows->0->>'reason') into n, v_text from public.imports i where i.owner_id = pg_temp.uid('c');
  perform pg_temp.rec('Move: the imports and their skipped rows are C''s', n = 2 and v_text = 'duplicate', n || ' ' || v_text);
  select count(*) into n from public.profiles p where p.id = pg_temp.uid('a') and not p.is_active and p.deactivated_at = now();
  perform pg_temp.rec('Move: A is inactive since now', n = 1, '');
end $$;

-- The app's own functions on what was moved and what stayed.
set local role authenticated;
select pg_temp.as_user('c');
do $$
declare v_lead uuid; r jsonb; n int; v_old uuid; begin
  select d.id into v_lead from public.leads d where d.company = 'RLS pending' and d.owner_id = pg_temp.uid('c');
  begin
    perform public.mark_sold(v_lead, 500, 50, date '2026-01-20');
    perform pg_temp.rec('A commission on a moved lead is refused (22023)', false, 'it worked');
  exception when others then
    perform pg_temp.rec('A commission on a moved lead is refused (22023)', sqlstate = '22023', sqlerrm);
  end;
  r := public.mark_sold(v_lead, 500, null, date '2026-01-20');
  select count(*) into n from public.sales s where s.id = (r->>'sale_id')::uuid and s.seller_id = pg_temp.uid('c');
  perform pg_temp.rec('A moved lead sells as the admin''s own', n = 1, r->>'sale_id');
  select count(*) into n from public.sales_overview s
    where s.seller_id = pg_temp.uid('a') and not s.seller_active and s.owed = 60;
  perform pg_temp.rec('A''s sale is still on the Sales page, as an inactive user''s', n = 1, n::text);
  n := public.pay_all_commissions(pg_temp.uid('a'), date '2026-01-20', null, 60);
  perform pg_temp.rec('A can still be paid', n = 1, n::text);

  select s.id into v_old from public.sales s where s.seller_id = pg_temp.uid('a');
  perform public.delete_commission_payment(p.id) from public.commission_payments p where p.user_id = pg_temp.uid('a');
  perform public.cancel_sale(v_old);
  select count(*) into n from public.leads d
    where d.company = 'RLS sold' and d.owner_id = pg_temp.uid('c') and d.status = 'pending_payment';
  perform pg_temp.rec('Cancelling A''s old sale puts the moved lead back to its status', n = 1, n::text);
end $$;

-- As A, with a session that is still open.
select pg_temp.as_user('a');
do $$
declare n int; v_lead uuid; begin
  select count(*) into n from public.leads;
  perform pg_temp.rec('A (inactive): sees no leads any more', n = 0, n::text);
  select (o.lead->>'id')::uuid into v_lead from leads_a o limit 1;
  begin
    perform public.set_lead_status(v_lead, 'no_answer');
    perform pg_temp.rec('A (inactive): can''t log a call (42501)', false, 'it worked');
  exception when others then
    perform pg_temp.rec('A (inactive): can''t log a call (42501)', sqlstate = '42501', sqlerrm);
  end;
  perform pg_temp.rec('A (inactive): can''t reactivate themselves (42501)',
    pg_temp.refused(pg_temp.reactivate(pg_temp.uid('a')), '42501'), '');
end $$;

-- ============================================================================
-- Reactivate (A)
-- ============================================================================
select pg_temp.as_user('c');
do $$
declare r jsonb := pg_temp.reactivate(pg_temp.uid('a')); n int; begin
  select count(*) into n from public.profiles p where p.id = pg_temp.uid('a') and p.is_active and p.deactivated_at is null;
  perform pg_temp.rec('Reactivate: A is active again', r->>'ok' = 'true' and n = 1, r::text);
  r := pg_temp.preview(pg_temp.uid('a'));
  perform pg_temp.rec('Reactivate: the leads don''t come back', r->'data' @> '{"lists": 0, "leads": 0, "demo_sent": 0}', r::text);
end $$;

-- ============================================================================
-- Delete (B)
-- ============================================================================
do $$
declare r jsonb := pg_temp.deactivate(pg_temp.uid('b'), 'delete'); begin
  perform pg_temp.rec('Delete: works', r->>'ok' = 'true', r::text);
end $$;
reset role;
do $$
declare f jsonb := pg_temp.facts('b'); n int; begin
  select count(*) into n from public.lists l join fake_lists x on x.id = l.id where x.owner = 'b';
  perform pg_temp.rec('Delete: B''s lists, leads and imports are gone, not moved',
    f @> '{"lists": 0, "leads": 0, "imports": 0}' and n = 0, f::text);
  perform pg_temp.rec('Delete: calls, sales, and commission paid and owed stay B''s',
    f @> '{"calls": 8, "sales": 1, "owed": 60, "paid": 40}', f::text);
  select count(*) into n from public.sales s where s.seller_id = pg_temp.uid('b') and s.lead_id is null and s.company = 'RLS sold';
  perform pg_temp.rec('Delete: the sale keeps its company, without a lead', n = 1, n::text);
  select count(*) into n from public.profiles p where p.id = pg_temp.uid('b') and not p.is_active and p.deactivated_at = now();
  perform pg_temp.rec('Delete: B is inactive since now', n = 1, '');
  perform pg_temp.rec('D: nothing of another caller has changed', pg_temp.facts('d') = (select b.facts from before_d b), pg_temp.facts('d')::text);
  select count(*) into n from public.profiles p where p.id in (pg_temp.uid('c'), pg_temp.uid('d')) and p.is_active;
  perform pg_temp.rec('C and D are still active', n = 2, n::text);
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
