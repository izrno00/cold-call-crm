-- M0 base migration: extensions, all enums, profiles, helper functions.
-- See docs/DB.md §1, §2.1, §4, §5, §6.

-- ---------------------------------------------------------------------------
-- Extensions
-- ---------------------------------------------------------------------------
create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums (DB.md §1). All created now; later milestones use them.
-- ---------------------------------------------------------------------------
create type public.user_role as enum ('admin', 'caller');
create type public.lead_status as enum (
  'new', 'no_answer', 'call_later', 'demo_awaiting',
  'demo_sent', 'pending_payment', 'sold', 'lost'
);
create type public.lost_reason as enum (
  'not_interested', 'has_someone', 'too_expensive',
  'business_closed', 'wrong_number', 'demo_not_bought'
);
create type public.demo_channel as enum ('email', 'whatsapp', 'facebook', 'instagram');
create type public.website_kind as enum ('web', 'social', 'booking', 'none');
create type public.list_source as enum ('import', 'manual', 'merge', 'transfer');
create type public.transfer_status as enum ('pending', 'accepted', 'declined', 'cancelled');
create type public.invite_status as enum ('pending', 'accepted', 'revoked');
create type public.notification_type as enum (
  'demo_sent', 'sold', 'payment_recorded', 'transfer_received',
  'transfer_accepted', 'transfer_declined', 'audit_finished', 'audit_failed'
);
create type public.audit_status as enum ('queued', 'running', 'done', 'failed');
create type public.audit_step as enum ('fetch', 'pagespeed', 'ranking', 'analyze', 'finalize');
create type public.audit_rating as enum ('good', 'average', 'bad');
create type public.report_language as enum ('en', 'hr');

-- ---------------------------------------------------------------------------
-- set_updated_at(): generic trigger for tables with updated_at
-- ---------------------------------------------------------------------------
create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

revoke execute on function public.set_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- profiles (DB.md §2.1). Email is NOT stored here (it stays in auth.users).
-- ---------------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username extensions.citext unique
    constraint profiles_username_format check (username ~* '^[a-z0-9_.-]{3,30}$'),
  role public.user_role not null default 'caller',
  is_active boolean not null default true,
  deactivated_at timestamptz,
  timezone text not null default 'Europe/Zagreb',
  report_language public.report_language not null default 'en',
  morning_email_enabled boolean not null default true,
  last_morning_email_on date,
  audit_daily_limit integer not null default 10
    constraint profiles_audit_daily_limit_nonneg check (audit_daily_limit >= 0),
  ranking_check_allowed boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.profiles is 'One row per auth user. Readable by every signed-in user (no emails stored).';

create trigger profiles_set_updated_at
  before update on public.profiles
  for each row execute function public.set_updated_at();

alter table public.profiles enable row level security;

-- Privileges: anon gets nothing; authenticated may read all rows and update
-- only the self-service columns. Role, active state and audit settings change
-- through admin RPCs only (later milestones).
revoke all on table public.profiles from anon, authenticated;
grant select on table public.profiles to authenticated;
grant update (username, timezone, report_language, morning_email_enabled)
  on table public.profiles to authenticated;

create policy "profiles: signed-in users can read"
  on public.profiles for select
  to authenticated
  using (true);

create policy "profiles: users update own row"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()))
  with check (id = (select auth.uid()));

-- ---------------------------------------------------------------------------
-- is_admin(): role check used by policies and RPCs (DB.md §4)
-- ---------------------------------------------------------------------------
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'admin'
      and is_active
  );
$$;

revoke execute on function public.is_admin() from public, anon;
grant execute on function public.is_admin() to authenticated;

-- ---------------------------------------------------------------------------
-- on_auth_user_created: create the profile row (DB.md §5).
-- M1 extends this to mark matching invites accepted.
-- ---------------------------------------------------------------------------
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id)
  values (new.id)
  on conflict (id) do nothing;
  return new;
end;
$$;

revoke execute on function public.handle_new_user() from public, anon, authenticated;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Backfill users that signed up before this migration (the owner account).
insert into public.profiles (id)
select id from auth.users
on conflict (id) do nothing;
