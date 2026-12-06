-- Disposable schema subset. It tests new guards, not the complete historic chain.
create role anon nologin; create role authenticated nologin; create role service_role nologin;
create table public.outcomes(id uuid primary key,mission_id uuid,project_id uuid,observed_at timestamptz,classification text,verification_method text,evidence jsonb);
create table public.approval_executions(id uuid primary key,mission_id uuid,project_id uuid,executed_at timestamptz,expected_head_sha text,status text,success boolean);
create table public.learning_records(id uuid primary key,outcome_id uuid,origin_mission_id uuid,state text default 'OUTCOME_RECORDED',retirement_approval_id uuid,created_at timestamptz default now(),expires_at timestamptz default now()+interval '90 days');
create table public.learning_applications(id uuid primary key default gen_random_uuid(),learning_id uuid,cited_by_execution_id uuid,cited_by_mission_id uuid,target_head_sha text,target_domain text,cross_domain_reason text,how_applied text,target_outcome_id uuid,cross_domain_permission_id uuid);
create table public.learning_application_reviews(id uuid primary key default gen_random_uuid(),application_id uuid,downstream_outcome_id uuid,outcome text,demonstrated_improvement boolean,metric_before numeric,metric_after numeric,better_when text);
-- Historical signature stub only; the migration's revoke is independently checked.
create function public.learning_apply_verified(uuid,text,uuid,uuid,text,text,text,uuid) returns public.learning_records language sql security invoker as 'select null::public.learning_records';
grant execute on function public.learning_apply_verified(uuid,text,uuid,uuid,text,text,text,uuid) to service_role;
grant usage on schema public to service_role;
grant select,insert,update on all tables in schema public to service_role;
\ir ../../docs/schema-candidates/learning_os_recovery_guards.sql
create function public.assert_learning_rejected(stmt text, expected text) returns void
language plpgsql security invoker as $$
begin
  begin
    execute stmt;
    raise exception 'expected rejection but statement succeeded: %',expected;
  exception when check_violation then
    if SQLERRM is distinct from expected then raise; end if;
  end;
end $$;
insert into public.outcomes values ('00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011','00000000-0000-4000-8000-000000000021',clock_timestamp()-interval '2 days','achieved','fixture','["proof"]');
insert into public.approval_executions values ('00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000021',clock_timestamp()-interval '1 day',repeat('a',40),'succeeded',true);
insert into public.outcomes values ('00000000-0000-4000-8000-000000000002','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000021',clock_timestamp()-interval '12 hours','achieved','fixture','["proof"]');
set role service_role;
select public.assert_learning_rejected($q$insert into public.learning_records(id,outcome_id,origin_mission_id,state) values ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011','RETAINED')$q$,'LEARNING_INITIAL_STATE_REQUIRED');
insert into public.learning_records(id,outcome_id,origin_mission_id) values ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000001','00000000-0000-4000-8000-000000000011');
-- Simulate completion of historical signal/interpretation steps in this schema subset.
update public.learning_records set state='RETAINED' where id='00000000-0000-4000-8000-000000000040';
select public.assert_learning_rejected($q$insert into public.learning_applications(learning_id,cited_by_execution_id,cited_by_mission_id,target_head_sha,target_outcome_id) values ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000031','00000000-0000-4000-8000-000000000012',repeat('a',40),'00000000-0000-4000-8000-000000000002')$q$,'LEARNING_APPLICATION_SCOPE_OR_TIME_INVALID');
select pg_sleep(0.02);
insert into public.approval_executions values ('00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000021',clock_timestamp(),repeat('b',40),'succeeded',true);
select pg_sleep(0.02);
insert into public.outcomes values ('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000012','00000000-0000-4000-8000-000000000021',clock_timestamp(),'achieved','fixture','[{"type":"verified_metric_comparison","before":10,"after":2,"betterWhen":"lower"}]');
select public.assert_learning_rejected($q$select public.learning_apply_verified_bound('00000000-0000-4000-8000-000000000040','RETAINED','00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000013','test','test proof')$q$,'LEARNING_TARGET_MISSION_MISMATCH');
select public.assert_learning_rejected($q$insert into public.learning_applications(learning_id,cited_by_execution_id,cited_by_mission_id,target_head_sha,target_outcome_id) values ('00000000-0000-4000-8000-000000000040','00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000013',repeat('b',40),'00000000-0000-4000-8000-000000000003')$q$,'LEARNING_APPLICATION_SCOPE_OR_TIME_INVALID');
select public.learning_apply_verified_bound('00000000-0000-4000-8000-000000000040','RETAINED','00000000-0000-4000-8000-000000000032','00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000012','test','test proof');
select public.assert_learning_rejected($q$insert into public.learning_application_reviews(application_id,downstream_outcome_id,outcome,demonstrated_improvement) select id,'00000000-0000-4000-8000-000000000002','held',false from public.learning_applications$q$,'LEARNING_REVIEW_SCOPE_OR_TIME_INVALID');
-- Simulate a legacy or corrupted outcome readback, then restore the fixture.
update public.outcomes set observed_at=clock_timestamp()-interval '1 hour' where id='00000000-0000-4000-8000-000000000003';
select public.assert_learning_rejected($q$insert into public.learning_application_reviews(application_id,downstream_outcome_id,outcome,demonstrated_improvement) select id,'00000000-0000-4000-8000-000000000003','held',false from public.learning_applications$q$,'LEARNING_REVIEW_SCOPE_OR_TIME_INVALID');
update public.outcomes set observed_at=clock_timestamp() where id='00000000-0000-4000-8000-000000000003';
select public.assert_learning_rejected($q$insert into public.learning_application_reviews(application_id,downstream_outcome_id,outcome,demonstrated_improvement,metric_before,metric_after) select id,'00000000-0000-4000-8000-000000000003','held',true,10,2 from public.learning_applications$q$,'LEARNING_REVIEW_METRIC_INVALID');
insert into public.learning_application_reviews(application_id,downstream_outcome_id,outcome,demonstrated_improvement,metric_before,metric_after,better_when)
select id,'00000000-0000-4000-8000-000000000003','held',true,10,2,'lower' from public.learning_applications;
reset role;
do $$ begin
 if (select state from public.learning_records where id='00000000-0000-4000-8000-000000000040') is distinct from 'APPLIED'
 or (select count(*) from public.learning_application_reviews)<>1
 or has_function_privilege('service_role','public.learning_apply_verified(uuid,text,uuid,uuid,text,text,text,uuid)','EXECUTE')
 or has_function_privilege('anon','public.learning_apply_verified_bound(uuid,text,uuid,uuid,uuid,text,text,text,uuid)','EXECUTE')
 or has_function_privilege('authenticated','public.learning_apply_verified_bound(uuid,text,uuid,uuid,uuid,text,text,text,uuid)','EXECUTE')
 then raise exception 'LEARNING_RECOVERY_PROOF_FAILED'; end if;
end $$;
select 'LEARNING_RECOVERY_GUARDS_FIXTURE_PASS' as receipt;
