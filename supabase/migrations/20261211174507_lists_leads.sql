-- M2 task 1: lists and leads (final shape), RLS, guard trigger, list_summaries.
-- See docs/DB.md §2.3, §2.5, §3, §4, §5.
-- transfer_id / pending_transfer_id have NO foreign key yet: `transfers`
-- arrives in M6, which adds both FKs.

-- ---------------------------------------------------------------------------
-- lists (DB.md §2.3)
-- ---------------------------------------------------------------------------
create table public.lists (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  name text not null,
  note text,
  source public.list_source not null default 'manual',
  sent_by uuid references public.profiles (id) on delete set null,
  transfer_id uuid, -- FK → transfers added in M6
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint lists_name_not_blank check (char_length(btrim(name)) between 1 and 100)
);

comment on table public.lists is 'A user''s lead list. Created by hand (manual), by import_leads, merge_lists or a transfer.';

create index lists_owner_created_idx on public.lists (owner_id, created_at desc);
create index lists_sent_by_idx on public.lists (sent_by) where sent_by is not null;

create trigger lists_set_updated_at
  before update on public.lists
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- leads (DB.md §2.5): all columns now, so M3 needs no ALTER.
-- ---------------------------------------------------------------------------
create table public.leads (
  id uuid primary key default gen_random_uuid(),
  list_id uuid not null references public.lists (id) on delete cascade,
  owner_id uuid not null references public.profiles (id) on delete cascade,
  -- template fields
  company text not null,
  phone text,
  phone_normalized text,
  website_url text,
  website_domain text,
  website_kind public.website_kind not null default 'none',
  booking_url text,
  type text,
  city text,
  country text,
  google_url text,
  place_id text,
  -- contact and enrichment
  owner_name text,
  email text,
  facebook_url text,
  instagram_url text,
  working_hours jsonb,
  google_rating numeric(2, 1),
  google_reviews int,
  -- status
  status public.lead_status not null default 'new',
  status_changed_at timestamptz,
  callback_at timestamptz,
  demo_channel public.demo_channel,
  demo_contact text,
  demo_link text,
  demo_note text,
  demo_sent_at timestamptz,
  agreed_price numeric(12, 2),
  lost_reason public.lost_reason,
  follow_up_at timestamptz,
  -- counters (maintained by RPCs)
  call_count int not null default 0,
  last_call_at timestamptz,
  last_call_status public.lead_status,
  -- other
  notes text,
  pending_transfer_id uuid, -- FK → transfers added in M6
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint leads_company_not_blank check (char_length(btrim(company)) > 0),
  constraint leads_rating_range check (google_rating is null or google_rating between 0 and 5),
  constraint leads_call_later_needs_callback check (status <> 'call_later' or callback_at is not null),
  constraint leads_demo_needs_contact check (
    status not in ('demo_awaiting', 'pending_payment')
    or (demo_channel is not null and demo_contact is not null)
  ),
  constraint leads_pending_payment_needs_price check (status <> 'pending_payment' or agreed_price is not null),
  constraint leads_demo_sent_needs_link check (status <> 'demo_sent' or demo_link is not null),
  constraint leads_lost_reason_only_when_lost check (lost_reason is null or status = 'lost')
);

create index leads_owner_list_status_idx on public.leads (owner_id, list_id, status);
create index leads_list_created_idx on public.leads (list_id, created_at);
create index leads_place_id_idx on public.leads (place_id);
create index leads_phone_normalized_idx on public.leads (phone_normalized);
create index leads_owner_callback_idx on public.leads (owner_id, callback_at) where status = 'call_later';
create index leads_owner_follow_up_idx on public.leads (owner_id, follow_up_at) where follow_up_at is not null;
create index leads_owner_domain_idx on public.leads (owner_id, website_domain);
create index leads_admin_queue_idx on public.leads (status) where status in ('demo_awaiting', 'pending_payment');
-- Used by the lists delete policy and by transfers (M6).
create index leads_locked_idx on public.leads (list_id) where pending_transfer_id is not null;

create trigger leads_set_updated_at
  before update on public.leads
  for each row execute function public.set_updated_at();

-- ---------------------------------------------------------------------------
-- leads_classify_guard: owner_id always follows the list's owner, and
-- lost_reason is cleared unless the status is 'lost'.
-- Security invoker: a caller can only see their own lists, so a foreign or
-- missing list reads as null and is rejected.
-- ---------------------------------------------------------------------------
create function public.leads_classify_guard()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_owner uuid;
begin
  select l.owner_id into v_owner from public.lists l where l.id = new.list_id;
  if v_owner is null then
    raise exception 'List not found' using errcode = '42501';
  end if;
  new.owner_id := v_owner;
  if new.status <> 'lost' then
    new.lost_reason := null;
  end if;
  return new;
end;
$$;

revoke execute on function public.leads_classify_guard() from public, anon, authenticated;

create trigger leads_classify_guard
  before insert or update on public.leads
  for each row execute function public.leads_classify_guard();

-- ---------------------------------------------------------------------------
-- RLS: lists
-- ---------------------------------------------------------------------------
alter table public.lists enable row level security;

revoke all on table public.lists from anon, authenticated;
grant select, delete on table public.lists to authenticated;
grant insert (name, owner_id, source) on table public.lists to authenticated;
grant update (name) on table public.lists to authenticated;

create policy "lists: owner can read"
  on public.lists for select
  to authenticated
  using (owner_id = (select auth.uid()));

-- Imports and merges go through RPCs, so a direct insert is always a manual list.
create policy "lists: owner can create manual lists"
  on public.lists for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and source = 'manual'
    and sent_by is null
    and transfer_id is null
  );

create policy "lists: owner can update"
  on public.lists for update
  to authenticated
  using (owner_id = (select auth.uid()))
  with check (owner_id = (select auth.uid()));

create policy "lists: owner can delete unlocked"
  on public.lists for delete
  to authenticated
  using (
    owner_id = (select auth.uid())
    and not exists (
      select 1 from public.leads l
      where l.list_id = lists.id and l.pending_transfer_id is not null
    )
  );

-- ---------------------------------------------------------------------------
-- RLS: leads
-- Status, counters, follow-up and transfer columns are NOT writable.
-- ---------------------------------------------------------------------------
alter table public.leads enable row level security;

revoke all on table public.leads from anon, authenticated;
grant select, delete on table public.leads to authenticated;
grant insert (
  list_id, owner_id, company, phone, phone_normalized, website_url, website_domain,
  website_kind, booking_url, type, city, country, google_url, place_id, owner_name,
  email, facebook_url, instagram_url, working_hours, google_rating, google_reviews, notes
) on table public.leads to authenticated;
grant update (
  company, phone, phone_normalized, website_url, website_domain, website_kind,
  booking_url, type, city, country, google_url, place_id, owner_name, email,
  facebook_url, instagram_url, working_hours, google_rating, google_reviews, notes
) on table public.leads to authenticated;

create policy "leads: owner can read"
  on public.leads for select
  to authenticated
  using (owner_id = (select auth.uid()));

-- The admin's queue, follow-up overview and sold views (read only).
create policy "leads: admin can read active"
  on public.leads for select
  to authenticated
  using (
    (select public.is_admin())
    and (
      status in ('demo_awaiting', 'demo_sent', 'pending_payment', 'sold')
      or follow_up_at is not null
    )
  );

create policy "leads: owner can insert into own list"
  on public.leads for insert
  to authenticated
  with check (
    owner_id = (select auth.uid())
    and exists (
      select 1 from public.lists l
      where l.id = list_id and l.owner_id = (select auth.uid())
    )
  );

create policy "leads: owner can update unlocked"
  on public.leads for update
  to authenticated
  using (owner_id = (select auth.uid()) and pending_transfer_id is null)
  with check (owner_id = (select auth.uid()));

create policy "leads: owner can delete unlocked"
  on public.leads for delete
  to authenticated
  using (owner_id = (select auth.uid()) and pending_transfer_id is null);

-- ---------------------------------------------------------------------------
-- View list_summaries (DB.md §3): lists.* + lead_count + sender username.
-- security_invoker, so RLS on lists and leads applies to the caller.
-- ---------------------------------------------------------------------------
create view public.list_summaries
with (security_invoker = true)
as
select
  l.*,
  (select count(*) from public.leads ld where ld.list_id = l.id)::int as lead_count,
  p.username::text as sent_by_username
from public.lists l
left join public.profiles p on p.id = l.sent_by;

revoke all on table public.list_summaries from anon, authenticated;
grant select on table public.list_summaries to authenticated;
