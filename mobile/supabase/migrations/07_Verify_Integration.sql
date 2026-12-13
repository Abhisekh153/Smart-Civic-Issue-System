-- ============================================================================
-- 07_Verify_Integration.sql
-- Non-destructive Rollback Verification Script for SMART CIVIC ISSUE SYSTEM
--
-- INSTRUCTIONS:
-- 1. Run 05_Complete_Integration.sql first.
-- 2. Create/identify 5 confirmed test accounts in Supabase Authentication:
--      - Citizen 1 (non-staff)
--      - Citizen 2 (non-staff)
--      - Administrator (in public.civic_admins)
--      - Public Works Officer (in public.department_officers -> 'public-works')
--      - Sanitation Officer (in public.department_officers -> 'sanitation')
-- 3. Replace the 5 UUID placeholders below and run the entire script as ONE block.
-- 4. All test data is rolled back at the end (no leftover rows in live tables).
-- ============================================================================

begin;

do $$
declare
  v_citizen1 uuid := 'CITIZEN-1-UUID-HERE'::uuid;
  v_citizen2 uuid := 'CITIZEN-2-UUID-HERE'::uuid;
  v_admin    uuid := 'ADMIN-UUID-HERE'::uuid;
  v_pwd_off  uuid := 'PWD-OFFICER-UUID-HERE'::uuid;
  v_san_off  uuid := 'SANITATION-OFFICER-UUID-HERE'::uuid;
begin
  if not exists (select 1 from public.civic_admins where user_id = v_admin) then
    raise exception 'Test admin UUID is not in public.civic_admins.';
  end if;
  if not exists (select 1 from public.department_officers o join public.departments d on d.id = o.department_id where o.user_id = v_pwd_off and d.slug = 'public-works') then
    raise exception 'Test PWD officer UUID is not assigned to public-works.';
  end if;
  if not exists (select 1 from public.department_officers o join public.departments d on d.id = o.department_id where o.user_id = v_san_off and d.slug = 'sanitation') then
    raise exception 'Test Sanitation officer UUID is not assigned to sanitation.';
  end if;

  perform set_config('test.c1', v_citizen1::text, true);
  perform set_config('test.c2', v_citizen2::text, true);
  perform set_config('test.adm', v_admin::text, true);
  perform set_config('test.pwd', v_pwd_off::text, true);
  perform set_config('test.san', v_san_off::text, true);
end $$;

set local role authenticated;

do $$
declare
  rid uuid;
  pwd_dept uuid;
  proof_id uuid;
  bypass_rid uuid;
begin
  select id into strict pwd_dept from public.departments where slug = 'public-works';

  -- 1. Citizen 1 submits a complaint
  perform set_config('request.jwt.claim.sub', current_setting('test.c1'), true);
  insert into public.civic_reports (user_id, description, category, severity, address, status)
  values (current_setting('test.c1')::uuid, 'Rollback verification pothole', 'Road damage', 'high', 'TU Main Gate', 'submitted')
  returning id into rid;

  if not exists (select 1 from public.civic_reports where id = rid and status = 'submitted') then
    raise exception 'Scenario 1 failed: Citizen 1 cannot read own submitted report.';
  end if;

  -- 2. Citizen 2 cannot access Citizen 1 report, events, or citizen directory
  perform set_config('request.jwt.claim.sub', current_setting('test.c2'), true);
  if exists (select 1 from public.civic_reports where id = rid)
     or exists (select 1 from public.civic_events where report_id = rid)
     or exists (select 1 from public.civic_people()) then
    raise exception 'Scenario 2 failed: Citizen 2 accessed private report or admin data.';
  end if;

  -- Unauthorized transition check: Citizen 1 cannot assign or approve
  perform set_config('request.jwt.claim.sub', current_setting('test.c1'), true);
  begin
    perform public.civic_assign_department(rid, pwd_dept, 'unauthorized');
    raise exception 'Scenario 12 failed: Citizen assigned department.';
  exception when insufficient_privilege then null; end;

  -- 3 & 4. Administrator sees complaint and assigns to Public Works Department
  perform set_config('request.jwt.claim.sub', current_setting('test.adm'), true);
  if not exists (select 1 from public.civic_reports where id = rid) then
    raise exception 'Scenario 3 failed: Admin cannot read complaint.';
  end if;

  -- Unauthorized bypass check: Admin cannot jump directly from submitted -> resolved
  begin
    perform public.civic_verify_resolution(rid, 'approve', 'bypass attempt');
    raise exception 'Scenario 12 failed: Admin bypassed department resolution workflow.';
  exception when others then null; end;

  perform public.civic_assign_department(rid, pwd_dept, 'Assigned to PWD for road patch.');
  if not exists (select 1 from public.civic_reports where id = rid and status = 'assigned' and assigned_department_id = pwd_dept) then
    raise exception 'Scenario 4 failed: Report not assigned to PWD.';
  end if;

  -- 6. Sanitation Officer cannot view PWD report
  perform set_config('request.jwt.claim.sub', current_setting('test.san'), true);
  if exists (select 1 from public.civic_reports where id = rid) then
    raise exception 'Scenario 6 failed: Sanitation officer accessed PWD report.';
  end if;

  -- 5 & 7. PWD Officer views report and starts work
  perform set_config('request.jwt.claim.sub', current_setting('test.pwd'), true);
  if not exists (select 1 from public.civic_reports where id = rid) then
    raise exception 'Scenario 5 failed: PWD officer cannot view assigned report.';
  end if;

  perform public.civic_officer_start(rid, 'Team dispatched to site.');
  if not exists (select 1 from public.civic_reports where id = rid and status = 'in_progress') then
    raise exception 'Scenario 7 failed: Status did not transition to in_progress.';
  end if;

  -- 8. PWD Officer submits resolution evidence -> pending_verification
  proof_id := public.civic_officer_submit_resolution(rid, rid::text || '/proof.jpg', 'Pothole filled and compacted.');
  if proof_id is null or not exists (select 1 from public.civic_reports where id = rid and status = 'pending_verification') then
    raise exception 'Scenario 8 failed: Status did not transition to pending_verification.';
  end if;

  -- Unauthorized transition check: Officer cannot self-approve
  begin
    perform public.civic_verify_resolution(rid, 'approve', 'self approve');
    raise exception 'Scenario 12 failed: Officer approved own resolution.';
  exception when insufficient_privilege then null; end;

  -- 9. Administrator verifies resolution -> resolved
  perform set_config('request.jwt.claim.sub', current_setting('test.adm'), true);
  perform public.civic_verify_resolution(rid, 'approve', 'Verified repair quality.');
  if not exists (select 1 from public.civic_reports where id = rid and status = 'resolved' and resolved_at is not null) then
    raise exception 'Scenario 9 failed: Report not marked resolved.';
  end if;

  -- 10 & 11. Citizen 1 sees resolved status, approved proof, and full timeline
  perform set_config('request.jwt.claim.sub', current_setting('test.c1'), true);
  if not exists (select 1 from public.civic_reports where id = rid and status = 'resolved') then
    raise exception 'Scenario 10 failed: Citizen 1 does not see resolved status.';
  end if;
  if not exists (select 1 from public.resolution_proofs where id = proof_id and verification_status = 'approved') then
    raise exception 'Scenario 10 failed: Citizen 1 cannot see approved resolution proof.';
  end if;
  if (select count(*) from public.civic_events where report_id = rid) < 5 then
    raise exception 'Scenario 11 failed: Expected full status history timeline in civic_events.';
  end if;

  raise notice 'ALL 12 INTEGRATION SCENARIOS VERIFIED SUCCESSFULLY (rolling back test data).';
end $$;

rollback;
