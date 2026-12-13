-- Civic Lens initial schema: run in Supabase SQL Editor.
create table if not exists public.civic_reports (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  description text,
  image_path text,
  latitude double precision,
  longitude double precision,
  category text,
  severity text,
  status text not null default 'submitted' check (status in ('submitted','under_review','in_progress','resolved','rejected')),
  created_at timestamptz not null default now(),
  constraint description_or_image_required check (nullif(trim(description),'') is not null or image_path is not null),
  constraint valid_latitude check (latitude is null or latitude between -90 and 90),
  constraint valid_longitude check (longitude is null or longitude between -180 and 180),
  constraint valid_severity check (severity is null or severity in ('low','medium','high','critical'))
);
create index if not exists civic_reports_user_id_idx on public.civic_reports(user_id);
create index if not exists civic_reports_created_at_idx on public.civic_reports(created_at desc);
create index if not exists civic_reports_status_idx on public.civic_reports(status);
alter table public.civic_reports enable row level security;
drop policy if exists "Users can view own reports" on public.civic_reports;
create policy "Users can view own reports" on public.civic_reports for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Users can submit own reports" on public.civic_reports;
create policy "Users can submit own reports" on public.civic_reports for insert to authenticated with check (auth.uid() = user_id);

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('civic-reports','civic-reports',false,10485760,array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['image/jpeg','image/png','image/webp'];
drop policy if exists "Users upload own report images" on storage.objects;
create policy "Users upload own report images" on storage.objects for insert to authenticated with check (bucket_id='civic-reports' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Users view own report images" on storage.objects;
create policy "Users view own report images" on storage.objects for select to authenticated using (bucket_id='civic-reports' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Users delete own report images" on storage.objects;
create policy "Users delete own report images" on storage.objects for delete to authenticated using (bucket_id='civic-reports' and (storage.foldername(name))[1]=(select auth.uid())::text);
