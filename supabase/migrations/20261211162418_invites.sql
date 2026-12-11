-- M1: invites, onboarding acceptance trigger, timezone guard.
-- See docs/DB.md §2.1, §2.2, §4, §5.

-- ---------------------------------------------------------------------------
-- invites (DB.md §2.2)
-- inviteUserByEmail creates the auth user (and, through handle_new_user, the
-- profile) when the invite is SENT, so user_id is known from the start.
-- ---------------------------------------------------------------------------
create table public.invites (
  id uuid primary key default gen_random_uuid(),
  email extensions.citext not null,
  invited_by uuid not null default auth.uid() references public.profiles (id),
  status public.invite_status not null default 'pending',
  user_id uuid references public.profiles (id) on delete set null,
  last_sent_at timestamptz not null default now(),
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint invites_accepted_has_date check (status <> 'accepted' or accepted_at is not null),
  constraint invites_revoked_has_date check (status <> 'revoked' or revoked_at is not null)
);

comment on table public.invites is 'Admin-only. One row per invite; pending invites are unique per email.';

-- One pending invite per email (citext, so case-insensitive).
create unique index invites_pending_email_key on public.invites (email) where status = 'pending';
-- FK indexes.
create index invites_invited_by_idx on public.invites (invited_by);
create index invites_user_id_idx on public.invites (user_id);

create trigger invites_set_updated_at
  before update on public.invites
  for each row execute function public.set_updated_at();

alter table public.invites enable row level security;

revoke all on table public.invites from anon, authenticated;
grant select, insert, update, delete on table public.invites to authenticated;

create policy "invites: admin can read"
  on public.invites for select
  to authenticated
  using ((select public.is_admin()));

create policy "invites: admin can insert"
  on public.invites for insert
  to authenticated
  with check ((select public.is_admin()));

create policy "invites: admin can update"
  on public.invites for update
  to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy "invites: admin can delete"
  on public.invites for delete
  to authenticated
  using ((select public.is_admin()));

-- ---------------------------------------------------------------------------
-- on_profile_onboarded: mark the invite accepted when the invitee picks a
-- username (onboarding). Replaces the plan to do this in handle_new_user,
-- which fires at invite time, not acceptance.
-- Definer: the invitee is a caller and can't update invites under RLS.
-- ---------------------------------------------------------------------------
create function public.handle_profile_onboarded()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.invites
  set status = 'accepted',
      accepted_at = now()
  where user_id = new.id
    and status = 'pending';
  return new;
end;
$$;

revoke execute on function public.handle_profile_onboarded() from public, anon, authenticated;

create trigger on_profile_onboarded
  after update of username on public.profiles
  for each row
  when (old.username is null and new.username is not null)
  execute function public.handle_profile_onboarded();

-- ---------------------------------------------------------------------------
-- profiles_check_timezone: users update profiles.timezone directly, and one
-- unknown name would break the per-user time maths (dashboard, morning email).
-- ---------------------------------------------------------------------------
create function public.profiles_check_timezone()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from pg_catalog.pg_timezone_names where name = new.timezone
  ) then
    raise exception 'Unknown timezone: %', new.timezone
      using errcode = '22023'; -- invalid_parameter_value
  end if;
  return new;
end;
$$;

revoke execute on function public.profiles_check_timezone() from public, anon, authenticated;

create trigger profiles_check_timezone
  before insert or update of timezone on public.profiles
  for each row execute function public.profiles_check_timezone();
