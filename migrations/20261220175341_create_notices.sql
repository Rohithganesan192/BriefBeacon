-- BriefBeacon Database Migration (Initial - Not Yet Applied)
-- Single data model: public.notices
-- Fields mapped to Notice TypeScript interface:
--   id, title, description, category, expiresAt, createdAt, updatedAt, createdBy
--
-- Reference: AWS Amplify Gen 3 PostgreSQL migrations & Row Level Security (RLS)
-- https://docs.aws.amazon.com/amplify/latest/userguide/
--
-- Permissions model:
--   - public / anon: NO database access (all privileges revoked, no policies).
--   - authenticated:
--       SELECT: ALL notices (active and expired, regardless of creator).
--       INSERT: own notices only (created_by defaulted by PostgreSQL auth.uid(),
--               client cannot supply created_by; expires_at > now()).
--       UPDATE: own notices only (mutable columns only; ownership immutable).
--       DELETE: own notices only (created_by = auth.uid()).
--
-- Categories: 'academic', 'placement', 'events', 'general'.
--
-- NOTE: Verify auth.uid() and auth."user"(id) compatibility when applying locally
-- via `aws amplifygen3 local run` / local migration commands.

create table if not exists public.notices (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(btrim(title)) between 3 and 140),
  description text not null check (char_length(btrim(description)) between 10 and 2000),
  category text not null check (
    category in ('academic', 'placement', 'events', 'general')
  ),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  created_by text not null default auth.uid()
    check (char_length(btrim(created_by)) > 0)
    references auth."user"(id) on delete cascade,
  constraint notices_expires_after_created check (expires_at > created_at)
);

-- Keep updated_at current on row modifications with locked search_path.
create or replace function public.set_notices_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists notices_set_updated_at on public.notices;
create trigger notices_set_updated_at
  before update on public.notices
  for each row
  execute function public.set_notices_updated_at();

-- Indexes for common feed queries and ownership checks.
create index if not exists notices_expires_at_idx on public.notices (expires_at);
create index if not exists notices_category_idx on public.notices (category);
create index if not exists notices_created_by_idx on public.notices (created_by);

-- Enforce strict database-level access control with RLS enabled.
-- FORCE is omitted so table-owner migrations and admin maintenance remain safe
-- while anon and authenticated roles are always subject to RLS policies.
alter table public.notices enable row level security;

-- Revoke all implicit or inherited permissions before granting least privilege.
revoke all on table public.notices from public;
revoke all on table public.notices from anon;
revoke all on table public.notices from authenticated;

-- Authenticated role: column-level least privilege for INSERT and UPDATE.
-- id, created_at, updated_at, and created_by are database-managed on INSERT
-- (created_by defaults to auth.uid() — client cannot supply an owner ID).
-- created_by is also omitted from UPDATE so ownership is immutable.
grant select, delete on table public.notices to authenticated;
grant insert (title, description, category, expires_at)
  on table public.notices to authenticated;
grant update (title, description, category, expires_at)
  on table public.notices to authenticated;

-- Drop policy names defensively to avoid duplicate-policy errors on fresh setups.
drop policy if exists "notices_select_anon_active" on public.notices;
drop policy if exists "notices_select_authenticated" on public.notices;
drop policy if exists "notices_insert_own" on public.notices;
drop policy if exists "notices_update_own" on public.notices;
drop policy if exists "notices_delete_own" on public.notices;

-- 1. Authenticated users: read ALL notices (active and expired, any creator).
create policy "notices_select_authenticated"
  on public.notices
  for select
  to authenticated
  using (true);

-- 2. Authenticated users: insert only notices attributed to themselves with future expiry.
create policy "notices_insert_own"
  on public.notices
  for insert
  to authenticated
  with check (
    (select auth.uid()) is not null
    and (select auth.uid()) = created_by
    and expires_at > now()
  );

-- 3. Authenticated users: update only their own notices, without changing ownership.
create policy "notices_update_own"
  on public.notices
  for update
  to authenticated
  using (
    (select auth.uid()) is not null
    and (select auth.uid()) = created_by
  )
  with check (
    (select auth.uid()) is not null
    and (select auth.uid()) = created_by
  );

-- 4. Authenticated users: delete only their own notices.
create policy "notices_delete_own"
  on public.notices
  for delete
  to authenticated
  using (
    (select auth.uid()) is not null
    and (select auth.uid()) = created_by
  );
