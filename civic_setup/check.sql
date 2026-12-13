-- Run as one block in Supabase SQL Editor after creating two non-admin test accounts and one admin.
begin;
do $$
declare citizens uuid[]; staff uuid;
begin
 select array_agg(id) into citizens from auth.users where id not in (select user_id from public.civic_admins);
 select user_id into staff from public.civic_admins limit 1;
 if citizens[2] is null or staff is null then raise exception 'Need two citizens and one admin'; end if;
 perform set_config('test.first',citizens[1]::text,true);
 perform set_config('test.second',citizens[2]::text,true);
 perform set_config('test.staff',staff::text,true);
end $$;
set local role authenticated;
do $$
declare rid uuid;
begin
 if not row_security_active('public.civic_reports') then raise exception 'RLS inactive'; end if;
 perform set_config('request.jwt.claim.sub',current_setting('test.first'),true);
 insert into public.civic_reports(description) values('Rollback test') returning id into rid;
 if not exists(select from public.civic_reports where id=rid) then raise exception 'Owner cannot read'; end if;
 begin
  perform public.civic_change(rid,'resolved','forbidden');
  raise exception 'Citizen changed status';
 exception when insufficient_privilege then null; end;
 perform set_config('request.jwt.claim.sub',current_setting('test.second'),true);
 if exists(select from public.civic_reports where id=rid) or exists(select from public.civic_events where report_id=rid)
 or exists(select from public.civic_people()) then raise exception 'Unexpected citizen access'; end if;
 perform set_config('request.jwt.claim.sub',current_setting('test.staff'),true);
 if not exists(select from public.civic_reports where id=rid) then raise exception 'Admin cannot read'; end if;
 perform public.civic_change(rid,'resolved','test');
 perform set_config('request.jwt.claim.sub',current_setting('test.first'),true);
 if not exists(select from public.civic_reports where id=rid and status='resolved')
 or (select count(*) from public.civic_events where report_id=rid)<>2 then raise exception 'Timeline mismatch'; end if;
end $$;
rollback;
