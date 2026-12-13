-- ============================================================================
-- 06_Assign_Roles.sql
-- Role Assignment Templates for SMART CIVIC ISSUE SYSTEM (Civic Lens)
--
-- INSTRUCTIONS:
-- 1. Create the user accounts first in Supabase Dashboard -> Authentication -> Users.
-- 2. Copy each user's UUID from Authentication -> Users.
-- 3. Replace the UUID placeholders below before running in Supabase SQL Editor.
-- 4. Do NOT commit real UUIDs or credentials to Git if they are sensitive.
-- ============================================================================

-- Step A: View existing departments and their slugs
select id, name, slug, mapped_categories
from public.departments
order by name;

-- Step B: Assign an existing confirmed user as ADMINISTRATOR
-- Replace 'ADMIN-USER-UUID-HERE' with the Administrator's auth.users UUID.
insert into public.civic_admins (user_id)
values ('ADMIN-USER-UUID-HERE'::uuid)
on conflict (user_id) do nothing;

-- Step C: Assign an existing confirmed user as a DEPARTMENT OFFICER
-- Replace 'OFFICER-USER-UUID-HERE' with the Officer's auth.users UUID.
-- Change 'public-works' to the desired department slug:
--   'public-works' | 'sanitation' | 'water-supply' | 'electrical' |
--   'drainage'     | 'public-safety' | 'general-admin'
insert into public.department_officers (user_id, department_id, title, is_active)
select
  'OFFICER-USER-UUID-HERE'::uuid,
  d.id,
  'Department Officer',
  true
from public.departments d
where d.slug = 'public-works'
on conflict (user_id) do update set
  department_id = excluded.department_id,
  is_active = true;

-- Step D (Optional): Verify assigned staff roles
select 'admin' as role, a.user_id, u.email, null::text as department
from public.civic_admins a
join auth.users u on u.id = a.user_id
union all
select 'department_officer' as role, o.user_id, u.email, d.name as department
from public.department_officers o
join auth.users u on u.id = o.user_id
join public.departments d on d.id = o.department_id;
