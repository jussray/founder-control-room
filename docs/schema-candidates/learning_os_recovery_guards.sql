-- REVIEW CANDIDATE ONLY; not a Supabase migration. Requires historical Learning OS v1-v6.
-- Keep original RLS, permission consumption, and transition guards. Do not activate
-- until full historical schema replay, broker review, and exact-head proof succeed.
begin;
create function public.learning_recovery_initial_guard() returns trigger
language plpgsql security invoker set search_path = pg_catalog, public as $$
begin
  if new.state is distinct from 'OUTCOME_RECORDED' or new.retirement_approval_id is not null then
    raise exception using errcode='23514', message='LEARNING_INITIAL_STATE_REQUIRED';
  end if;
  new.created_at := clock_timestamp();
  return new;
end $$;
create trigger learning_recovery_initial_before_insert
before insert on public.learning_records for each row
execute function public.learning_recovery_initial_guard();

create function public.learning_recovery_application_time_guard() returns trigger
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare r public.learning_records; e public.approval_executions; o public.outcomes; origin_o public.outcomes;
begin
  select * into r from public.learning_records where id=new.learning_id for update;
  select * into e from public.approval_executions where id=new.cited_by_execution_id;
  select * into o from public.outcomes where id=new.target_outcome_id;
  select * into origin_o from public.outcomes where id=r.outcome_id;
  if r.id is null or r.state is distinct from 'RETAINED' or r.expires_at is null or r.expires_at<=clock_timestamp()
    or e.id is null or o.id is null or origin_o.id is null
    or e.executed_at is null or origin_o.observed_at is null or r.created_at is null
    or e.executed_at<=greatest(origin_o.observed_at,r.created_at)
    or e.executed_at>clock_timestamp() or o.observed_at is null or o.observed_at<e.executed_at
    or o.observed_at>clock_timestamp()
    or e.mission_id is not distinct from r.origin_mission_id
    or e.mission_id is distinct from new.cited_by_mission_id
    or e.mission_id is distinct from o.mission_id or e.project_id is distinct from o.project_id
    or e.expected_head_sha is distinct from new.target_head_sha
    or e.status is distinct from 'succeeded' or e.success is distinct from true
  then raise exception using errcode='23514', message='LEARNING_APPLICATION_SCOPE_OR_TIME_INVALID'; end if;
  return new;
end $$;
create trigger learning_recovery_application_time_before_insert
before insert on public.learning_applications for each row
execute function public.learning_recovery_application_time_guard();

create function public.learning_recovery_review_guard() returns trigger
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare a public.learning_applications; r public.learning_records; e public.approval_executions; o public.outcomes; origin_o public.outcomes;
begin
  select * into a from public.learning_applications where id=new.application_id;
  select * into r from public.learning_records where id=a.learning_id for update;
  select * into e from public.approval_executions where id=a.cited_by_execution_id;
  select * into o from public.outcomes where id=new.downstream_outcome_id;
  select * into origin_o from public.outcomes where id=r.outcome_id;
  if a.id is null or r.id is null or e.id is null or o.id is null or origin_o.id is null
    or r.state is distinct from 'APPLIED'
    or a.target_outcome_id is distinct from o.id
    or a.cited_by_mission_id is distinct from e.mission_id
    or e.mission_id is distinct from o.mission_id or e.project_id is distinct from o.project_id
    or e.expected_head_sha is distinct from a.target_head_sha
    or e.status is distinct from 'succeeded' or e.success is distinct from true
    or e.executed_at is null or r.created_at is null or origin_o.observed_at is null
    or e.executed_at<=greatest(origin_o.observed_at,r.created_at)
    or o.observed_at is null or o.observed_at<e.executed_at or o.observed_at>clock_timestamp()
    or nullif(btrim(o.verification_method),'') is null
    or o.classification is null or o.classification not in ('achieved','partial','failed')
    or (case when jsonb_typeof(o.evidence)='array' then jsonb_array_length(o.evidence)=0 else true end)
  then raise exception using errcode='23514', message='LEARNING_REVIEW_SCOPE_OR_TIME_INVALID'; end if;
  if new.demonstrated_improvement is true and (
    new.outcome is distinct from 'held' or new.metric_before is null or new.metric_after is null
    or new.better_when is null or new.better_when not in ('higher','lower')
    or not ((new.better_when='higher' and new.metric_after>new.metric_before)
         or (new.better_when='lower' and new.metric_after<new.metric_before))
    or not coalesce(o.evidence @> jsonb_build_array(jsonb_build_object(
      'type','verified_metric_comparison','before',new.metric_before,
      'after',new.metric_after,'betterWhen',new.better_when)),false)
  ) then raise exception using errcode='23514', message='LEARNING_REVIEW_METRIC_INVALID'; end if;
  return new;
end $$;
create trigger learning_recovery_review_before_insert
before insert on public.learning_application_reviews for each row
execute function public.learning_recovery_review_guard();

-- Candidate RPC replacement: the caller's intended target is now mandatory.
-- The historical v2 application trigger still owns domain and permission validation.
create function public.learning_apply_verified_bound(
  p_learning_id uuid,p_expected_state text,p_execution_id uuid,p_outcome_id uuid,
  p_expected_target_mission_id uuid,p_target_domain text,p_how_applied text,
  p_cross_domain_reason text default null,p_founder_permission_id uuid default null
) returns public.learning_records
language plpgsql security invoker set search_path = pg_catalog, public as $$
declare r public.learning_records; e public.approval_executions;
begin
  select * into r from public.learning_records where id=p_learning_id for update;
  if r.id is null or r.state is distinct from p_expected_state or p_expected_state is distinct from 'RETAINED'
  then raise exception using errcode='23514', message='LEARNING_STALE_STATE'; end if;
  select * into e from public.approval_executions where id=p_execution_id;
  if e.id is null or p_expected_target_mission_id is null
    or e.mission_id is distinct from p_expected_target_mission_id
  then raise exception using errcode='23514', message='LEARNING_TARGET_MISSION_MISMATCH'; end if;
  insert into public.learning_applications(learning_id,cited_by_execution_id,cited_by_mission_id,target_head_sha,
    target_domain,cross_domain_reason,how_applied,target_outcome_id,cross_domain_permission_id)
  values (p_learning_id,e.id,p_expected_target_mission_id,e.expected_head_sha,p_target_domain,
    p_cross_domain_reason,p_how_applied,p_outcome_id,p_founder_permission_id);
  update public.learning_records set state='APPLIED' where id=p_learning_id and state='RETAINED' returning * into r;
  if r.id is null then raise exception using errcode='23514', message='LEARNING_LOST_PROMOTION_RACE'; end if;
  return r;
end $$;
revoke all on function public.learning_recovery_initial_guard() from public,anon,authenticated;
revoke all on function public.learning_recovery_application_time_guard() from public,anon,authenticated;
revoke all on function public.learning_recovery_review_guard() from public,anon,authenticated;
revoke all on function public.learning_apply_verified(uuid,text,uuid,uuid,text,text,text,uuid) from public,anon,authenticated,service_role;
revoke all on function public.learning_apply_verified_bound(uuid,text,uuid,uuid,uuid,text,text,text,uuid) from public,anon,authenticated;
grant execute on function public.learning_apply_verified_bound(uuid,text,uuid,uuid,uuid,text,text,text,uuid) to service_role;
commit;
