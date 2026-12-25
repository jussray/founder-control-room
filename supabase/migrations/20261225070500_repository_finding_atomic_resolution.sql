-- Source-only candidate. Apply only via protected, approved migration lane.
-- All functions are SECURITY INVOKER; no bypass of existing service-role scope.
-- This read-only validator is shared by both mutation RPCs. A reserved event
-- ID is not proof: bind the exact tenant, run, source, provider and payload.
create function public.repository_resolution_receipt_state(
  p_project_id uuid, p_run_id uuid, p_commit_sha text
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_run public.repository_verification_runs%rowtype;
  v_proof public.project_events%rowtype;
  v_outcome public.project_events%rowtype;
  v_has_proof boolean;
  v_has_outcome boolean;
  v_candidates jsonb;
  v_resolved jsonb;
begin
  select * into v_run from public.repository_verification_runs
    where id = p_run_id and project_id = p_project_id
      and commit_sha = p_commit_sha and source = 'active_scan' and signature_verified;
  if not found or p_commit_sha !~ '^[a-f0-9]{40}$' then
    raise exception 'repository_resolution_run_not_verified';
  end if;

  -- Deliberately select by reserved ID first; a malformed event at that ID
  -- must be rejected, never treated as absent.
  select * into v_proof from public.project_events
    where project_id = p_project_id and source_event_id = 'repo-resolution-proof:' || p_run_id::text;
  v_has_proof := found;
  select * into v_outcome from public.project_events
    where project_id = p_project_id and source_event_id = 'repo-resolution-outcome:' || p_run_id::text;
  v_has_outcome := found;
  if not v_has_proof then
    if v_has_outcome then raise exception 'repository_resolution_proof_mismatch'; end if;
    return jsonb_build_object('proof_exists',false,'outcome_exists',false,'proof_event_id',null,'outcome_event_id',null);
  end if;
  if v_proof.event_type is distinct from 'repository_finding_resolution_proof'
      or v_proof.provider is distinct from v_run.repository_provider
      or v_proof.decision is distinct from 'source_proof_only'
      or v_proof.severity is distinct from 'info'
      or v_proof.metadata->>'commit_sha' is distinct from p_commit_sha
      or v_proof.metadata->>'verification_run_id' is distinct from p_run_id::text
      or (v_proof.metadata->>'verified_at')::timestamptz is distinct from v_run.scanned_at
      or v_proof.metadata->>'outcome_state' is distinct from 'pending_post_update_receipt' then
    raise exception 'repository_resolution_proof_mismatch';
  end if;
  v_candidates := v_proof.metadata->'candidate_bindings';
  if jsonb_typeof(v_candidates) is distinct from 'array'
     or jsonb_typeof(v_proof.metadata->'eligible_finding_fingerprints') is distinct from 'array' then
    raise exception 'repository_resolution_candidates_invalid';
  end if;
  if jsonb_array_length(v_candidates) not between 1 and 1000
      or jsonb_array_length(v_candidates) <> jsonb_array_length(v_proof.metadata->'eligible_finding_fingerprints')
      or (select count(distinct c.id) from jsonb_to_recordset(v_candidates) as c(id uuid)) <> jsonb_array_length(v_candidates)
      or (select count(distinct c.fingerprint) from jsonb_to_recordset(v_candidates) as c(fingerprint text)) <> jsonb_array_length(v_candidates)
      or exists (
        select 1 from jsonb_to_recordset(v_candidates) as c(id uuid, fingerprint text, last_seen_at timestamptz, verification_run_id uuid)
        where c.id is null or c.last_seen_at is null or c.last_seen_at > v_run.scanned_at
          or c.fingerprint is null or c.fingerprint !~ '^(manifest|check|capability):[^:]+$'
          or (c.fingerprint !~ '^manifest:' and c.verification_run_id is null)
          or not (v_proof.metadata->'eligible_finding_fingerprints' ? c.fingerprint)
      ) then raise exception 'repository_resolution_candidates_invalid';
  end if;
  if not v_has_outcome then
    return jsonb_build_object('proof_exists',true,'outcome_exists',false,'proof_event_id',v_proof.id,'outcome_event_id',null,'candidate_bindings',v_candidates);
  end if;

  v_resolved := v_outcome.metadata->'resolved_finding_fingerprints';
  if v_outcome.event_type is distinct from 'repository_finding_source_resolution'
      or v_outcome.provider is distinct from v_run.repository_provider
      or v_outcome.severity is distinct from 'info'
      or v_outcome.metadata->>'commit_sha' is distinct from p_commit_sha
      or v_outcome.metadata->>'verification_run_id' is distinct from p_run_id::text
      or v_outcome.metadata->>'proof_event_id' is distinct from v_proof.id::text
      or v_outcome.metadata->>'outcome_state' is distinct from 'committed'
      or jsonb_typeof(v_resolved) is distinct from 'array' then
    raise exception 'repository_resolution_outcome_mismatch';
  end if;
  if jsonb_array_length(v_resolved) > jsonb_array_length(v_candidates)
      or v_outcome.decision is distinct from (case when jsonb_array_length(v_resolved) > 0 then 'source_resolution_recorded' else 'source_resolution_not_applied' end)
      or exists (select 1 from jsonb_array_elements(v_resolved) x where jsonb_typeof(x) <> 'string')
      or (select count(distinct x) from jsonb_array_elements_text(v_resolved) x) <> jsonb_array_length(v_resolved)
      or exists (select 1 from jsonb_array_elements_text(v_resolved) x
        where not (v_proof.metadata->'eligible_finding_fingerprints' ? x))
      or v_outcome.metadata is distinct from jsonb_build_object(
        'commit_sha', p_commit_sha, 'verification_run_id', p_run_id,
        'proof_event_id',v_proof.id,'resolved_finding_fingerprints', v_resolved, 'outcome_state', 'committed') then
    raise exception 'repository_resolution_outcome_mismatch';
  end if;
  return jsonb_build_object('proof_exists',true,'outcome_exists',true,
    'proof_event_id',v_proof.id,'outcome_event_id',v_outcome.id,
    'candidate_bindings',v_candidates,'resolved_finding_fingerprints',v_resolved);
end $$;
revoke all on function public.repository_resolution_receipt_state(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.repository_resolution_receipt_state(uuid,uuid,text) to service_role;

create function public.resolve_repository_findings_with_receipt(
  p_project_id uuid, p_run_id uuid, p_commit_sha text
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_run public.repository_verification_runs%rowtype;
  v_state jsonb;
  v_resolved jsonb;
  v_candidates jsonb;
begin
  select * into v_run from public.repository_verification_runs
    where id = p_run_id and project_id = p_project_id
      and commit_sha = p_commit_sha and source = 'active_scan' and signature_verified
    for update;
  if not found or p_commit_sha !~ '^[a-f0-9]{40}$' then
    raise exception 'repository_resolution_run_not_verified';
  end if;
  v_state := public.repository_resolution_receipt_state(p_project_id,p_run_id,p_commit_sha);
  if v_state->>'proof_exists' is distinct from 'true' then
    raise exception 'repository_resolution_proof_mismatch';
  end if;
  -- Lost-response retry returns only a fully validated committed outcome.
  if v_state->>'outcome_exists' = 'true' then
    return v_state->'resolved_finding_fingerprints';
  end if;
  v_candidates := v_state->'candidate_bindings';

  -- One database statement/transaction records the conditional updates and
  -- outcome. If event insert fails, PostgreSQL rolls back every finding update.
  with changed as (
    update public.repository_findings f
    set status = 'resolved', resolved_at = now()
    from jsonb_to_recordset(v_candidates) as c(id uuid, fingerprint text, last_seen_at timestamptz, verification_run_id uuid)
    where f.id = c.id and f.project_id = p_project_id and f.fingerprint = c.fingerprint
      and f.status = 'open' and f.category in ('manifest','check','capability')
      and f.last_seen_at = c.last_seen_at
      and f.verification_run_id is not distinct from c.verification_run_id
    returning f.fingerprint
  )
  select coalesce(jsonb_agg(fingerprint order by fingerprint), '[]'::jsonb) into v_resolved from changed;
  insert into public.project_events(project_id, source_event_id, event_type, severity, provider, decision, metadata)
  values (p_project_id, 'repo-resolution-outcome:' || p_run_id::text, 'repository_finding_source_resolution',
    'info', v_run.repository_provider, case when jsonb_array_length(v_resolved) > 0 then 'source_resolution_recorded' else 'source_resolution_not_applied' end,
    jsonb_build_object('commit_sha', p_commit_sha, 'verification_run_id', p_run_id,
      'proof_event_id',v_state->>'proof_event_id','resolved_finding_fingerprints', v_resolved, 'outcome_state', 'committed'));
  return v_resolved;
end $$;
revoke all on function public.resolve_repository_findings_with_receipt(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.resolve_repository_findings_with_receipt(uuid,uuid,text) to service_role;

create function public.finalize_repository_verification_run(
  p_project_id uuid, p_run_id uuid, p_commit_sha text
) returns jsonb
language plpgsql security invoker set search_path = ''
as $$
declare
  v_run public.repository_verification_runs%rowtype;
  v_event public.project_events%rowtype;
  v_state jsonb;
  v_base_metadata jsonb;
  v_recorded_open bigint;
  v_source text;
  v_effective text;
  v_recorded text;
  v_open bigint;
  v_metadata jsonb;
begin
  select * into v_run from public.repository_verification_runs
    where id = p_run_id and project_id = p_project_id
      and commit_sha = p_commit_sha and source = 'active_scan' and signature_verified
    for update;
  if not found or p_commit_sha !~ '^[a-f0-9]{40}$' then
    raise exception 'repository_verification_run_not_verified';
  end if;
  v_source := v_run.runner->>'source_scan_status';
  if v_source is null or v_source not in ('passed','warning','failed') then
    raise exception 'repository_verification_source_status_missing';
  end if;
  -- Both the proof and outcome must pass the same exact identity/shape
  -- validation as the resolution RPC. A malformed receipt never finalizes.
  v_state := public.repository_resolution_receipt_state(p_project_id,p_run_id,p_commit_sha);
  if v_state->>'proof_exists' = 'true' and v_state->>'outcome_exists' is distinct from 'true' then
    raise exception 'repository_verification_resolution_pending';
  end if;
  v_base_metadata := jsonb_build_object(
    'commit_sha', p_commit_sha, 'branch', v_run.branch, 'manifest_hash', v_run.manifest_hash,
    'source_scan_status', v_source, 'verification_run_id', p_run_id,
    'resolution_proof_event_id',v_state->>'proof_event_id','resolution_outcome_event_id',v_state->>'outcome_event_id',
    'failed_checks', (select coalesce(jsonb_agg(c->>'id'), '[]'::jsonb)
      from jsonb_array_elements(v_run.checks) c where c->>'required' = 'true' and c->>'status' <> 'passed'),
    'drifted_capabilities', (select coalesce(jsonb_agg(c->>'id'), '[]'::jsonb)
      from jsonb_array_elements(v_run.capabilities) c where c->>'observedStatus' = 'drifted'),
    'failed_usage_assertions', (select coalesce(jsonb_agg((c->>'id') || ':' || a), '[]'::jsonb)
      from jsonb_array_elements(v_run.capabilities) c
      cross join lateral jsonb_array_elements_text(coalesce(c->'failedUsageAssertionIds','[]'::jsonb)) a)
  );
  select * into v_event from public.project_events
    where project_id = p_project_id and source_event_id = 'repo-scan:' || p_run_id::text;
  if found then
    v_recorded := v_event.metadata->>'effective_status';
    if v_recorded is null or v_recorded not in ('passed','warning','failed')
        or jsonb_typeof(v_event.metadata->'open_findings_count') is distinct from 'number' then
      raise exception 'repository_verification_receipt_mismatch';
    end if;
    v_recorded_open := (v_event.metadata->>'open_findings_count')::bigint;
    if v_recorded_open < 0
       or v_event.event_type is distinct from ('repository_verification_' || v_recorded)
       or v_event.provider is distinct from v_run.repository_provider
       or v_event.severity is distinct from (case when v_recorded='failed' then 'error' when v_recorded='warning' then 'warning' else 'info' end)
       or v_event.decision is distinct from (case when v_recorded='passed' then 'verified' else 'attention_required' end)
       or v_recorded is distinct from (case when v_source='failed' then 'failed'
         when v_source='warning' or v_recorded_open > 0 then 'warning' else 'passed' end)
       or v_event.metadata is distinct from (v_base_metadata || jsonb_build_object('effective_status',v_recorded,'open_findings_count',v_recorded_open))
       or v_run.overall_status is distinct from v_recorded
       or v_run.runner->>'effective_status' is distinct from v_recorded
       or v_run.runner->'resolution_complete' is distinct from 'true'::jsonb
       or v_run.runner->'unresolved_finding_count' is distinct from to_jsonb(v_recorded_open) then
      raise exception 'repository_verification_receipt_mismatch';
    end if;
    -- Preserve the historical receipt but re-check current open findings.
    select count(*) into v_open from public.repository_findings
      where project_id = p_project_id and status = 'open';
    v_effective := case when v_source = 'failed' or v_recorded = 'failed' then 'failed'
      when v_source = 'warning' or v_recorded = 'warning' or v_open > 0 then 'warning' else 'passed' end;
    return jsonb_build_object('sourceStatus', v_source, 'effectiveStatus', v_effective,
      'recordedEffectiveStatus', v_recorded, 'unresolvedFindingCount', v_open);
  end if;
  select count(*) into v_open from public.repository_findings
    where project_id = p_project_id and status = 'open';
  v_effective := case when v_source = 'failed' then 'failed'
    when v_source = 'warning' or v_open > 0 then 'warning' else 'passed' end;
  v_metadata := v_base_metadata || jsonb_build_object('effective_status',v_effective,'open_findings_count',v_open);
  update public.repository_verification_runs
    set overall_status = v_effective,
      runner = runner || jsonb_build_object('effective_status', v_effective, 'unresolved_finding_count', v_open, 'resolution_complete', true)
    where id = p_run_id and project_id = p_project_id;
  insert into public.project_events(project_id, source_event_id, event_type, severity, provider, decision, metadata)
    values(p_project_id, 'repo-scan:' || p_run_id::text, 'repository_verification_' || v_effective,
      case when v_effective='failed' then 'error' when v_effective='warning' then 'warning' else 'info' end,
      v_run.repository_provider, case when v_effective='passed' then 'verified' else 'attention_required' end, v_metadata);
  return jsonb_build_object('sourceStatus',v_source,'effectiveStatus',v_effective,'recordedEffectiveStatus',v_effective,'unresolvedFindingCount',v_open);
end $$;
revoke all on function public.finalize_repository_verification_run(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.finalize_repository_verification_run(uuid,uuid,text) to service_role;
