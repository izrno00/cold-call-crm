-- M7 task 1: the notification bell (PRD §11.1, DB.md §2.11).
--   notifications               one row per person and event; the bell reads it live
--   add_notification(...)       internal: writes one row
--   notify_status_change()      trigger: Demo sent, Lost, and new leads in the queue
--   notify_transfer()           trigger: leads received, accepted, declined, cancelled
--   mark_sold, cancel_sale, record_commission_payment, pay_all_commissions
--                               replaced: each also writes its notification
--   notifications-cleanup       daily pg_cron job: rows older than 90 days go
--
-- A row holds facts (`data`), not text. The app writes the sentence and the link
-- (lib/notifications), so money and dates look as everywhere else.
--
-- Status changes and transfers use triggers, so the functions that write them
-- stay as they are. Money is grouped (Sold and its payment, Pay all owed), which
-- a trigger can't see, so those four functions call add_notification themselves.

-- ---------------------------------------------------------------------------
-- The enum from M0. No column uses it yet, so it is made again with the final
-- values. The audit types are for M8.
-- ---------------------------------------------------------------------------
drop type public.notification_type;
create type public.notification_type as enum (
  'demo_sent', 'sold', 'lead_lost', 'sale_cancelled', 'payment_recorded',
  'transfer_received', 'transfer_accepted', 'transfer_declined',
  'queue_new', 'audit_finished', 'audit_failed'
);

-- ---------------------------------------------------------------------------
-- notifications
-- ---------------------------------------------------------------------------
create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  type public.notification_type not null,
  data jsonb not null default '{}',
  lead_id uuid references public.leads (id) on delete set null,
  transfer_id uuid references public.transfers (id) on delete cascade,
  status_change_id bigint references public.status_changes (id) on delete cascade,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  constraint notifications_data_object check (jsonb_typeof(data) = 'object')
);

comment on table public.notifications is 'The bell: one row per person and event. Written only by triggers and the sales functions; its user can only mark it read.';
comment on column public.notifications.data is 'What the text is built from, by type (DB.md §2.11).';
comment on column public.notifications.lead_id is 'The lead to open. Null once it is deleted; the notification stays.';
comment on column public.notifications.status_change_id is 'The call log row behind it. Undo deletes that row, and this one with it.';

create index notifications_user_created_idx on public.notifications (user_id, created_at desc);
create index notifications_user_unread_idx on public.notifications (user_id) where read_at is null;
create index notifications_lead_idx on public.notifications (lead_id) where lead_id is not null;
create index notifications_transfer_idx on public.notifications (transfer_id) where transfer_id is not null;
create index notifications_status_change_idx on public.notifications (status_change_id) where status_change_id is not null;

alter table public.notifications enable row level security;

revoke all on table public.notifications from anon, authenticated;
grant select on table public.notifications to authenticated;
grant update (read_at) on table public.notifications to authenticated;

create policy "notifications: own can read"
  on public.notifications for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy "notifications: own can be marked read"
  on public.notifications for update
  to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- Realtime checks the read policy for inserts and updates. A delete can't be
-- checked, so it goes to every listener, with nothing but the id.
alter publication supabase_realtime add table public.notifications;

-- ---------------------------------------------------------------------------
-- add_notification: one row, for an active user, and never for the person who
-- did it. Internal, like the other helpers: it runs as the owner of the function
-- that calls it, and no API role can call it.
-- ---------------------------------------------------------------------------
create function public.add_notification(
  p_user uuid,
  p_type public.notification_type,
  p_data jsonb,
  p_lead uuid default null,
  p_transfer uuid default null,
  p_change bigint default null
)
returns void
language sql
volatile
set search_path = ''
as $$
  insert into public.notifications (user_id, type, data, lead_id, transfer_id, status_change_id)
  select p.id, p_type, p_data, p_lead, p_transfer, p_change
  from public.profiles p
  where p.id = p_user and p.is_active and p.id is distinct from (select auth.uid());
$$;

comment on function public.add_notification(uuid, public.notification_type, jsonb, uuid, uuid, bigint) is 'Internal: writes one notification. Skips an inactive user and the person who did the action.';

-- ---------------------------------------------------------------------------
-- notify_status_change: after a row is added to the call log.
--
--   the admin sets Demo sent or Lost on a caller's lead    → that caller
--   a caller sets Demo awaiting or Pending payment         → every active admin,
--     unless the lead already had that status
--
-- The admin's own leads notify nobody. Sold is left to mark_sold, which knows the
-- commission. The lead is changed before its log row is written, so it already
-- has the new values here.
-- ---------------------------------------------------------------------------
create function public.notify_status_change()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_lead public.leads;
  v_owner public.profiles;
begin
  select * into v_lead from public.leads l where l.id = new.lead_id;
  select * into v_owner from public.profiles p where p.id = v_lead.owner_id;
  if v_owner.id is null or v_owner.role <> 'caller' then
    return null;
  end if;

  if new.actor_id = v_owner.id then
    if new.to_status in ('demo_awaiting', 'pending_payment') and new.from_status <> new.to_status then
      perform public.add_notification(
        p.id,
        'queue_new',
        jsonb_build_object(
          'company', new.company,
          'username', v_owner.username::text,
          'status', new.to_status,
          -- A lead keeps the price of an earlier deal, so only with this status.
          'agreed_price', case when new.to_status = 'pending_payment' then v_lead.agreed_price end
        ),
        p_lead => new.lead_id,
        p_change => new.id
      )
      from public.profiles p
      where p.role = 'admin' and p.is_active;
    end if;
  elsif new.to_status = 'demo_sent' then
    perform public.add_notification(
      v_owner.id,
      'demo_sent',
      jsonb_build_object(
        'company', new.company,
        'demo_link', v_lead.demo_link,
        'follow_up_at', v_lead.follow_up_at
      ),
      p_lead => new.lead_id,
      p_change => new.id
    );
  elsif new.to_status = 'lost' then
    perform public.add_notification(
      v_owner.id,
      'lead_lost',
      jsonb_build_object('company', new.company, 'lost_reason', new.lost_reason),
      p_lead => new.lead_id,
      p_change => new.id
    );
  end if;
  return null;
end;
$$;

create trigger status_changes_notify
  after insert on public.status_changes
  for each row
  when (new.lead_id is not null and new.to_status in ('demo_awaiting', 'pending_payment', 'demo_sent', 'lost'))
  execute function public.notify_status_change();

-- ---------------------------------------------------------------------------
-- notify_transfer: after a transfer is made or ends.
--
--   pending               → the receiver: "Leads received"
--   accepted, declined    → the sender; the receiver's one is marked read
--   cancelled             → nobody; the receiver's one goes
--
-- Accepting a whole list can delete it first, which clears `source_list_id`. So
-- whether it was a whole list is taken from the receiver's notification.
-- ---------------------------------------------------------------------------
create function public.notify_transfer()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_whole_list boolean;
  v_other uuid := case when new.status = 'pending' then new.from_user else new.to_user end;
  v_data jsonb;
begin
  if new.status = 'cancelled' then
    delete from public.notifications n where n.transfer_id = new.id and n.type = 'transfer_received';
    return null;
  end if;

  if new.status <> 'pending' then
    select (n.data ->> 'whole_list')::boolean into v_whole_list
    from public.notifications n
    where n.transfer_id = new.id and n.type = 'transfer_received';

    update public.notifications n set read_at = now()
    where n.transfer_id = new.id and n.type = 'transfer_received' and n.read_at is null;
  end if;
  v_whole_list := coalesce(v_whole_list, new.source_list_id is not null);

  select jsonb_build_object(
    'username', p.username::text,
    'list_name', new.list_name,
    'whole_list', v_whole_list,
    'lead_count', new.lead_count
  ) into v_data
  from public.profiles p where p.id = v_other;

  if new.status = 'pending' then
    perform public.add_notification(new.to_user, 'transfer_received', v_data, p_transfer => new.id);
  else
    perform public.add_notification(
      new.from_user,
      case new.status when 'accepted' then 'transfer_accepted' else 'transfer_declined' end::public.notification_type,
      v_data,
      p_transfer => new.id
    );
  end if;
  return null;
end;
$$;

create trigger transfers_notify_sent
  after insert on public.transfers
  for each row
  when (new.status = 'pending')
  execute function public.notify_transfer();

create trigger transfers_notify_ended
  after update of status on public.transfers
  for each row
  when (old.status = 'pending' and new.status <> 'pending')
  execute function public.notify_transfer();

revoke execute on function public.add_notification(uuid, public.notification_type, jsonb, uuid, uuid, bigint) from public, anon, authenticated, service_role;
revoke execute on function public.notify_status_change() from public, anon, authenticated, service_role;
revoke execute on function public.notify_transfer() from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- The money functions, as in 20261213100000_sales.sql. Only the call to
-- add_notification is new, always last, after every lock is taken. Same
-- signatures and grants. Changing a sale, and editing or deleting a payment,
-- notify nobody, so those functions stay.
-- ---------------------------------------------------------------------------

-- One notification, also when the commission is paid at once.
create or replace function public.mark_sold(
  p_lead_id uuid,
  p_sale_amount numeric,
  p_commission numeric,
  p_sold_on date,
  p_note text default null,
  p_commission_paid boolean default false
)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_today date := public.require_admin();
  v_lead public.leads;
  v_new public.leads;
  v_is_owner boolean;
  v_amount numeric;
  v_commission numeric;
  v_sold_on date;
  v_note text;
  v_sale_id uuid;
  v_commission_id uuid;
begin
  -- One change at a time per lead, as in set_lead_status.
  select * into v_lead from public.leads where id = p_lead_id for update;
  if not found then
    raise exception 'Lead not found' using errcode = 'P0002';
  end if;
  v_is_owner := v_lead.owner_id = v_uid;

  if v_lead.status = 'sold' then
    raise exception 'This lead is already sold' using errcode = '55000';
  end if;
  if v_lead.pending_transfer_id is not null then
    raise exception 'This lead is in a pending transfer' using errcode = '55000';
  end if;
  if not v_is_owner
    and v_lead.status not in ('demo_awaiting', 'demo_sent', 'pending_payment')
    and v_lead.follow_up_at is null then
    raise exception 'The caller has changed this lead' using errcode = '55000';
  end if;

  v_amount := public.money_amount(p_sale_amount, 'sale amount');
  v_sold_on := public.money_day(p_sold_on, v_today, 'sale date');
  v_note := public.money_note(p_note);
  if v_is_owner then
    if p_commission is not null or coalesce(p_commission_paid, false) then
      raise exception 'There is no commission on your own sales' using errcode = '22023';
    end if;
  else
    v_commission := public.money_amount(p_commission, 'commission', true);
  end if;

  update public.leads l set
    status = 'sold',
    status_changed_at = now(),
    callback_at = null,
    follow_up_at = null,
    lost_reason = null
  where l.id = p_lead_id
  returning l.* into v_new;

  insert into public.status_changes
    (lead_id, company, actor_id, from_status, to_status, is_dial, previous)
  values (
    p_lead_id, v_lead.company, v_uid, v_lead.status, 'sold', false,
    -- The same keys as in set_lead_status, for cancel_sale.
    jsonb_build_object(
      'status', v_lead.status,
      'status_changed_at', v_lead.status_changed_at,
      'callback_at', v_lead.callback_at,
      'demo_channel', v_lead.demo_channel,
      'demo_contact', v_lead.demo_contact,
      'demo_link', v_lead.demo_link,
      'demo_note', v_lead.demo_note,
      'demo_sent_at', v_lead.demo_sent_at,
      'agreed_price', v_lead.agreed_price,
      'lost_reason', v_lead.lost_reason,
      'follow_up_at', v_lead.follow_up_at,
      'call_count', v_lead.call_count,
      'last_call_at', v_lead.last_call_at,
      'last_call_status', v_lead.last_call_status
    )
  );

  insert into public.sales (lead_id, company, seller_id, sold_by, sale_amount, sold_on, note)
  values (p_lead_id, v_lead.company, v_lead.owner_id, v_uid, v_amount, v_sold_on, v_note)
  returning id into v_sale_id;

  if not v_is_owner then
    insert into public.commissions (sale_id, user_id, company, sold_on, amount)
    values (v_sale_id, v_lead.owner_id, v_lead.company, v_sold_on, v_commission)
    returning id into v_commission_id;

    if coalesce(p_commission_paid, false) and v_commission > 0 then
      insert into public.commission_payments (commission_id, user_id, amount, paid_on, created_by)
      values (v_commission_id, v_lead.owner_id, v_commission, v_today, v_uid);
    end if;

    perform public.add_notification(
      v_lead.owner_id,
      'sold',
      jsonb_build_object(
        'company', v_lead.company,
        'commission', v_commission,
        'paid', coalesce(p_commission_paid, false) and v_commission > 0
      ),
      p_lead => p_lead_id
    );
  end if;

  return jsonb_build_object(
    'sale_id', v_sale_id,
    'lead', jsonb_build_object(
      'status', v_new.status,
      'status_changed_at', v_new.status_changed_at,
      'callback_at', v_new.callback_at,
      'demo_channel', v_new.demo_channel,
      'demo_contact', v_new.demo_contact,
      'demo_link', v_new.demo_link,
      'demo_note', v_new.demo_note,
      'demo_sent_at', v_new.demo_sent_at,
      'agreed_price', v_new.agreed_price,
      'lost_reason', v_new.lost_reason,
      'follow_up_at', v_new.follow_up_at,
      'call_count', v_new.call_count,
      'last_call_at', v_new.last_call_at,
      'last_call_status', v_new.last_call_status,
      'notes', v_new.notes,
      'email', v_new.email,
      'facebook_url', v_new.facebook_url,
      'instagram_url', v_new.instagram_url
    )
  );
end;
$$;

-- The commission's user is told, also when the lead is gone. "Sold" stays.
create or replace function public.cancel_sale(p_sale_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_lead_id uuid;
  v_lead public.leads;
  v_commission public.commissions;
  v_change public.status_changes;
  v_prev public.leads;
begin
  perform public.require_admin();

  -- The lead first (see the lock order at the top), then the sale.
  select s.lead_id into v_lead_id from public.sales s where s.id = p_sale_id;
  if not found then
    raise exception 'Sale not found' using errcode = 'P0002';
  end if;
  select * into v_lead from public.leads where id = v_lead_id for update;
  perform 1 from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Sale not found' using errcode = 'P0002';
  end if;

  select * into v_commission from public.commissions c where c.sale_id = p_sale_id for update;
  if exists (select 1 from public.commission_payments p where p.commission_id = v_commission.id) then
    raise exception 'This sale has payments' using errcode = '55000';
  end if;

  if v_lead.id is not null then
    if v_lead.pending_transfer_id is not null then
      raise exception 'This lead is in a pending transfer' using errcode = '55000';
    end if;
    select * into v_change
    from public.status_changes c
    where c.lead_id = v_lead.id and c.to_status = 'sold'
    order by c.created_at desc, c.id desc
    limit 1;
    if not found then
      raise exception 'The lead''s earlier status is missing' using errcode = '55000';
    end if;
    select * into v_prev from jsonb_populate_record(null::public.leads, v_change.previous);

    update public.leads l set
      status = v_prev.status,
      status_changed_at = v_prev.status_changed_at,
      callback_at = v_prev.callback_at,
      demo_channel = v_prev.demo_channel,
      demo_contact = v_prev.demo_contact,
      demo_link = v_prev.demo_link,
      demo_note = v_prev.demo_note,
      demo_sent_at = v_prev.demo_sent_at,
      agreed_price = v_prev.agreed_price,
      lost_reason = v_prev.lost_reason,
      follow_up_at = v_prev.follow_up_at,
      call_count = v_prev.call_count,
      last_call_at = v_prev.last_call_at,
      last_call_status = v_prev.last_call_status
    where l.id = v_lead.id;

    delete from public.status_changes where id = v_change.id;
  end if;

  delete from public.commissions where id = v_commission.id;
  delete from public.sales where id = p_sale_id;

  if v_commission.id is not null then
    perform public.add_notification(
      v_commission.user_id,
      'sale_cancelled',
      jsonb_build_object('company', v_commission.company),
      p_lead => v_lead.id
    );
  end if;
end;
$$;

create or replace function public.record_commission_payment(
  p_commission_id uuid,
  p_amount numeric,
  p_paid_on date,
  p_note text default null
)
returns uuid
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := public.require_admin();
  v_user uuid;
  v_company text;
  v_amount numeric;
  v_id uuid;
begin
  select c.user_id, c.company into v_user, v_company from public.commissions c where c.id = p_commission_id for update;
  if not found then
    raise exception 'Commission not found' using errcode = 'P0002';
  end if;
  insert into public.commission_payments (commission_id, user_id, amount, paid_on, note, created_by)
  values (
    p_commission_id,
    v_user,
    public.money_amount(p_amount, 'amount'),
    public.money_day(p_paid_on, v_today, 'payment date'),
    public.money_note(p_note),
    (select auth.uid())
  )
  returning id, amount into v_id, v_amount;

  perform public.add_notification(
    v_user,
    'payment_recorded',
    jsonb_build_object('company', v_company, 'amount', v_amount, 'sales', 1)
  );
  return v_id;
end;
$$;

-- One notification with the total, however many sales it pays.
create or replace function public.pay_all_commissions(
  p_user uuid,
  p_paid_on date,
  p_note text,
  p_expected_total numeric
)
returns integer
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := public.require_admin();
  v_paid_on date := public.money_day(p_paid_on, v_today, 'payment date');
  v_note text := public.money_note(p_note);
  v_total numeric;
  v_count integer;
  v_company text;
begin
  -- In id order, so two calls can't wait for each other.
  perform 1 from public.commissions c where c.user_id = p_user order by c.id for update;

  -- The company is for the notification, and only used when it is one sale.
  select coalesce(sum(b.owed), 0), min(b.company) filter (where b.owed > 0) into v_total, v_company
  from public.commission_balances b where b.user_id = p_user;
  if p_expected_total is null or v_total <> round(p_expected_total, 2) then
    raise exception 'The amount has changed' using errcode = '55000';
  end if;
  if v_total = 0 then
    raise exception 'Nothing is owed' using errcode = '55000';
  end if;

  insert into public.commission_payments (commission_id, user_id, amount, paid_on, note, created_by)
  select b.id, b.user_id, b.owed, v_paid_on, v_note, (select auth.uid())
  from public.commission_balances b
  where b.user_id = p_user and b.owed > 0;
  get diagnostics v_count = row_count;

  perform public.add_notification(
    p_user,
    'payment_recorded',
    jsonb_build_object('amount', v_total, 'sales', v_count)
      || case when v_count = 1 then jsonb_build_object('company', v_company) else '{}' end
  );
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- The bell keeps 90 days. Every night at 03:30 UTC.
-- ---------------------------------------------------------------------------
create extension if not exists pg_cron with schema pg_catalog;
grant usage on schema cron to postgres;
grant all privileges on all tables in schema cron to postgres;

select cron.schedule(
  'notifications-cleanup',
  '30 3 * * *',
  $$delete from public.notifications where created_at < now() - interval '90 days'$$
);

-- PostgREST has to learn the new table and its foreign keys.
notify pgrst, 'reload schema';

-- ---------------------------------------------------------------------------
-- History row, so the migration shows up in `supabase migration list`.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('20261214120000', 'notifications')
on conflict do nothing;
