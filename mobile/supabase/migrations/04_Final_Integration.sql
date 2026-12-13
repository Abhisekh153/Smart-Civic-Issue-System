-- ============================================================================
-- 04_Final_Integration.sql
-- Consolidated incremental migration for Smart Civic Issue System (Civic Lens)
-- Safe to run on an existing Supabase project that already has:
--   - public.civic_reports
--   - public.civic_report_images
--   - private storage bucket 'civic-reports' + 3 citizen storage policies
-- Preserves all existing tables, accounts, buckets, and data.
-- ============================================================================

begin;

-- 1. Ensure optional address column exists on civic_reports
alter table public.civic_reports
  add column if not exists address text;

-- 2. Ensure civic_report_images exists with expected columns and FK
create table if not exists public.civic_report_images (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.civic_reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  image_path text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  unique (report_id, sort_order)
);

-- 3. Administrator role registry
create table if not exists public.civic_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

-- 4. Immutable complaint status history & admin remarks
create table if not exists public.civic_events (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.civic_reports(id) on delete cascade,
  old_status text,
  new_status text not null,
  admin_remark text,
  updated_at timestamptz not null default now()
);

-- 5. Enable Row Level Security
alter table public.civic_admins enable row level security;
alter table public.civic_report_images enable row level security;
alter table public.civic_events enable row level security;

-- 6. Least-privilege table & column grants (no unrestricted citizen UPDATE/DELETE)
revoke all on public.civic_admins, public.civic_events, public.civic_report_images, public.civic_reports
  from public, anon, authenticated;

grant select on public.civic_admins, public.civic_events, public.civic_report_images, public.civic_reports
  to authenticated;

grant insert (user_id, description, image_path, latitude, longitude, category, severity, status, address)
  on public.civic_reports to authenticated;

grant insert (user_id, report_id, image_path, sort_order)
  on public.civic_report_images to authenticated;

-- 7. Policies (preserves existing citizen policies on civic_reports & storage.objects)
drop policy if exists civic_self on public.civic_admins;
create policy civic_self on public.civic_admins
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists civic_staff on public.civic_reports;
create policy civic_staff on public.civic_reports
  for select to authenticated
  using (exists (select 1 from public.civic_admins where user_id = auth.uid()));

drop policy if exists civic_initial on public.civic_reports;
create policy civic_initial on public.civic_reports
  as restrictive for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'submitted'
    and (image_path is null or split_part(image_path, '/', 1) = auth.uid()::text)
  );

drop policy if exists civic_photos on public.civic_report_images;
create policy civic_photos on public.civic_report_images
  for select to authenticated
  using (
    exists (
      select 1 from public.civic_reports r
      where r.id = report_id and r.user_id = civic_report_images.user_id
    )
  );

drop policy if exists civic_attach on public.civic_report_images;
create policy civic_attach on public.civic_report_images
  for insert to authenticated
  with check (
    user_id = auth.uid()
    and split_part(image_path, '/', 1) = auth.uid()::text
    and exists (
      select 1 from public.civic_reports r
      where r.id = report_id and r.user_id = auth.uid()
    )
  );

drop policy if exists civic_timeline on public.civic_events;
create policy civic_timeline on public.civic_events
  for select to authenticated
  using (exists (select 1 from public.civic_reports r where r.id = report_id));

drop policy if exists civic_staff_images on storage.objects;
create policy civic_staff_images on storage.objects
  for select to authenticated
  using (
    bucket_id = 'civic-reports'
    and exists (select 1 from public.civic_admins where user_id = auth.uid())
  );

-- 8. Admin-only citizen directory RPC
create or replace function public.civic_people()
returns table (
  user_id uuid,
  name text,
  email text,
  phone text,
  created_at timestamptz
)
language sql
security definer
stable
set search_path = ''
as $$
  select
    u.id,
    coalesce(nullif(u.raw_user_meta_data->>'full_name', ''), split_part(u.email, '@', 1), 'Citizen'),
    u.email::text,
    coalesce(u.phone, u.raw_user_meta_data->>'phone', ''),
    u.created_at
  from auth.users u
  where exists (select 1 from public.civic_admins a where a.user_id = auth.uid())
    and not exists (select 1 from public.civic_admins a where a.user_id = u.id)
$$;

-- 9. Admin-only status update & remark RPC
create or replace function public.civic_change(rid uuid, next_status text, note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous text;
begin
  if not exists (select 1 from public.civic_admins where user_id = auth.uid()) then
    raise insufficient_privilege;
  end if;
  select status into strict previous from public.civic_reports where id = rid for update;
  update public.civic_reports set status = next_status where id = rid;
  insert into public.civic_events (report_id, old_status, new_status, admin_remark)
  values (rid, previous, next_status, left(note, 2000));
end $$;

-- 10. Server-side initial timeline & cover-image sync triggers
create or replace function public.civic_start()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.civic_events (report_id, new_status)
  values (new.id, new.status);

  if new.image_path is not null then
    insert into public.civic_report_images (report_id, user_id, image_path, sort_order)
    values (new.id, new.user_id, new.image_path, 0)
    on conflict (report_id, sort_order) do nothing;
  end if;

  return new;
end $$;

drop trigger if exists civic_initial_event on public.civic_reports;
create trigger civic_initial_event
  after insert on public.civic_reports
  for each row execute function public.civic_start();

create or replace function public.civic_sync_cover_image()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sort_order = 0 then
    update public.civic_reports
    set image_path = new.image_path
    where id = new.report_id and image_path is null;
  end if;
  return new;
end $$;

drop trigger if exists civic_cover_image_sync on public.civic_report_images;
create trigger civic_cover_image_sync
  after insert on public.civic_report_images
  for each row execute function public.civic_sync_cover_image();

-- 11. Function execute permissions & PostgREST schema reload
revoke execute on function
  public.civic_people(),
  public.civic_change(uuid, text, text),
  public.civic_start(),
  public.civic_sync_cover_image()
  from public, anon, authenticated;

grant execute on function
  public.civic_people(),
  public.civic_change(uuid, text, text)
  to authenticated;

notify pgrst, 'reload schema';

commit;
