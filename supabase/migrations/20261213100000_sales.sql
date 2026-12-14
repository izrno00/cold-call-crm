-- M5 task 1: sales, commissions and payments (PRD §9.5, DB.md §2.7-2.9, §3, §6).
--
-- The three tables can only be read through the API. Every write goes through
-- the functions below, which are SECURITY DEFINER and check the active admin
-- themselves (require_admin).
--
-- Errors (the Server Actions map them to plain messages):
--   42501  not an active admin
--   P0002  the lead, sale, commission or payment doesn't exist (any more)
--   55000  the state doesn't allow it: the lead is sold, in a transfer or was
--          changed by its caller; the sale has payments; the total has changed
--   22023  a value is missing or invalid; the message can be shown as it is
--
-- Locks are always taken in this order, so two calls can't block each other for
-- good: lead, sale, commission, payment. Deleting a lead takes them the same way.

-- ---------------------------------------------------------------------------
-- sales: admin only. It holds the sale amount, which callers never see.
-- Sale and payment dates are plain days picked by the admin, so no timezone can
-- move a sale to another month. Records outlive their lead (lead_id is set to
-- null, `company` is a snapshot), and a user with records can't be deleted.
-- ---------------------------------------------------------------------------
create table public.sales (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid references public.leads (id) on delete set null,
  company text not null,
  seller_id uuid not null references public.profiles (id) on delete restrict,
  sold_by uuid not null references public.profiles (id) on delete restrict,
  sale_amount numeric(12, 2) not null,
  currency char(3) not null default 'EUR',
  sold_on date not null,
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  -- One sale per lead. Nulls don't count, so any number of leads can be deleted.
  constraint sales_lead_id_key unique (lead_id),
  constraint sales_amount_positive check (sale_amount > 0),
  constraint sales_sold_on_range check (sold_on >= date '2000-01-01'),
  constraint sales_note_length check (char_length(note) <= 2000)
);

comment on table public.sales is 'One row per sold lead. Admin only: callers see their commission, never the sale amount. Written only by mark_sold, update_sale and cancel_sale.';

create index sales_seller_sold_on_idx on public.sales (seller_id, sold_on);
create index sales_sold_on_idx on public.sales (sold_on);
create index sales_sold_by_idx on public.sales (sold_by);

create trigger sales_set_updated_at
  before update on public.sales
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- commissions: one per sale whose seller isn't the admin. `company` and
-- `sold_on` are copies, so a caller never has to read `sales`.
-- ---------------------------------------------------------------------------
create table public.commissions (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete restrict,
  user_id uuid not null references public.profiles (id) on delete restrict,
  company text not null,
  sold_on date not null,
  amount numeric(12, 2) not null,
  currency char(3) not null default 'EUR',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commissions_sale_id_key unique (sale_id),
  -- 0 is allowed: a sale can have no commission.
  constraint commissions_amount_nonneg check (amount >= 0)
);

comment on table public.commissions is 'What a caller earns on a sale. Readable by that caller and the admin. Written only by the sales functions.';

create index commissions_user_sold_on_idx on public.commissions (user_id, sold_on);

create trigger commissions_set_updated_at
  before update on public.commissions
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- commission_payments: a commission can be paid in parts.
-- ---------------------------------------------------------------------------
create table public.commission_payments (
  id uuid primary key default gen_random_uuid(),
  commission_id uuid not null references public.commissions (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete restrict,
  amount numeric(12, 2) not null,
  paid_on date not null,
  note text,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint commission_payments_amount_positive check (amount > 0),
  constraint commission_payments_paid_on_range check (paid_on >= date '2000-01-01'),
  constraint commission_payments_note_length check (char_length(note) <= 2000)
);

comment on table public.commission_payments is 'Payments on a commission. Readable by the caller who gets them (the note too) and the admin. Written only by mark_sold and the payment functions.';

create index commission_payments_commission_idx on public.commission_payments (commission_id);
create index commission_payments_user_paid_on_idx on public.commission_payments (user_id, paid_on);
create index commission_payments_created_by_idx on public.commission_payments (created_by);

create trigger commission_payments_set_updated_at
  before update on public.commission_payments
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- payments_not_exceed: a safety net under the functions. Payments never add up
-- to more than their commission. It locks the commission, so two payments made
-- at the same moment are added up one after the other. It also keeps user_id,
-- which the read policy trusts, equal to the commission's.
-- ---------------------------------------------------------------------------
create function public.payments_not_exceed()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_commission public.commissions;
  v_others numeric;
begin
  select * into v_commission from public.commissions where id = new.commission_id for update;
  if not found then
    raise exception 'Commission not found' using errcode = 'P0002';
  end if;
  select coalesce(sum(p.amount), 0) into v_others
  from public.commission_payments p
  where p.commission_id = new.commission_id and p.id <> new.id;
  if v_others + new.amount > v_commission.amount then
    raise exception 'That is more than what is owed' using errcode = '22023';
  end if;
  new.user_id := v_commission.user_id;
  return new;
end;
$$;

revoke execute on function public.payments_not_exceed() from public, anon, authenticated;

create trigger payments_not_exceed
  before insert or update on public.commission_payments
  for each row execute function public.payments_not_exceed();

-- ---------------------------------------------------------------------------
-- RLS: read only, for the admin and (not for sales) the caller who earns it.
-- ---------------------------------------------------------------------------
alter table public.sales enable row level security;
alter table public.commissions enable row level security;
alter table public.commission_payments enable row level security;

revoke all on table public.sales, public.commissions, public.commission_payments from anon, authenticated;
grant select on table public.sales, public.commissions, public.commission_payments to authenticated;

create policy "sales: admin can read"
  on public.sales for select
  to authenticated
  using ((select public.is_admin()));

create policy "commissions: own or admin can read"
  on public.commissions for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

create policy "commission_payments: own or admin can read"
  on public.commission_payments for select
  to authenticated
  using (user_id = (select auth.uid()) or (select public.is_admin()));

-- ---------------------------------------------------------------------------
-- Views. security_invoker, so the policies above decide who sees what.
-- ---------------------------------------------------------------------------
create view public.commission_balances
with (security_invoker = true)
as
select
  c.id,
  c.user_id,
  c.sale_id,
  c.company,
  c.sold_on,
  c.amount,
  c.currency,
  b.paid,
  (c.amount - b.paid)::numeric(12, 2) as owed
from public.commissions c
cross join lateral (
  select coalesce(sum(p.amount), 0)::numeric(12, 2) as paid
  from public.commission_payments p
  where p.commission_id = c.id
) b;

comment on view public.commission_balances is 'Commissions with what is paid and still owed.';

-- The commission columns are null for the admin's own sales. `previous_status`
-- is the status Cancel sale puts the lead back to; null if the lead is deleted.
create view public.sales_overview
with (security_invoker = true)
as
select
  s.id,
  s.lead_id,
  s.company,
  s.seller_id,
  s.sale_amount,
  s.currency,
  s.sold_on,
  s.note,
  s.created_at,
  p.username::text as seller_username,
  p.is_active as seller_active,
  b.id as commission_id,
  b.amount as commission,
  b.paid,
  b.owed,
  (
    select c.from_status
    from public.status_changes c
    where c.lead_id = s.lead_id and c.to_status = 'sold'
    order by c.created_at desc, c.id desc
    limit 1
  ) as previous_status
from public.sales s
join public.profiles p on p.id = s.seller_id
left join public.commission_balances b on b.sale_id = s.id;

comment on view public.sales_overview is 'Sales with their seller and commission. Only the admin gets rows (the policy on sales).';

revoke all on table public.commission_balances, public.sales_overview from anon, authenticated;
grant select on table public.commission_balances, public.sales_overview to authenticated;

-- ---------------------------------------------------------------------------
-- Internal helpers. Nobody can call them through the API: only the functions
-- below do, as their owner.
-- ---------------------------------------------------------------------------

-- Refuses anyone but an active admin. Returns today in the admin's timezone,
-- the latest day a sale or a payment can have.
create function public.require_admin()
returns date
language plpgsql
stable
set search_path = ''
as $$
declare
  v_timezone text;
begin
  select p.timezone into v_timezone
  from public.profiles p
  where p.id = (select auth.uid()) and p.role = 'admin' and p.is_active;
  if not found then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return (now() at time zone v_timezone)::date;
end;
$$;

-- An amount rounded to cents, or 22023 if it is missing, too low or too high.
-- NaN and Infinity compare as larger than the limit.
create function public.money_amount(p_amount numeric, p_name text, p_allow_zero boolean default false)
returns numeric
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_amount numeric := round(p_amount, 2);
begin
  if v_amount is null then
    raise exception 'Enter the %', p_name using errcode = '22023';
  end if;
  if v_amount < 0 or (v_amount = 0 and not p_allow_zero) then
    raise exception 'The % must be %', p_name,
      case when p_allow_zero then '0 or more' else 'more than 0' end using errcode = '22023';
  end if;
  if v_amount >= 10000000000 then
    raise exception 'The % is too high', p_name using errcode = '22023';
  end if;
  return v_amount;
end;
$$;

-- A day that isn't after today, or 22023.
create function public.money_day(p_day date, p_today date, p_name text)
returns date
language plpgsql
immutable
set search_path = ''
as $$
begin
  if p_day is null or p_day < date '2000-01-01' then
    raise exception 'Pick the %', p_name using errcode = '22023';
  end if;
  if p_day > p_today then
    raise exception 'The % can''t be in the future', p_name using errcode = '22023';
  end if;
  return p_day;
end;
$$;

-- A trimmed note, null when blank, or 22023 when it is too long.
create function public.money_note(p_note text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_note text := nullif(btrim(p_note), '');
begin
  if char_length(v_note) > 2000 then
    raise exception 'A note can have at most 2000 characters' using errcode = '22023';
  end if;
  return v_note;
end;
$$;

revoke execute on function public.require_admin() from public, anon, authenticated;
revoke execute on function public.money_amount(numeric, text, boolean) from public, anon, authenticated;
revoke execute on function public.money_day(date, date, text) from public, anon, authenticated;
revoke execute on function public.money_note(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- mark_sold(lead, sale amount, commission, sold on, note, commission paid)
--   → { sale_id, lead }, with `lead` as set_lead_status returns it
--
-- The admin's own lead: any status, no commission. A caller's lead: only while
-- it waits for the admin (Demo awaiting, Demo sent, Pending payment) or has an
-- open follow-up, and a commission (0 or more) is required. Not a dial.
-- ---------------------------------------------------------------------------
create function public.mark_sold(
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

-- ---------------------------------------------------------------------------
-- update_sale: all four values are replaced. The commission can't go below what
-- is already paid, and its sale date follows the sale's.
-- ---------------------------------------------------------------------------
create function public.update_sale(
  p_sale_id uuid,
  p_sale_amount numeric,
  p_commission numeric,
  p_sold_on date,
  p_note text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := public.require_admin();
  v_commission_id uuid;
  v_commission numeric;
  v_paid numeric;
begin
  perform 1 from public.sales where id = p_sale_id for update;
  if not found then
    raise exception 'Sale not found' using errcode = 'P0002';
  end if;

  select c.id into v_commission_id from public.commissions c where c.sale_id = p_sale_id for update;
  if v_commission_id is null then
    if p_commission is not null then
      raise exception 'There is no commission on your own sales' using errcode = '22023';
    end if;
  else
    v_commission := public.money_amount(p_commission, 'commission', true);
    select coalesce(sum(p.amount), 0) into v_paid
    from public.commission_payments p where p.commission_id = v_commission_id;
    if v_commission < v_paid then
      raise exception 'The commission can''t be less than what is already paid' using errcode = '22023';
    end if;
  end if;

  update public.sales set
    sale_amount = public.money_amount(p_sale_amount, 'sale amount'),
    sold_on = public.money_day(p_sold_on, v_today, 'sale date'),
    note = public.money_note(p_note)
  where id = p_sale_id;

  update public.commissions set amount = v_commission, sold_on = p_sold_on
  where id = v_commission_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- cancel_sale: removes the sale and its commission and puts the lead back as it
-- was before Sold (`previous` of the log row, which goes too). A sold lead can't
-- change in any other way, so nothing newer is lost. If the lead was deleted,
-- only the records are removed. Refused while there are payments.
-- ---------------------------------------------------------------------------
create function public.cancel_sale(p_sale_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_lead_id uuid;
  v_lead public.leads;
  v_commission_id uuid;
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

  select c.id into v_commission_id from public.commissions c where c.sale_id = p_sale_id for update;
  if exists (select 1 from public.commission_payments p where p.commission_id = v_commission_id) then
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

  delete from public.commissions where id = v_commission_id;
  delete from public.sales where id = p_sale_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Payments on one commission. payments_not_exceed refuses more than is owed.
-- ---------------------------------------------------------------------------
create function public.record_commission_payment(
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
  v_id uuid;
begin
  select c.user_id into v_user from public.commissions c where c.id = p_commission_id for update;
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
  returning id into v_id;
  return v_id;
end;
$$;

create function public.update_commission_payment(
  p_payment_id uuid,
  p_amount numeric,
  p_paid_on date,
  p_note text default null
)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_today date := public.require_admin();
  v_commission_id uuid;
begin
  select p.commission_id into v_commission_id
  from public.commission_payments p where p.id = p_payment_id;
  -- The commission before the payment (see the lock order at the top).
  perform 1 from public.commissions where id = v_commission_id for update;
  update public.commission_payments set
    amount = public.money_amount(p_amount, 'amount'),
    paid_on = public.money_day(p_paid_on, v_today, 'payment date'),
    note = public.money_note(p_note)
  where id = p_payment_id;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
end;
$$;

create function public.delete_commission_payment(p_payment_id uuid)
returns void
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_commission_id uuid;
begin
  perform public.require_admin();
  select p.commission_id into v_commission_id
  from public.commission_payments p where p.id = p_payment_id;
  perform 1 from public.commissions where id = v_commission_id for update;
  delete from public.commission_payments where id = p_payment_id;
  if not found then
    raise exception 'Payment not found' using errcode = 'P0002';
  end if;
end;
$$;

-- ---------------------------------------------------------------------------
-- pay_all_commissions(user, paid on, note, expected total) → payments made
--
-- One payment per open commission. The expected total is what the admin saw: if
-- what is owed has changed since, nothing is paid.
-- ---------------------------------------------------------------------------
create function public.pay_all_commissions(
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
begin
  -- In id order, so two calls can't wait for each other.
  perform 1 from public.commissions c where c.user_id = p_user order by c.id for update;

  select coalesce(sum(b.owed), 0) into v_total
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
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- sales_totals(any day of a month, or null for all time) → one row
--
-- SECURITY INVOKER: the admin can read all of it anyway. Paid and owed belong to
-- the sales of that month, whenever they were paid.
-- ---------------------------------------------------------------------------
create function public.sales_totals(p_month date default null)
returns table (sales integer, revenue numeric, commission numeric, paid numeric, owed numeric)
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_from date := coalesce(date_trunc('month', p_month::timestamp)::date, '-infinity');
  v_before date := coalesce((date_trunc('month', p_month::timestamp) + interval '1 month')::date, 'infinity');
begin
  if not public.is_admin() then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  return query
    select count(*)::integer, coalesce(sum(s.sale_amount), 0), coalesce(sum(b.amount), 0),
      coalesce(sum(b.paid), 0), coalesce(sum(b.owed), 0)
    from public.sales s
    left join public.commission_balances b on b.sale_id = s.id
    where s.sold_on >= v_from and s.sold_on < v_before;
end;
$$;

comment on function public.sales_totals(date) is 'Count, revenue, commission, paid and owed of a month''s sales, or of all sales. Admin only.';

revoke execute on function public.mark_sold(uuid, numeric, numeric, date, text, boolean) from public, anon;
revoke execute on function public.update_sale(uuid, numeric, numeric, date, text) from public, anon;
revoke execute on function public.cancel_sale(uuid) from public, anon;
revoke execute on function public.record_commission_payment(uuid, numeric, date, text) from public, anon;
revoke execute on function public.update_commission_payment(uuid, numeric, date, text) from public, anon;
revoke execute on function public.delete_commission_payment(uuid) from public, anon;
revoke execute on function public.pay_all_commissions(uuid, date, text, numeric) from public, anon;
revoke execute on function public.sales_totals(date) from public, anon;
grant execute on function public.mark_sold(uuid, numeric, numeric, date, text, boolean) to authenticated;
grant execute on function public.update_sale(uuid, numeric, numeric, date, text) to authenticated;
grant execute on function public.cancel_sale(uuid) to authenticated;
grant execute on function public.record_commission_payment(uuid, numeric, date, text) to authenticated;
grant execute on function public.update_commission_payment(uuid, numeric, date, text) to authenticated;
grant execute on function public.delete_commission_payment(uuid) to authenticated;
grant execute on function public.pay_all_commissions(uuid, date, text, numeric) to authenticated;
grant execute on function public.sales_totals(date) to authenticated;

-- ---------------------------------------------------------------------------
-- undo_status_change: as before (20261212120000), and now it refuses a change to
-- Sold (undo_sold, 55000). Undoing it here would leave the sale behind; Cancel
-- sale is the way back. The grants stay as they are.
-- ---------------------------------------------------------------------------
create or replace function public.undo_status_change(p_change_id bigint)
returns jsonb
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_change public.status_changes;
  v_lead public.leads;
  v_prev public.leads;
  v_new public.leads;
begin
  if v_uid is null or not exists (
    select 1 from public.profiles p where p.id = v_uid and p.is_active
  ) then
    raise exception 'Not allowed' using errcode = '42501';
  end if;
  if p_change_id is null then
    raise exception 'Invalid arguments' using errcode = '22023';
  end if;

  select * into v_change
  from public.status_changes
  where id = p_change_id and actor_id = v_uid;
  if not found then
    raise exception 'undo_not_found' using errcode = 'P0002';
  end if;
  if v_change.to_status = 'sold' then
    raise exception 'undo_sold' using errcode = '55000';
  end if;
  if v_change.lead_id is null then
    raise exception 'undo_lead_gone' using errcode = '55000';
  end if;

  -- The lead lock is what set_lead_status takes too, so nothing changes the
  -- lead while this runs. A second Undo of the same change waits here, then
  -- finds the row gone.
  select * into v_lead from public.leads where id = v_change.lead_id for update;
  if not found then
    raise exception 'undo_lead_gone' using errcode = '55000';
  end if;
  perform 1 from public.status_changes where id = p_change_id for update;
  if not found then
    raise exception 'undo_not_found' using errcode = 'P0002';
  end if;

  if v_change.created_at <= now() - interval '15 seconds' then
    raise exception 'undo_too_late' using errcode = '55000';
  end if;
  if exists (
    select 1 from public.status_changes c
    where c.lead_id = v_lead.id and c.id > p_change_id
  ) then
    raise exception 'undo_superseded' using errcode = '55000';
  end if;
  if v_lead.pending_transfer_id is not null then
    raise exception 'undo_locked' using errcode = '55000';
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
  where l.id = v_lead.id
  returning l.* into v_new;

  delete from public.status_changes where id = p_change_id;

  return jsonb_build_object(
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
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- History row, so the migration shows up in `supabase migration list`.
-- ---------------------------------------------------------------------------
insert into supabase_migrations.schema_migrations (version, name)
values ('20261213100000', 'sales')
on conflict do nothing;
