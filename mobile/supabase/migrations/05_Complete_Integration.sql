-- ============================================================================
-- 05_Complete_Integration.sql
-- Consolidated incremental migration for:
--   SMART CIVIC ISSUE SYSTEM (Civic Lens) - Department & Resolution Module
--
-- Target: Existing Supabase project containing:
--   - public.civic_reports
--   - public.civic_report_images
--   - private bucket 'civic-reports' + 3 citizen storage policies
--   - existing citizen accounts & RLS policies
--
-- Safe, transactional, and repeatable. Does NOT drop existing data/accounts.
-- ============================================================================

begin;

-- --------------------------------------------------------------------------
-- 1. Check for duplicate (report_id, sort_order) before creating unique index
-- --------------------------------------------------------------------------
do $$
begin
  if exists (
    select 1
    from public.civic_report_images
    group by report_id, sort_order
    having count(*) > 1
  ) then
    raise exception 'Duplicate (report_id, sort_order) rows exist in public.civic_report_images. Resolve duplicates before running this migration.';
  end if;
end $$;

create unique index if not exists civic_report_images_report_sort_uidx
  on public.civic_report_images (report_id, sort_order);

-- --------------------------------------------------------------------------
-- 2. Departments & Department Officers
-- --------------------------------------------------------------------------
create table if not exists public.departments (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  slug text not null unique,
  description text,
  mapped_categories text[] not null default '{}',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

insert into public.departments (name, slug, description, mapped_categories)
values
  ('Public Works Department', 'public-works', 'Road damage, potholes, broken footpaths.', array['Road damage']),
  ('Sanitation Department', 'sanitation', 'Garbage, waste collection and cleanliness.', array['Garbage']),
  ('Water Supply Department', 'water-supply', 'Water leakage, broken pipes, water supply issues.', array['Water supply']),
  ('Electrical Department', 'electrical', 'Streetlights and public lighting issues.', array['Streetlight', 'Streetlights']),
  ('Drainage Department', 'drainage', 'Blocked drains and waterlogging.', array['Drainage']),
  ('Public Safety Department', 'public-safety', 'Public safety-related infrastructure complaints.', array['Public safety']),
  ('General Administration', 'general-admin', 'Other and unclassified complaints.', array['Other'])
on conflict (slug) do update set
  name = excluded.name,
  description = excluded.description,
  mapped_categories = excluded.mapped_categories;

create table if not exists public.civic_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.department_officers (
  user_id uuid primary key references auth.users(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete cascade,
  title text not null default 'Department Officer',
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

create index if not exists department_officers_dept_idx
  on public.department_officers (department_id);

-- --------------------------------------------------------------------------
-- 3. Extend civic_reports & safely update status CHECK constraint
-- --------------------------------------------------------------------------
alter table public.civic_reports
  add column if not exists address text,
  add column if not exists assigned_department_id uuid references public.departments(id) on delete set null,
  add column if not exists assigned_at timestamptz,
  add column if not exists updated_at timestamptz not null default now(),
  add column if not exists resolved_at timestamptz;

create index if not exists civic_reports_assigned_dept_idx
  on public.civic_reports (assigned_department_id);

do $$
declare
  c_name text;
begin
  for c_name in
    select conname
    from pg_constraint
    where conrelid = 'public.civic_reports'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%status%'
  loop
    execute format('alter table public.civic_reports drop constraint %I', c_name);
  end loop;
end $$;

alter table public.civic_reports
  add constraint civic_reports_status_check
  check (status in (
    'submitted',
    'under_review',
    'assigned',
    'in_progress',
    'pending_verification',
    'resolved',
    'rejected'
  ));

-- --------------------------------------------------------------------------
-- 4. Ensure civic_report_images, complaint_assignments, resolution_proofs, civic_events
-- --------------------------------------------------------------------------
create table if not exists public.civic_report_images (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.civic_reports(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  image_path text not null,
  sort_order integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.complaint_assignments (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.civic_reports(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete restrict,
  assigned_by uuid references auth.users(id) on delete set null,
  note text,
  is_current boolean not null default true,
  assigned_at timestamptz not null default now()
);

create index if not exists complaint_assignments_report_idx
  on public.complaint_assignments (report_id, assigned_at desc);

create table if not exists public.resolution_proofs (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.civic_reports(id) on delete cascade,
  department_id uuid not null references public.departments(id) on delete restrict,
  uploaded_by uuid not null references auth.users(id) on delete cascade,
  image_path text not null,
  completion_remark text,
  verification_status text not null default 'pending'
    check (verification_status in ('pending', 'approved', 'returned')),
  verified_by uuid references auth.users(id) on delete set null,
  verification_remark text,
  created_at timestamptz not null default now(),
  verified_at timestamptz
);

create index if not exists resolution_proofs_report_idx
  on public.resolution_proofs (report_id, created_at desc);

create table if not exists public.civic_events (
  id bigint generated always as identity primary key,
  report_id uuid not null references public.civic_reports(id) on delete cascade,
  old_status text,
  new_status text not null,
  action_type text not null default 'status_update',
  actor_id uuid references auth.users(id) on delete set null,
  actor_role text not null default 'system',
  department_id uuid references public.departments(id) on delete set null,
  admin_remark text,
  citizen_visible boolean not null default true,
  updated_at timestamptz not null default now()
);

-- If civic_events already existed from an earlier pilot, add new columns safely
alter table public.civic_events
  add column if not exists action_type text not null default 'status_update',
  add column if not exists actor_id uuid references auth.users(id) on delete set null,
  add column if not exists actor_role text not null default 'system',
  add column if not exists department_id uuid references public.departments(id) on delete set null,
  add column if not exists citizen_visible boolean not null default true;

create index if not exists civic_events_report_idx
  on public.civic_events (report_id, id);

-- --------------------------------------------------------------------------
-- 5. Enable RLS & Least-Privilege Grants
-- --------------------------------------------------------------------------
alter table public.departments enable row level security;
alter table public.civic_admins enable row level security;
alter table public.department_officers enable row level security;
alter table public.complaint_assignments enable row level security;
alter table public.resolution_proofs enable row level security;
alter table public.civic_report_images enable row level security;
alter table public.civic_events enable row level security;

revoke all on
  public.departments,
  public.civic_admins,
  public.department_officers,
  public.complaint_assignments,
  public.resolution_proofs,
  public.civic_events,
  public.civic_report_images,
  public.civic_reports
  from public, anon, authenticated;

grant select on
  public.departments,
  public.civic_admins,
  public.department_officers,
  public.complaint_assignments,
  public.resolution_proofs,
  public.civic_events,
  public.civic_report_images,
  public.civic_reports
  to authenticated;

grant select on public.departments to anon;

grant insert (user_id, description, image_path, latitude, longitude, category, severity, status, address)
  on public.civic_reports to authenticated;

grant insert (user_id, report_id, image_path, sort_order)
  on public.civic_report_images to authenticated;

-- --------------------------------------------------------------------------
-- 6. Non-Recursive Security Helper Functions
-- --------------------------------------------------------------------------
create or replace function public.is_civic_admin()
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1 from public.civic_admins where user_id = auth.uid()
  );
$$;

create or replace function public.current_officer_department()
returns uuid
language sql
security definer
stable
set search_path = ''
as $$
  select department_id
  from public.department_officers
  where user_id = auth.uid() and is_active = true
  limit 1;
$$;

create or replace function public.is_department_officer(dept_id uuid)
returns boolean
language sql
security definer
stable
set search_path = ''
as $$
  select exists (
    select 1
    from public.department_officers
    where user_id = auth.uid()
      and is_active = true
      and department_id = dept_id
  );
$$;

-- --------------------------------------------------------------------------
-- 7. Row Level Security Policies
-- --------------------------------------------------------------------------
drop policy if exists civic_departments_read on public.departments;
create policy civic_departments_read on public.departments
  for select to anon, authenticated
  using (is_active = true or public.is_civic_admin());

drop policy if exists civic_self on public.civic_admins;
create policy civic_self on public.civic_admins
  for select to authenticated
  using (user_id = auth.uid());

drop policy if exists civic_officer_self on public.department_officers;
create policy civic_officer_self on public.department_officers
  for select to authenticated
  using (user_id = auth.uid() or public.is_civic_admin());

-- Reports: Admins read all; Officers read only their department's assigned reports
-- (Existing citizen "Users can view own reports" and insert policies remain intact)
drop policy if exists civic_staff on public.civic_reports;
create policy civic_staff on public.civic_reports
  for select to authenticated
  using (
    public.is_civic_admin()
    or (
      assigned_department_id is not null
      and assigned_department_id = public.current_officer_department()
    )
  );

drop policy if exists civic_initial on public.civic_reports;
create policy civic_initial on public.civic_reports
  as restrictive for insert to authenticated
  with check (
    user_id = auth.uid()
    and status = 'submitted'
    and assigned_department_id is null
    and (image_path is null or split_part(image_path, '/', 1) = auth.uid()::text)
  );

-- Report images: accessible if user can view the parent report
drop policy if exists civic_photos on public.civic_report_images;
create policy civic_photos on public.civic_report_images
  for select to authenticated
  using (
    exists (
      select 1 from public.civic_reports r
      where r.id = report_id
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

-- Assignments: Admins and the assigned department's officers
drop policy if exists civic_assignments_read on public.complaint_assignments;
create policy civic_assignments_read on public.complaint_assignments
  for select to authenticated
  using (
    public.is_civic_admin()
    or department_id = public.current_officer_department()
  );

-- Resolution proofs: Admins all; Officers their department; Citizens only approved proofs on own resolved reports
drop policy if exists civic_proofs_read on public.resolution_proofs;
create policy civic_proofs_read on public.resolution_proofs
  for select to authenticated
  using (
    public.is_civic_admin()
    or department_id = public.current_officer_department()
    or (
      verification_status = 'approved'
      and exists (
        select 1 from public.civic_reports r
        where r.id = report_id
          and r.user_id = auth.uid()
          and r.status = 'resolved'
      )
    )
  );

-- Events timeline: Admins & assigned officers see all; Citizens see only citizen_visible events on own reports
drop policy if exists civic_timeline on public.civic_events;
create policy civic_timeline on public.civic_events
  for select to authenticated
  using (
    (public.is_civic_admin() and exists (select 1 from public.civic_reports r where r.id = report_id))
    or (
      public.current_officer_department() is not null
      and exists (
        select 1 from public.civic_reports r
        where r.id = report_id and r.assigned_department_id = public.current_officer_department()
      )
    )
    or (
      citizen_visible = true
      and exists (
        select 1 from public.civic_reports r
        where r.id = report_id and r.user_id = auth.uid()
      )
    )
  );

-- --------------------------------------------------------------------------
-- 8. Storage Buckets & Policies (civic-reports + civic-resolutions)
-- --------------------------------------------------------------------------
-- Preserves existing 3 citizen policies on 'civic-reports'.
drop policy if exists civic_staff_images on storage.objects;
create policy civic_staff_images on storage.objects
  for select to authenticated
  using (
    bucket_id = 'civic-reports'
    and public.is_civic_admin()
  );

drop policy if exists civic_officer_images on storage.objects;
create policy civic_officer_images on storage.objects
  for select to authenticated
  using (
    bucket_id = 'civic-reports'
    and public.current_officer_department() is not null
    and exists (
      select 1 from public.civic_reports r
      where r.assigned_department_id = public.current_officer_department()
        and (
          r.image_path = name
          or exists (
            select 1 from public.civic_report_images i
            where i.report_id = r.id and i.image_path = name
          )
        )
    )
  );

-- Private resolution proof bucket (10 MB, JPEG/PNG/WebP)
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('civic-resolutions', 'civic-resolutions', false, 10485760, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = false,
  file_size_limit = 10485760,
  allowed_mime_types = array['image/jpeg', 'image/png', 'image/webp'];

-- Path format for resolution images: <report_id>/<filename>
drop policy if exists civic_resolution_officer_upload on storage.objects;
create policy civic_resolution_officer_upload on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'civic-resolutions'
    and public.current_officer_department() is not null
    and exists (
      select 1 from public.civic_reports r
      where r.id::text = (storage.foldername(name))[1]
        and r.assigned_department_id = public.current_officer_department()
        and r.status in ('assigned', 'in_progress')
    )
  );

drop policy if exists civic_resolution_staff_read on storage.objects;
create policy civic_resolution_staff_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'civic-resolutions'
    and (
      public.is_civic_admin()
      or (
        public.current_officer_department() is not null
        and exists (
          select 1 from public.civic_reports r
          where r.id::text = (storage.foldername(name))[1]
            and r.assigned_department_id = public.current_officer_department()
        )
      )
    )
  );

drop policy if exists civic_resolution_citizen_read on storage.objects;
create policy civic_resolution_citizen_read on storage.objects
  for select to authenticated
  using (
    bucket_id = 'civic-resolutions'
    and exists (
      select 1
      from public.resolution_proofs p
      join public.civic_reports r on r.id = p.report_id
      where p.image_path = name
        and p.verification_status = 'approved'
        and r.user_id = auth.uid()
        and r.status = 'resolved'
    )
  );

-- --------------------------------------------------------------------------
-- 9. Role-Based RPC Functions & Workflow Enforcement
-- --------------------------------------------------------------------------

-- Admin-only citizen directory (excludes admins and department officers)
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
  where public.is_civic_admin()
    and not exists (select 1 from public.civic_admins a where a.user_id = u.id)
    and not exists (select 1 from public.department_officers d where d.user_id = u.id);
$$;

-- Admin review or reject
create or replace function public.civic_review(rid uuid, next_status text, note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous text;
begin
  if not public.is_civic_admin() then
    raise insufficient_privilege;
  end if;

  if next_status not in ('under_review', 'rejected') then
    raise exception 'Invalid review status: %', next_status;
  end if;

  select status into strict previous
  from public.civic_reports where id = rid for update;

  if next_status = 'under_review' and previous <> 'submitted' then
    raise exception 'Only submitted complaints can move to under_review (current: %)', previous;
  end if;

  if next_status = 'rejected' then
    if previous not in ('submitted', 'under_review', 'assigned') then
      raise exception 'Cannot reject complaint in status: %', previous;
    end if;
    if coalesce(trim(note), '') = '' then
      raise exception 'A rejection reason is required.';
    end if;
  end if;

  update public.civic_reports
  set status = next_status,
      updated_at = now()
  where id = rid;

  insert into public.civic_events (
    report_id, old_status, new_status, action_type, actor_id, actor_role, admin_remark, citizen_visible
  )
  values (
    rid, previous, next_status,
    case when next_status = 'rejected' then 'rejected' else 'reviewed' end,
    auth.uid(), 'admin', left(coalesce(note, ''), 2000), true
  );
end $$;

-- Admin assign or reassign department
create or replace function public.civic_assign_department(rid uuid, dept_id uuid, note text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous text;
  prev_dept uuid;
  dept_name text;
  act_type text;
begin
  if not public.is_civic_admin() then
    raise insufficient_privilege;
  end if;

  select name into strict dept_name
  from public.departments where id = dept_id and is_active = true;

  select status, assigned_department_id into strict previous, prev_dept
  from public.civic_reports where id = rid for update;

  if previous not in ('submitted', 'under_review', 'assigned', 'in_progress') then
    raise exception 'Cannot assign complaint in status: %', previous;
  end if;

  act_type := case when prev_dept is null then 'assigned' else 'reassigned' end;

  update public.complaint_assignments
  set is_current = false
  where report_id = rid and is_current = true;

  insert into public.complaint_assignments (report_id, department_id, assigned_by, note, is_current)
  values (rid, dept_id, auth.uid(), left(coalesce(note, ''), 2000), true);

  update public.civic_reports
  set status = 'assigned',
      assigned_department_id = dept_id,
      assigned_at = now(),
      updated_at = now()
  where id = rid;

  insert into public.civic_events (
    report_id, old_status, new_status, action_type, actor_id, actor_role, department_id, admin_remark, citizen_visible
  )
  values (
    rid, previous, 'assigned', act_type, auth.uid(), 'admin', dept_id,
    coalesce(nullif(trim(note), ''), 'Assigned to ' || dept_name), true
  );
end $$;

-- Department officer starts work (assigned -> in_progress)
create or replace function public.civic_officer_start(rid uuid, note text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  officer_dept uuid;
  previous text;
  report_dept uuid;
begin
  officer_dept := public.current_officer_department();
  if officer_dept is null then
    raise insufficient_privilege;
  end if;

  select status, assigned_department_id into strict previous, report_dept
  from public.civic_reports where id = rid for update;

  if report_dept is distinct from officer_dept then
    raise insufficient_privilege;
  end if;

  if previous <> 'assigned' then
    raise exception 'Only assigned complaints can be started (current: %)', previous;
  end if;

  update public.civic_reports
  set status = 'in_progress',
      updated_at = now()
  where id = rid;

  insert into public.civic_events (
    report_id, old_status, new_status, action_type, actor_id, actor_role, department_id, admin_remark, citizen_visible
  )
  values (
    rid, previous, 'in_progress', 'work_started', auth.uid(), 'department_officer', officer_dept,
    coalesce(nullif(trim(note), ''), 'Department started field inspection and repair.'), true
  );
end $$;

-- Department officer adds progress remark while in_progress
create or replace function public.civic_officer_progress(rid uuid, note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  officer_dept uuid;
  previous text;
  report_dept uuid;
begin
  officer_dept := public.current_officer_department();
  if officer_dept is null then
    raise insufficient_privilege;
  end if;

  if coalesce(trim(note), '') = '' then
    raise exception 'Progress remark cannot be empty.';
  end if;

  select status, assigned_department_id into strict previous, report_dept
  from public.civic_reports where id = rid for update;

  if report_dept is distinct from officer_dept then
    raise insufficient_privilege;
  end if;

  if previous <> 'in_progress' then
    raise exception 'Progress remarks can only be added while in_progress (current: %)', previous;
  end if;

  update public.civic_reports set updated_at = now() where id = rid;

  insert into public.civic_events (
    report_id, old_status, new_status, action_type, actor_id, actor_role, department_id, admin_remark, citizen_visible
  )
  values (
    rid, previous, previous, 'progress_update', auth.uid(), 'department_officer', officer_dept,
    left(trim(note), 2000), true
  );
end $$;

-- Department officer submits resolution photograph & remarks -> pending_verification
create or replace function public.civic_officer_submit_resolution(rid uuid, proof_path text, note text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  officer_dept uuid;
  previous text;
  report_dept uuid;
  proof_id uuid;
begin
  officer_dept := public.current_officer_department();
  if officer_dept is null then
    raise insufficient_privilege;
  end if;

  if coalesce(trim(proof_path), '') = '' then
    raise exception 'A resolution photograph is required.';
  end if;

  select status, assigned_department_id into strict previous, report_dept
  from public.civic_reports where id = rid for update;

  if report_dept is distinct from officer_dept then
    raise insufficient_privilege;
  end if;

  if previous not in ('assigned', 'in_progress') then
    raise exception 'Resolution proof can only be submitted from assigned or in_progress (current: %)', previous;
  end if;

  insert into public.resolution_proofs (report_id, department_id, uploaded_by, image_path, completion_remark, verification_status)
  values (rid, officer_dept, auth.uid(), proof_path, left(coalesce(note, ''), 2000), 'pending')
  returning id into proof_id;

  update public.civic_reports
  set status = 'pending_verification',
      updated_at = now()
  where id = rid;

  insert into public.civic_events (
    report_id, old_status, new_status, action_type, actor_id, actor_role, department_id, admin_remark, citizen_visible
  )
  values (
    rid, previous, 'pending_verification', 'resolution_submitted', auth.uid(), 'department_officer', officer_dept,
    coalesce(nullif(trim(note), ''), 'Resolution evidence uploaded for administrator verification.'), true
  );

  return proof_id;
end $$;

-- Admin verifies resolution: approve -> resolved, or return -> in_progress
create or replace function public.civic_verify_resolution(rid uuid, decision text, note text default '')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  previous text;
  report_dept uuid;
  next_st text;
begin
  if not public.is_civic_admin() then
    raise insufficient_privilege;
  end if;

  if decision not in ('approve', 'return') then
    raise exception 'Invalid verification decision: %', decision;
  end if;

  select status, assigned_department_id into strict previous, report_dept
  from public.civic_reports where id = rid for update;

  if previous <> 'pending_verification' then
    raise exception 'Complaint must be pending_verification to verify (current: %)', previous;
  end if;

  if decision = 'return' and coalesce(trim(note), '') = '' then
    raise exception 'Corrective remarks are required when returning work to the department.';
  end if;

  next_st := case when decision = 'approve' then 'resolved' else 'in_progress' end;

  update public.resolution_proofs
  set verification_status = case when decision = 'approve' then 'approved' else 'returned' end,
      verified_by = auth.uid(),
      verification_remark = left(coalesce(note, ''), 2000),
      verified_at = now()
  where id = (
    select id from public.resolution_proofs
    where report_id = rid and verification_status = 'pending'
    order by created_at desc
    limit 1
  );

  update public.civic_reports
  set status = next_st,
      updated_at = now(),
      resolved_at = case when decision = 'approve' then now() else null end
  where id = rid;

  insert into public.civic_events (
    report_id, old_status, new_status, action_type, actor_id, actor_role, department_id, admin_remark, citizen_visible
  )
  values (
    rid, previous, next_st,
    case when decision = 'approve' then 'resolution_approved' else 'resolution_returned' end,
    auth.uid(), 'admin', report_dept,
    coalesce(nullif(trim(note), ''), case when decision = 'approve' then 'Resolution approved by administrator.' else 'Returned to department for rework.' end),
    true
  );
end $$;

-- Backward-compatible civic_change wrapper that enforces lifecycle rules (no bypass)
create or replace function public.civic_change(rid uuid, next_status text, note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if next_status in ('under_review', 'rejected') then
    perform public.civic_review(rid, next_status, note);
  elsif next_status = 'resolved' then
    perform public.civic_verify_resolution(rid, 'approve', note);
  elsif next_status = 'in_progress' then
    if public.is_civic_admin() then
      perform public.civic_verify_resolution(rid, 'return', note);
    else
      perform public.civic_officer_start(rid, note);
    end if;
  else
    raise exception 'Use the dedicated department assignment or verification workflow for status: %', next_status;
  end if;
end $$;

-- Department-specific dashboard statistics
create or replace function public.civic_dept_stats(dept_id uuid default null)
returns table (
  total_assigned bigint,
  assigned bigint,
  in_progress bigint,
  pending_verification bigint,
  resolved bigint
)
language plpgsql
security definer
stable
set search_path = ''
as $$
declare
  target_dept uuid;
begin
  if public.is_civic_admin() then
    target_dept := dept_id;
  else
    target_dept := public.current_officer_department();
    if target_dept is null then
      raise insufficient_privilege;
    end if;
  end if;

  return query
  select
    count(*) filter (where r.assigned_department_id is not null and (target_dept is null or r.assigned_department_id = target_dept)),
    count(*) filter (where r.status = 'assigned' and (target_dept is null or r.assigned_department_id = target_dept)),
    count(*) filter (where r.status = 'in_progress' and (target_dept is null or r.assigned_department_id = target_dept)),
    count(*) filter (where r.status = 'pending_verification' and (target_dept is null or r.assigned_department_id = target_dept)),
    count(*) filter (where r.status = 'resolved' and (target_dept is null or r.assigned_department_id = target_dept))
  from public.civic_reports r;
end $$;

-- --------------------------------------------------------------------------
-- 10. Server-Side Triggers (Initial Timeline & Cover Image Sync)
-- --------------------------------------------------------------------------
create or replace function public.civic_start()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.civic_events (
    report_id, new_status, action_type, actor_id, actor_role, admin_remark, citizen_visible
  )
  values (
    new.id, new.status, 'submitted', new.user_id, 'citizen', 'Complaint submitted by citizen.', true
  );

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

-- --------------------------------------------------------------------------
-- 11. Function Execute Grants & Schema Reload
-- --------------------------------------------------------------------------
revoke execute on function
  public.is_civic_admin(),
  public.current_officer_department(),
  public.is_department_officer(uuid),
  public.civic_people(),
  public.civic_review(uuid, text, text),
  public.civic_assign_department(uuid, uuid, text),
  public.civic_officer_start(uuid, text),
  public.civic_officer_progress(uuid, text),
  public.civic_officer_submit_resolution(uuid, text, text),
  public.civic_verify_resolution(uuid, text, text),
  public.civic_change(uuid, text, text),
  public.civic_dept_stats(uuid),
  public.civic_start(),
  public.civic_sync_cover_image()
  from public, anon, authenticated;

grant execute on function
  public.is_civic_admin(),
  public.current_officer_department(),
  public.is_department_officer(uuid),
  public.civic_people(),
  public.civic_review(uuid, text, text),
  public.civic_assign_department(uuid, uuid, text),
  public.civic_officer_start(uuid, text),
  public.civic_officer_progress(uuid, text),
  public.civic_officer_submit_resolution(uuid, text, text),
  public.civic_verify_resolution(uuid, text, text),
  public.civic_change(uuid, text, text),
  public.civic_dept_stats(uuid)
  to authenticated;

notify pgrst, 'reload schema';

commit;
